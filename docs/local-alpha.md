# Playing together on one computer

The local alpha runs unranked exhibitions and round robins on the host computer. Each player needs a separate account and browser profile. Public replays work without signing in. The Workshop, Go backend, runtime and database listen on loopback. A room link alone does not provide remote access.

## Start the server

Use Node 24, pnpm 11.1.2, Go 1.25 or later and Docker with Compose and Linux amd64 container support. Start Docker, stop any older Workshop launcher with Ctrl+C, and leave `DATABASE_URL` unset. Run from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev:friends
```

The first build downloads the compiler and runner images and toolchains. Keep the terminal running. Use [Create account](http://127.0.0.1:3000/auth/sign-up) in each browser profile. Pick distinct usernames and public handles. Keep passwords private. There is no password reset service.

Use the same host name and port throughout. Separate profiles keep cookies and drafts apart. Tabs in the same profile share the signed-in account. Use disposable credentials and play only with people you trust on this machine. Anyone with access to the host, its database or Docker can inspect private data. Keep the dev server and its internal services off public networks.

## Enter a competition

1. In the [Workshop](http://127.0.0.1:3000/workshop), select a language and edit the starter. Give the revision a label, select **Validate source**, then **Submit revision**. Use **Load source** on a saved revision to edit a copy. Only submissions are saved. The browser warns before leaving an edited draft. For a moving example, load **Vanguard Pressure** in TypeScript and try Reckless. On phones, **Wrap lines** changes the display while preserving indentation and the submitted text.
2. Choose **Smoke** or **Standard Cross**, an opponent and **Launch test**. The latest solo Match and up to 11 earlier ones remain available in the Workshop. If a status read fails, the page retries with increasing delays up to 15 seconds. It never automatically resubmits a launch. Review the public replay. **Final result** and **Match-end statistics** reveal the outcome and totals when you want them. For more practice, choose one opponent under **Practice format** for four Matches or the full roster for 20. Compare finished runs with matching arenas and opponent revisions.
3. The host opens [Competitions](http://127.0.0.1:3000/competitions), selects a revision, names the competition, picks the arena and number of players, then selects **Create and enter**. Two seats make an exhibition. Three to six seats make a round robin.
4. Choose **Copy room link**. Each other player opens the link on the same computer in their profile, selects their own revision and chooses **Join competition**. The link follows a player through sign-in or registration. New players can submit a revision and choose **Return to room**. Anyone with a local account can fill an open seat. A player can enter once per room. Entries cannot be changed. Use a new room for a rematch.
5. When the room fills, Go queues every pair in both side assignments with both initiative orders. The total is four Matches for two players, 12 for three, 24 for four, 40 for five or 60 for six. The local worker runs one Match at a time by default. You can leave the page and return using the room URL.
6. Open **Replay** for any finished Match. Blue starts at the bottom and Orange at the top. Standings appear after the entire matrix finishes. A win earns three points, a draw one and a loss zero. Wins break points ties. Equal records tie. These results never affect trial ladder Seasons or ratings.

## Choose queue capacity

Use `COWARDS_LOCAL_MATCH_SLOTS=2 pnpm dev:friends` to try two Matches at once on a host with spare CPU and memory. Stop the launcher with Ctrl+C before changing capacity. Restart with `pnpm dev:friends` and the variable unset or explicitly set to `1` to return to serial play. Both services reject other values. Keep one launcher per database. No data migration is needed.

Go reserves capacity before claiming a job. Manual runs and background polling use the same limit. The loopback runtime accepts up to the same number of jobs, each with its own coordinator. Two slots can run four isolated side containers at once. Every guest call still starts a fresh process. Competition scoring waits for all four conditions for every pair. More host contention can affect wall-clock limits, so use one slot if timeouts increase.

A running solo practice Match refreshes every 500 ms after the previous response. Queued Matches, series and rooms keep their existing refresh schedules. Automatic Workshop test polling stops at a terminal result.

## Recover from an interruption

If a compiler is unavailable, check Docker and restart the launcher. A validation service failure gives no verdict on the Strategy. A player runtime violation is an event in the Match. A system failure produces no result. Pending jobs survive a restart. Go marks an abandoned running claim as failed after five minutes. Any entrant can select **Retry failed Matches**. The earlier jobs remain recorded and successful conditions are never rescheduled. For practice, launch a fresh run after fixing the service.

An explicit `practice_busy` response means the runtime did not start the Match. Go waits and retries the same claim within its four-minute budget. Do not resubmit a room while work is pending. An HTTP 500, transport error or exhausted budget is a system failure. Check Docker availability, host load and the launcher log before retrying. If Docker cleanup fails, use `docker ps` to identify leftover containers and confirm that no active launcher owns them before removing any individually.

The runtime logs fixed messages for container failures. `practice-container startup_timeout` means no ready response arrived within 15 seconds. `startup_failed` means the transport closed or the response was unusable. `cleanup_failed` means Docker did not confirm removal. Both startup and cleanup can fail on the same attempt. These messages contain no Strategy inputs. Check `docker info`, available memory and the practice images before retrying.

Stop the launcher with Ctrl+C. Run `pnpm workshop:down` to stop PostgreSQL and Redis while preserving the volume. Use `pnpm dev:friends` again to resume. The default `pnpm dev` also permits a single shared guest Workshop. Sign in before writing anything private.

## Architecture

```mermaid
flowchart TD
  Players[Separate browser profiles] --> Web[Next.js Workshop, account and competition pages]
  Web -->|session cookie and internal credential| Go[Go accounts, scheduling and scoring]
  Web -->|source validation| Runtime[Loopback runtime service]
  Web -->|owner scoped revision and practice writes| DB[(PostgreSQL)]
  Go --> DB
  DB -->|pending jobs| Queue[Go worker and interrupted claim recovery]
  Queue -->|immutable pair and canonical start| Runtime
  Runtime -->|restricted compiler container| Compiler[TypeScript, Python, Rust, Zig]
  Runtime --> Kernel[Pure TypeScript kernel and v1.19 Strategy ABI]
  Kernel --> Bottom[Isolated bottom container]
  Kernel --> Top[Isolated top container]
  Kernel --> Chronicle[Chronicle recording and reconstruction]
  Chronicle -->|verified terminal result| Queue
  Queue -->|complete or failed system| DB
  Go -->|public scores and server-only Chronicle| Web
  Web -->|public replay projection| Players
