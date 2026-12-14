#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [ "${1:-}" = "--" ]; then shift; fi

# Only provision a dedicated cluster. An existing external database must be
# selected explicitly so setup cannot change another server's roles.
start_native() {
  local data="${COWARDS_PGDATA:-${XDG_DATA_HOME:-$HOME/.local/share}/cowards-game/postgres}"
  local port="${PGPORT:-5432}"
  local role="${PGUSER_APP:-cowards}"
  if [[ -z "${COWARDS_PGDATA:-}" && -f /tmp/cowards-game-postgres-data/PG_VERSION ]]; then
    echo "Existing native Workshop found. Configure its credentials and set DATABASE_URL before starting." >&2
    exit 1
  fi
  if [[ ! "$port" =~ ^[0-9]{1,5}$ || ! "$role" =~ ^[a-z_][a-z0-9_]{0,62}$ ]]; then
    echo "Invalid native Workshop port or role." >&2
    exit 1
  fi
  if [[ "$data" != /* || "$data" == *"'"* ]]; then
    echo "Use an absolute native PostgreSQL data path without single quotes." >&2
    exit 1
  fi
  umask 077
  if [[ ! -f "$data/PG_VERSION" ]]; then
    mkdir -p "$data"
    initdb -D "$data" --auth-host=scram-sha-256 --auth-local=peer
    touch "$data/.cowards-workshop"
  fi
  if [[ ! -f "$data/.cowards-workshop" ]]; then
    echo "Set DATABASE_URL to use an existing local PostgreSQL cluster." >&2
    exit 1
  fi
  if ! pg_ctl -D "$data" status >/dev/null; then
    pg_ctl -D "$data" -o "-h 127.0.0.1 -k '$data' -p $port" -l "${COWARDS_PGLOG:-$data/server.log}" -w start
  fi

  # Authenticate as the cluster owner via the private socket. Use psql
  # quoting for both identifiers and values and keep secrets out of argv.
  local password
  password="${PGPASSWORD_APP:-$(COMPOSE_PROJECT_NAME=native node --import tsx --input-type=module -e 'import { workshopConnection } from "./scripts/workshop-credentials.ts"; console.log(workshopConnection(true).password)')}"
  WORKSHOP_PASSWORD="$password" psql -X -v ON_ERROR_STOP=1 -h "$data" -p "$port" -U "$(id -un)" -d postgres -v role="$role" <<'SQL'
\getenv password WORKSHOP_PASSWORD
select format('create role %I login password %L', :'role', :'password')
where not exists (select from pg_roles where rolname=:'role') \gexec
select format('create database cowards_workshop owner %I', :'role')
where not exists (select from pg_database where datname='cowards_workshop') \gexec
SQL
  DATABASE_URL="$(WORKSHOP_PASSWORD="$password" node -e 'const url = new URL(process.argv[1]); url.password = process.env.WORKSHOP_PASSWORD; console.log(url.href)' "postgresql://$role@127.0.0.1:$port/cowards_workshop")"
}

if [[ -z "${DATABASE_URL:-}" ]]; then start_native; fi
export DATABASE_URL COWARDS_LOCAL_WORKSHOP=1
if [ "${1:-}" = "--setup-only" ]; then
  exec node --import tsx scripts/local-workshop-db.ts
fi
exec node --import tsx scripts/local-workshop.ts --skip-redis "$@"
