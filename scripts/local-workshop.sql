-- Only installed by the local launcher. No competition, ratings or evidence joins.
create table if not exists local_workshop_matches (
  id text primary key,
  match_set_id text unique not null check (match_set_id like 'match-set:workshop:practice:%'),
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
  check (id = 'match:' || match_set_id || ':0'),
  check ((status = 'pending') = (claimed_at is null)),
  check ((status in ('complete','failed_system')) = (finished_at is not null)),
  check ((status = 'complete') = (chronicle is not null))
);

create or replace function local_workshop_transition() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then return new; end if;
  if tg_op = 'UPDATE' and
     (to_jsonb(new) - array['status','chronicle','claimed_at','finished_at']) =
     (to_jsonb(old) - array['status','chronicle','claimed_at','finished_at']) and
     ((old.status = 'pending' and new.status = 'running') or
      (old.status = 'running' and new.status in ('complete','failed_system') and new.claimed_at = old.claimed_at))
  then return new; end if;
  raise exception 'Invalid local Workshop Match transition';
end $$;

create or replace trigger local_workshop_match_guard
  before insert or update or delete on local_workshop_matches
  for each row execute function local_workshop_transition();