```

Each side has a separate Docker container and a fresh process per call. The compiler and runner have read-only roots, no host mounts, no network and bounded resources. Only compilation and WASI artifact staging use writable temporary storage. Runtime limits include one CPU and 128 MiB per runner. The compiler has 768 MiB. Python uses the ABI-compatible 3.9.25 image. Treat this as a local compatibility constraint when planning upgrades. The shared contract limits source to 64 KiB, StrategyMemory to 32 KiB, SoldierMemory to 2 KiB and an objective payload to 1 KiB. The service keeps up to 12 checked compiler results in memory. Submission and execution look up exact source content and language. Each Match separately checks the submitted metadata, proof and artifact bytes against the compiler result before dispatching a copy. A restart or eviction requires compilation again. Local checks supply no production attestation.

## Feature support

| Language   | Isolated validation and execution          | Saved revisions | Practice 1 / 4 / 20 and comparison | Exhibition and round robin | Public replay | Counted |
| ---------- | ------------------------------------------ | --------------- | ---------------------------------- | -------------------------- | ------------- | ------- |
| TypeScript | Transpiled JavaScript, Node                | Yes             | Yes                                | Yes                        | Yes           | No      |
| Python     | Python validation and isolated interpreter | Yes             | Yes                                | Yes                        | Yes           | No      |
| Rust       | Rust 1.95.0 to WASI, Wasmtime 45           | Yes             | Yes                                | Yes                        | Yes           | No      |
| Zig        | Zig 0.16.0 to WASI, Wasmtime 45            | Yes             | Yes                                | Yes                        | Yes           | No      |

This table describes the implemented paths. See [verification results](../.planning/v1.39.md) for the combinations exercised. The current engine and historical replay decoders are unchanged. The local score table is separate from the hosted ladder. See [counted prerequisites](alpha-counted.md) for the provider, execution version and authority gaps.

## Measure player wait

See the [measured results and limitations](../.planning/local-alpha-performance.md). Use a disposable PostgreSQL 18 instance and the service test ports. The example assumes the local Workshop Redis is already up. With no Redis, append `--skip-redis` to the benchmark command. Run one benchmark at a time with no other suites active.

```sh
docker run -d --rm --name cowards-timing -p 127.0.0.1:55439:5432 \
  -e POSTGRES_USER=cowards -e POSTGRES_PASSWORD=cowards \
  -e POSTGRES_DB=cowards_workshop_test postgres:18
