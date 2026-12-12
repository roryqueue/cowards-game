-- Only installed by the local launcher. No competition, ratings or evidence joins.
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
      and conname='local_workshop_slot_v2') then
    alter table local_workshop_matches
      drop constraint if exists local_workshop_slot,
      add constraint local_workshop_slot_v2 check (
      id = 'match:' || match_set_id || ':' || slot::text and
      (case when match_set_id like 'match-set:workshop:practice:series-v1:%'
        then slot between 0 and 19
        when match_set_id like 'match-set:workshop:practice:rematch-v1:%'
          then slot between 0 and 3 and match_set_id ~
            '^match-set:workshop:practice:rematch-v1:(cautious|reckless|centerline-bully|corner-lurker|backstab-hunter):[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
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
