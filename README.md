# Coward’s Game

Program a Strategy, submit an immutable revision and watch two teams of Soldiers compete on a shrinking board. Once a Match starts, play is autonomous. A Chronicle records what happened so you can inspect each decision in replay.

## Try a Push and Backstab

Use Node 24 and pnpm 11.1.2. From the repository root, run

```sh
pnpm install --frozen-lockfile
node --import tsx tools/retest/demo.mjs
```

Open the printed loopback URL and choose **Play walkthrough**. Compare a sideways Push with turning away from the same opponent. The demo uses the current engine and a staged two-Soldier position. It needs no database, account or private files. Stop it with Ctrl+C.

## Run locally

Start the web interface with `pnpm --filter @cowards/web dev`. For replay fixtures, use a separate terminal with a free port and let Playwright start its own server.

```sh
pnpm exec playwright install chromium
PLAYWRIGHT_BASE_URL=http://localhost:3187 COWARDS_OWNER_DEBUG_REQUESTER_PLAYER_ID=bottom pnpm e2e:smoke
```

The requester ID belongs to the test fixture. Keep it scoped to that command. The suite checks public privacy and owner-only views across desktop, tablet and mobile.

### Live Matches

The [Go backend](apps/go-backend/README.md) owns live Match jobs. It defaults to fixtures. Live execution requires `COWARDS_GO_BACKEND_DATA_MODE=live`, PostgreSQL, the runtime service and its configured runtime evidence. `pnpm services:up` starts PostgreSQL and Redis. Preflight requires `COWARDS_GO_BACKEND_URL` and `COWARDS_GO_BACKEND_INTERNAL_TOKEN`.

The TypeScript worker is retired. The legacy `dev:full` and `dev:local` commands still reference it, and `e2e:service` calls its retired test endpoint. The [roadmap](.planning/ROADMAP.md) tracks the work to restore the full local loop. See [verification notes](docs/verification.md) for the separate runtime proof setup.

## Development checks

```sh
pnpm typecheck
pnpm --filter @cowards/engine test
pnpm --filter @cowards/replay test
pnpm boundary:imports
```

`pnpm test:fast` runs formatting, lint, typecheck and workspace tests in order. `pnpm verify` adds fixture and visual replay tests. Some historical tests depend on exact Git objects and tags. See [current status](.planning/STATE.md) for known issues.

## Rules and project history

Read the [Cycle-interleaved rules](CowardsGameSpec_CycleInterleaved_v1.4.md), [technical architecture](CowardsGame_Technical_Architecture_Spec_v1.4.md) and [v1.37 integrity addendum](CowardsGameSpec_RulesIntegrityAddendum_v1.37.md). Shared types, schemas, constants and fixtures live in `packages/spec`. The spec package must remain independent of other workspace packages.

[v1.37](.planning/MILESTONES.md) is the latest release. The [v1.38 private retest](.planning/v1.38-RETEST.md) closed an incomplete experiment. The four offline replays require the original recordings. Keep private evidence out of Git.