export DATABASE_URL=postgresql://cowards:cowards@127.0.0.1:55439/cowards_workshop_test
docker exec cowards-timing pg_isready -U cowards -d cowards_workshop_test
COWARDS_REQUIRE_ACCOUNT=1 COWARDS_BENCHMARK_SOLO=1 pnpm e2e:service --benchmark
COWARDS_REQUIRE_ACCOUNT=1 COWARDS_LOCAL_MATCH_SLOTS=1 pnpm e2e:service --benchmark
COWARDS_REQUIRE_ACCOUNT=1 COWARDS_LOCAL_MATCH_SLOTS=2 pnpm e2e:service --benchmark
```

Use `COWARDS_BENCHMARK_SOLO=1` for solo latency. It submits just the TypeScript template and runs seven Smoke Matches. Separate first use from rounds 1–6. `finish-to-link` measures from the database completion timestamp until the browser observes a visible replay link and samples the database clock. It includes commit and measurement overhead. `status-reads` counts Workshop test GET requests per Match.

The full benchmark creates four disposable accounts and submits the first Workshop template for each language. Each pass launches Smoke practice against Cautious, fills a TypeScript/Python Standard Cross exhibition and fills a Rust/Zig/Python Smoke round robin. Chromium waits for the link or standings, opens a replay and checks the rendered start. Discard a sample with any system failure and report it separately. Round 0 includes first use. Compare medians and ranges for rounds 1–3.

`practice-ms` reports elapsed milliseconds. Startup ends at preflight, before Next.js and Chromium. Submission includes provider validation. Compiler times are nested in validation or provider checks. Each Match has two opens, two closes, one kernel execution including guest calls, Chronicle recording and reconstruction, Go verification and a final database write. Concurrent lines can interleave. Timing stays outside the Chronicle. Set `COWARDS_LOCAL_TIMING=1` for these service timings during ordinary local play.

Use this read-only query on the test database to measure queue wait and elapsed time to the last write per workload. The browser also waits for polling, rendering and navigation.

```sql
select created_at, count(*) as matches,
       count(*) filter (where status='failed_system') as failed,
       max(claimed_at-created_at) as last_claim,
       max(finished_at-created_at) as last_finish
from local_workshop_matches
group by created_at order by created_at;
```

After reviewing the results, run `docker stop cowards-timing` and `unset DATABASE_URL`. The disposable database is removed when its container stops.

## Run the verification suites

With Docker running and the dependencies above installed, use the following commands. The full matrix can take tens of minutes. Run it separately from the browser suite on a busy host.

```sh
pnpm workshop:up
pnpm exec playwright install chromium
pnpm e2e:service
bash scripts/build-practice-images.sh
COWARDS_RUN_CONTAINER_SANDBOX=1 pnpm exec vitest run --maxWorkers=1 apps/runtime-service/src/local.test.ts
COWARDS_RUN_PRACTICE_MATRIX=1 pnpm exec vitest run --maxWorkers=1 scripts/local-matrix.test.ts
(cd apps/go-backend && COWARDS_GO_BACKEND_TEST_DATABASE_URL=postgresql://cowards:cowards@127.0.0.1:55432/cowards_workshop_test go test -tags localworkshop -run '^Test(LocalWorkshop|TrialEvidence)' .)
pnpm workshop:down
```

The service suite uses ports 3187, 8088 and 3108. With the default Compose setup, the launcher creates a separate `cowards_workshop_test` database if needed. If using custom local credentials, create that database on the same server first. The combined browser suite includes a guest practice flow, so leave `COWARDS_REQUIRE_ACCOUNT` unset for that suite. CI runs the two groups separately with `COWARDS_REQUIRE_ACCOUNT=1 pnpm e2e:service --alpha-only` for the friends launcher and `pnpm e2e:service --practice-only` for guest practice.
