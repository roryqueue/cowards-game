-- Only installed by the local launcher. No counted competition, ratings or evidence joins.
create table if not exists local_workshop_matches (
  id text primary key,
  match_set_id text not null check (match_set_id like 'match-set:workshop:practice:%'),
  seed text not null,
  arena_variant jsonb not null,
  bottom_player_id text not null,
  top_player_id text not null,
  bottom_strategy_revision_id text not null references strategy_revisions(id),
  top_strategy_revision_id text not null references strategy_revisions(id),
  status text not null default 'pending' check (status in ('pending','running','complete','failed_system')),
  chronicle jsonb,
  claimed_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  constraint local_workshop_claim check ((status = 'pending') = (claimed_at is null)),
  constraint local_workshop_finish check ((status in ('complete','failed_system')) = (finished_at is not null)),
  constraint local_workshop_replay check ((status = 'complete') = (chronicle is not null))
);

-- Upgrade pre-series practice databases in place. The old unnamed ID
-- constraint and unique set key allowed exactly one Match per set.
alter table local_workshop_matches
  drop constraint if exists local_workshop_matches_match_set_id_key,
  drop constraint if exists local_workshop_matches_check,
  add column if not exists slot integer not null default 0,
  add column if not exists review jsonb,
  add column if not exists outcome jsonb generated always as
    (chronicle #> '{snapshots,-1,outcome}') stored;

do $$ begin
  if not exists (select 1 from pg_constraint where conrelid='local_workshop_matches'::regclass
      and conname='local_workshop_slot_v3') then
    alter table local_workshop_matches
      drop constraint if exists local_workshop_slot,
      drop constraint if exists local_workshop_slot_v2,
      add constraint local_workshop_slot_v3 check (
      id = 'match:' || match_set_id || ':' || slot::text and
      (case when match_set_id like 'match-set:workshop:practice:series-v1:%'
        then slot between 0 and 19
        when match_set_id like 'match-set:workshop:practice:rematch-v1:%'
          then slot between 0 and 3 and match_set_id ~
            '^match-set:workshop:practice:rematch-v1:(cautious|reckless|centerline-bully|corner-lurker|backstab-hunter):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        when match_set_id like 'match-set:workshop:practice:duel-v1:%'
          then slot between 0 and 3 and match_set_id ~
            '^match-set:workshop:practice:duel-v1:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        else slot = 0 end)
    );
  end if;
end $$;

create unique index if not exists local_workshop_set_slot
  on local_workshop_matches (match_set_id,slot);

create or replace function local_workshop_transition() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' and new.review is null then return new; end if;
  if tg_op = 'UPDATE' and (new.review is null or new.status = 'complete') and
     (to_jsonb(new) - array['status','chronicle','claimed_at','finished_at','outcome','review']) =
     (to_jsonb(old) - array['status','chronicle','claimed_at','finished_at','outcome','review']) and
     ((old.status = 'pending' and new.status = 'running') or
      (old.status = 'running' and new.status in ('complete','failed_system') and new.claimed_at = old.claimed_at))
  then return new; end if;
  raise exception 'Invalid local Workshop Match transition';
end $$;

create or replace trigger local_workshop_match_guard
  before insert or update or delete on local_workshop_matches
  for each row execute function local_workshop_transition();

-- Each competition is one unranked round robin. Seats freeze on entry.
create table if not exists local_competitions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 60),
  arena_id text not null check (arena_id in ('arena:smoke:v1','arena:standard-cross:v1')),
  capacity integer not null check (capacity between 2 and 6),
  created_at timestamptz not null default now()
);
create table if not exists local_entries (
  event_id uuid not null references local_competitions(id),
  seat integer not null check (seat between 1 and 6),
  user_id text not null references users(id),
  revision_id text not null references strategy_revisions(id),
  primary key(event_id,seat),
  unique(event_id,user_id),
  unique(event_id,revision_id)
);
-- A replacement attempt contains only conditions that failed at system level.
-- Earlier jobs and completed Chronicles remain immutable.
create table if not exists local_duels (
  set_id text primary key default ('match-set:workshop:practice:duel-v1:' || gen_random_uuid()::text),
  event_id uuid not null,
  a integer not null,
  b integer not null check (a<b),
  attempt integer not null check (attempt>=1),
  unique(event_id,a,b,attempt),
  foreign key(event_id,a) references local_entries(event_id,seat),
  foreign key(event_id,b) references local_entries(event_id,seat)
);

-- One private notebook per account. No source, observations or room entries.
create table if not exists local_coaching (
  owner_id text primary key references users(id),
  version integer not null check (version > 0),
  notebook jsonb not null
);

-- Cosmetics are outside the Chronicle. Only the selected art travels with an
-- entry or practice Match. Older recordings keep their automatic costumes.
create table if not exists local_sprite_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references users(id),
  art jsonb not null
);
create unique index if not exists local_sprite_names
  on local_sprite_sets (owner_id, lower(art->>'name'));
create table if not exists local_sprite_defaults (
  owner_id text primary key references users(id),
  sprite_id text not null
);
alter table local_entries add column if not exists sprite jsonb not null
  default '{"id":"auto","name":"Automatic"}';
alter table local_workshop_matches add column if not exists practice_sprite jsonb;

-- A missing or foreign explicit selection returns NULL, never a silent fallback.
create or replace function local_sprite_choice(player text, requested text)
returns jsonb language sql stable as $$
  with choice as (
    select coalesce(nullif(requested, ''),
      (select sprite_id from local_sprite_defaults where owner_id=player), 'auto') as key
  )
  select case key
    when 'auto' then '{"id":"auto","name":"Automatic"}'::jsonb
    when 'rook' then '{"id":"rook","name":"Rook"}'::jsonb
    when 'fox' then '{"id":"fox","name":"Fox"}'::jsonb
    else (select jsonb_build_object('id',id,'set',art)
            from local_sprite_sets where owner_id=player and id::text=key)
  end from choice
$$;

-- Private workspace annotations never change the frozen Strategy or a locked entry.
create table if not exists local_candidate_names (
  owner_id text not null references users(id),
  revision_id text not null references strategy_revisions(id),
  label text not null check (length(label) between 1 and 60),
  primary key (owner_id, revision_id)
);
create table if not exists local_candidate_choices (
  owner_id text primary key references users(id),
  revision_id text not null references strategy_revisions(id)
);

-- Unmarked rows remain historical. Only new submissions enter the v4 queue.
alter table local_workshop_matches add column if not exists rules_version text;
alter table local_workshop_matches alter column rules_version set default 'cowards-rules-v4.0.0';
alter table local_competitions add column if not exists rules_version text;
alter table local_competitions alter column rules_version set default 'cowards-rules-v4.0.0';
