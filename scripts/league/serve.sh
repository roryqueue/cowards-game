#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../.."
unset DATABASE_URL
export COMPOSE_PROJECT_NAME=cowards-model-league
export COWARDS_WORKSHOP_PG_PORT=55435 COWARDS_WORKSHOP_REDIS_PORT=56382
if [ "${1:-}" = down ]; then
  exec pnpm workshop:down
fi
pnpm workshop:up
export COWARDS_REQUIRE_ACCOUNT=1
exec node --import tsx scripts/local-workshop.ts --serve --league --skip-redis
