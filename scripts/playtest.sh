#!/usr/bin/env bash
# Only the disposable container created here is removed. Never use a supplied
# connection, the friends Compose project, or the installation password.
set -eu
cd "$(dirname "$0")/.."
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
db=$(docker run -d --rm -p 127.0.0.1::5432 -e POSTGRES_USER=cowards \
  -e POSTGRES_PASSWORD -e POSTGRES_DB=cowards_workshop_test postgres:18)
trap 'docker stop "$db" >/dev/null' EXIT
port=$(docker port "$db" 5432/tcp)
export DATABASE_URL="postgresql://cowards:$POSTGRES_PASSWORD@$port/cowards_workshop_test"
unset POSTGRES_PASSWORD
for attempt in {1..60}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U cowards -d cowards_workshop_test >/dev/null; then
    echo 'Temporary playtest · Close with Ctrl+C to erase these test accounts and Matches.'
    COWARDS_REQUIRE_ACCOUNT=1 node --import tsx scripts/local-workshop.ts \
      --test --serve --playtest --skip-redis
    exit
  fi
  sleep 1
done
echo 'Temporary database failed to start.' >&2
exit 1
