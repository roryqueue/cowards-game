#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PGDATA="${COWARDS_PGDATA:-/tmp/cowards-game-postgres-data}"
PGLOG="${COWARDS_PGLOG:-/tmp/cowards-game-postgres.log}"
PGHOST="${PGHOST:-localhost}"
PGPORT="${PGPORT:-5432}"
PGUSER_APP="${PGUSER_APP:-cowards}"
PGPASSWORD_APP="${PGPASSWORD_APP:-cowards}"
PGDATABASE_APP="cowards_workshop"
LOCAL_DATABASE_URL="postgresql://${PGUSER_APP}:${PGPASSWORD_APP}@${PGHOST}:${PGPORT}/${PGDATABASE_APP}"
DATABASE_URL="${DATABASE_URL:-$LOCAL_DATABASE_URL}"

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "Missing required command: $1" >&2
    exit 1
  fi
}

wait_for_postgres() {
  for _ in $(seq 1 40); do
    if pg_isready -h "$PGHOST" -p "$PGPORT" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.25
  done

  echo "Postgres did not become ready on ${PGHOST}:${PGPORT}." >&2
  if [ -f "$PGLOG" ]; then
    tail -n 40 "$PGLOG" >&2
  fi
  exit 1
}

start_postgres() {
  require_command initdb
  require_command pg_ctl
  require_command pg_isready

  if pg_isready -h "$PGHOST" -p "$PGPORT" >/dev/null 2>&1; then
    echo "Postgres already running on ${PGHOST}:${PGPORT}."
    return 0
  fi

  if [ ! -d "$PGDATA" ]; then
    echo "Initializing local Postgres data directory at ${PGDATA}."
    initdb -D "$PGDATA" >/tmp/cowards-game-initdb.log
  fi

  echo "Starting local Postgres on ${PGHOST}:${PGPORT}."
  pg_ctl -D "$PGDATA" -o "-p ${PGPORT}" -l "$PGLOG" start
  wait_for_postgres
}

ensure_database() {
  require_command psql
  require_command rg

  if ! psql -h "$PGHOST" -p "$PGPORT" -d postgres -tc "select 1 from pg_roles where rolname='${PGUSER_APP}'" | rg -q 1; then
    psql -h "$PGHOST" -p "$PGPORT" -d postgres -c "create role ${PGUSER_APP} login password '${PGPASSWORD_APP}'"
  fi

  if ! psql -h "$PGHOST" -p "$PGPORT" -d postgres -tc "select 1 from pg_database where datname='${PGDATABASE_APP}'" | rg -q 1; then
    psql -h "$PGHOST" -p "$PGPORT" -d postgres -c "create database ${PGDATABASE_APP} owner ${PGUSER_APP}"
  fi
}

main() {
  if [ "${1:-}" = "--" ]; then shift; fi
  cd "$ROOT_DIR"
  export DATABASE_URL COWARDS_LOCAL_WORKSHOP=1
  node --import tsx --input-type=module -e 'import { checkWorkshopDatabase } from "./packages/persistence/src/local-workshop.ts"; checkWorkshopDatabase(process.env.DATABASE_URL)'
  if [ "$DATABASE_URL" = "$LOCAL_DATABASE_URL" ]; then
    start_postgres
    ensure_database
  fi
  if [ "${1:-}" = "--setup-only" ]; then
    exec node --import tsx scripts/local-workshop-db.ts
  fi
  exec node --import tsx scripts/local-workshop.ts --skip-redis "$@"
}

main "$@"
