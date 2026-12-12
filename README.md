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

For a Match with early contact, choose **Load Vanguard Pressure** before validating and select **Reckless** as the opponent. In replay, jump to **First Advance**, **First Push** or **First Backstab**. Choose **See before** to study the circled Soldier’s facing, then **Show result** to check your prediction. A disabled jump means that event never occurred.

The single-Match shortcut runs one unranked Match on the canonical Smoke arena. Its fixed seed `seed:smoke:001:practice` gives the bottom player first initiative under both the v1.19 scenario and the public replay reader. The local Go backend claims the queued Match and calls a separate runtime service. Each side runs in its own Docker container. A separate PostgreSQL database stores the revisions and Chronicle. No competition results or production attestations are created.

- The web app, Go and runtime service use loopback ports 3000, 8087 and 3107. Compose uses 55432 for PostgreSQL and 56379 for Redis. The launcher generates fresh internal credentials each time.
- Stop the app with Ctrl+C. `pnpm workshop:down` stops the database and Redis and preserves the database volume.
- `pnpm dev:local` uses native PostgreSQL on port 5432 and skips Redis. Docker is still required for Strategy isolation.

### Compare Strategy Revisions

1. In the local Workshop, submit a TypeScript Strategy or select a saved revision. Choose **Run 20 Matches** in **Practice series**.
2. Keep the services running. The queue plays one Match at a time and takes several minutes. You can close the tab and reopen **Recent series**. Keep your editor tab open if you want to keep editing the same draft.
3. Expand an opponent to see your side, who went first and the outcome for each starting position. **Replay** opens the full Match in a new tab. **Review event** jumps to the first recorded Backstab suffered, fall, missed Advance or runtime violation on your side. Event counts can include multiple events involving the same Soldier.
4. Edit, validate and submit again. Run another series. **Compare with** defaults to the most recent different revision among the last 12 runs. Each row shows the baseline result followed by the new result. A win beats a draw, and a draw beats a loss. **Open this comparison** opens a local link that works while both runs are in recent history.

A series always uses Cautious, Reckless, Centerline Bully, Corner Lurker and Backstab Hunter on Smoke. Each plays four times, covering both starting sides and both initiative orders. The explicit order determines initiative. Seeds ending in `:practice` (bottom first) and `:practice1` (top first) keep the public replay reader in sync. Changing the single-Match opponent does not change this roster.

Only one series runs at a time. System errors never count as losses. Replays for finished Matches stay available, but comparisons require 20 completed positions with the same opponent revisions. A practice series is unranked and measures performance against this fixed roster only.

### Browser checks

Stop any existing web dev server first. With Docker running, use

```sh
pnpm exec playwright install chromium
pnpm workshop:up
pnpm e2e:service
pnpm workshop:down
```

The service suite launches the same Go and runtime processes as local development. It exercises a saved edit, a throwing Strategy the contact example and a full practice series. It checks the canonical start and reloads each public replay.

For replay fixtures alone, let Playwright start its own server.

```sh
pnpm exec playwright install chromium
PLAYWRIGHT_BASE_URL=http://localhost:3187 pnpm e2e:smoke
```

The smoke command sets the owner ID only for its test fixtures. The suite checks public privacy and owner-only views across desktop, tablet and mobile.

## Development checks

```sh
pnpm typecheck
pnpm --filter @cowards/engine test
pnpm --filter @cowards/replay test
pnpm boundary:imports
```

`pnpm test:fast` runs product checks and workspace tests. Use a full Git checkout with tags, Node 24, Rust 1.95.0 with the wasm32-wasip1 target, Zig 0.16.0, Wasmtime 45.0.0 and Python 3. The historical replay audit reconstructs the original pinned commit in a temporary Git object store. `pnpm verify` adds fixture and visual browser tests.

- `pnpm format:changed` checks new and previously formatted files against HEAD, or the commit in `FORMAT_BASE`. CI uses the PR base or previous push. `pnpm format:check` still reports the full formatting backlog.
- The persistence CI job runs `pnpm --filter @cowards/persistence test:database` with a disposable PostgreSQL database in `DATABASE_URL`. This includes the release rollback matrix, which requires database access.
- The [research workflow](.github/workflows/research.yml) runs the private factory and league source checks on demand. It starts no experiments. `pnpm test` still includes private workspace packages.

## Rules and project history

Read the [Cycle-interleaved rules](CowardsGameSpec_CycleInterleaved_v1.4.md), [technical architecture](CowardsGame_Technical_Architecture_Spec_v1.4.md) and [v1.37 integrity addendum](CowardsGameSpec_RulesIntegrityAddendum_v1.37.md). Shared types, schemas, constants and fixtures live in `packages/spec`. The spec package must remain independent of other workspace packages.

[v1.37](.planning/MILESTONES.md) is the latest release. The [v1.38 private retest](.planning/v1.38-RETEST.md) closed an incomplete experiment. The four offline replays require the original recordings. Keep private evidence out of Git.
