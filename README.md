# Coward’s Game

Program a Strategy, submit an immutable revision and watch two teams of Soldiers compete on a shrinking board. Once a Match starts, play is autonomous. A Chronicle records what happened so you can inspect each decision in replay.

## Try a Push and Backstab

Use Node 24 and pnpm 11.1.2. From the repository root, run

```sh
pnpm install --frozen-lockfile
node --import tsx tools/retest/demo.mjs
```

Open the printed loopback URL and choose **Play walkthrough**. Compare a sideways Push with turning away from the same opponent. The demo uses the current engine and a staged two-Soldier position. It needs no database, account or private files. Stop it with Ctrl+C.

## Run a local Match

Use Node 24, pnpm 11.1.2, Go 1.25 and Docker with Compose on macOS or Linux. Start Docker, leave `DATABASE_URL` unset and run the following from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Strategy Workshop](http://127.0.0.1:3000/workshop). Edit the TypeScript draft, choose **Validate source**, then **Submit revision**. Select an opponent and choose **Launch test**. When the Match completes, choose **Open replay**.

This practice mode runs one unranked Match on the canonical Smoke arena. Its fixed seed `seed:smoke:001:practice` gives the bottom player first initiative under both the v1.19 scenario and the public replay reader. The local Go backend claims the queued Match and calls a separate runtime service. Each side runs in its own Docker container. A separate PostgreSQL database stores the revisions and Chronicle. No competition results or production attestations are created.

- The web app, Go and runtime service use loopback ports 3000, 8087 and 3107. Compose uses 55432 for PostgreSQL and 56379 for Redis. The launcher generates fresh internal credentials each time.
- Stop the app with Ctrl+C. `pnpm workshop:down` stops the database and Redis and preserves the database volume.
- `pnpm dev:local` uses native PostgreSQL on port 5432 and skips Redis. Docker is still required for Strategy isolation.

### Browser checks

Stop any existing web dev server first. With Docker running, use

```sh
pnpm exec playwright install chromium
pnpm workshop:up
pnpm e2e:service
pnpm workshop:down
```

The service suite launches the same Go and runtime processes as local development. It exercises a saved edit and a throwing Strategy, checks the canonical start and reloads each public replay.

For replay fixtures alone, let Playwright start its own server.

```sh
pnpm exec playwright install chromium
PLAYWRIGHT_BASE_URL=http://localhost:3187 COWARDS_OWNER_DEBUG_REQUESTER_PLAYER_ID=bottom pnpm e2e:smoke
```

The requester ID belongs to the test fixture. Keep it scoped to that command. The suite checks public privacy and owner-only views across desktop, tablet and mobile.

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
