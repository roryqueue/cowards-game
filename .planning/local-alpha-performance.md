# Local alpha performance · December 13, 2026

## Decision

Keep one Match by default. For rooms on a host with spare capacity, use `COWARDS_LOCAL_MATCH_SLOTS=2` as described in the [operator guide](../docs/local-alpha.md#choose-queue-capacity). Two slots reduced median time to complete standings by 33% for exhibitions and 32% for round robins against the original serial runner. Individual Matches cost more under contention. The solo workload showed no reliable two-slot benefit.

## Browser measurements

The [benchmark](../docs/local-alpha.md#measure-player-wait) used the instrumented baseline at `3b063568` (same execution as `c73b5610`) and the implementation at `3750940d`. A failure detector was added to the browser harness for all three complete runs. The order was baseline, updated two slots, updated one slot. Each used one fresh service stack, four new accounts and the same Workshop templates. No heavy suite ran during measurement. The original friends services stayed up.

Warm seconds, median (min–max), three repeats per cell. The practice timer starts at Launch test. Room timing starts before the last join request. Board timing includes opening the first replay after the link or standings appears and waiting for the visible canvas. The painted start check follows the timer.

| Workload and endpoint | Original serial | Updated serial | Updated two slots |
| --- | ---: | ---: | ---: |
| Smoke practice, replay link | 6.46 (4.43–6.50) | 4.47 (4.43–6.57) | 6.55 (6.52–6.55) |
| Smoke practice, board | 6.79 (4.79–6.89) | 4.79 (4.76–6.94) | 6.94 (6.87–7.06) |
| Standard Cross exhibition, standings | 24.50 (24.50–24.52) | 24.51 (24.51–26.55) | 16.48 (16.47–16.53) |
| Exhibition, board | 24.86 (24.81–24.96) | 24.94 (24.87–26.91) | 16.92 (16.87–17.03) |
| Smoke round robin, standings | 56.76 (54.78–56.78) | 54.79 (54.71–56.79) | 38.67 (38.66–38.67) |
| Round robin, board | 57.06 (55.06–57.10) | 55.04 (55.01–57.05) | 39.00 (38.97–39.01) |

In this initial comparison the browser polled every two seconds. The serial practice change is about one poll. The corresponding database median moved from 4.24 to 4.10 seconds. These small samples cannot establish a repeatable improvement for solo play.

### Startup and first use

Seconds, one observation per configuration except where noted. Startup includes cached Docker builds, Go build, schema setup and preflight. Next.js and browser startup follow it. The four submissions used the authenticated web API, one each for TypeScript, Python, Rust and Zig. Each includes validation and the initial compiler call. No human editing or separate Validate click is included. Room times do not include account setup or submissions.

| Measurement | Original serial | Updated serial | Updated two slots |
| --- | ---: | ---: | ---: |
| Launcher to preflight | 8.01 | 10.87 | 11.84 |
| Submit, median (range), n=4 | 3.55 (1.95–4.94) | 2.76 (2.14–6.10) | 3.08 (2.46–6.55) |
| Validation, median (range), n=4 | 3.21 (1.86–4.87) | 2.52 (2.05–6.01) | 2.82 (2.35–6.46) |
| Compiler, median (range), n=4 | 3.20 (1.86–4.87) | 2.51 (2.05–6.01) | 2.81 (2.35–6.46) |
| Repeat compilation during Matches, total | 12.17 (4 calls) | 0 (0 calls) | 0 (0 calls) |
| First practice board | 12.33 | 10.01 | 12.97 |
| First exhibition standings | 24.54 | 24.67 | 16.47 |
| First round-robin standings | 62.84 | 58.79 | 38.69 |

The original runner compiled the same inputs again in a separate worker cache. The service now checks both revisions against the submission cache before dispatch. A cold miss still runs Docker synchronously, so validation or a cache miss after restart can delay other runtime HTTP requests. Cache hits still require identical source, valid artifact identity and metadata checks. The local v1.17 provider proof binds content through a digest. The removed legacy HMAC variable supplied no local proof. The private artifact and Go credentials remain distinct.

## Where time went

Warm milliseconds, median (min–max). Queue rows use PostgreSQL creation to latest claim and creation to latest finish timestamps per batch (n=3). Finish timestamps precede the final commit. Service rows aggregate the same 51 warm Matches for each configuration (102 per-side opens and closes). Concurrent durations overlap. Kernel time includes guest processes. Chronicle time includes recording, validation and reconstruction.

| Stage | Original serial | Updated serial | Updated two slots |
| --- | ---: | ---: | ---: |
| Practice claim | 496 (349–546) | 385 (83–399) | 355 (183–484) |
| Practice finish | 4242 (4080–4439) | 4101 (3504–4637) | 4670 (4594–5131) |
| Exhibition last claim | 17104 (16923–17602) | 17240 (17021–20050) | 7464 (7424–7485) |
| Exhibition finish | 22682 (22271–23459) | 23020 (22370–25828) | 14416 (14287–14879) |
| Round robin last claim | 50724 (50232–50957) | 50782 (48327–51705) | 31128 (30169–33052) |
| Round robin finish | 55673 (53577–55971) | 53669 (52965–54542) | 36850 (36618–38029) |
| Check providers | 0.2 (0.2–7.7) | 0.3 (0.1–8.9) | 0.3 (0.2–10.7) |
| Open one container | 416 (365–579) | 413 (362–687) | 591 (438–964) |
| Match | 2929 (912–3861) | 2911 (889–3928) | 3773 (1185–4508) |
| Close one container | 202 (168–352) | 200 (153–373) | 280 (210–404) |
| Chronicle | 852 (641–1086) | 827 (629–1234) | 1026 (771–1367) |
| Go verification | 14 (11–22) | 13 (10–17) | 18 (12–33) |
| Database write | 42 (14–56) | 44 (13–86) | 38 (14–81) |

Host was an Intel i7-9750H Mac with 12 logical CPUs, 16 GiB RAM and Darwin 25.5.0. Docker reported 12 CPUs and 8,400,658,432 bytes. Each runner has one CPU, 128 MiB and 32 processes. The compiler has one CPU, 768 MiB and 64 processes. Node 24.15.0, pnpm 11.1.2, Go 1.25.0, PostgreSQL 18 on loopback port 55439, test services on 3108, 8088 and 3187. No six-player estimate or remote performance claim.

## Integrity and limits

An initial baseline attempt had one Docker startup timeout on the 42nd Match. Its 50 successful Matches and one unscored system failure are separate from the timing table. The original runtime accumulated 76 defunct child processes by the end of that attempt. The transport now closes its own port and reaps its Docker client. Ten-second samples found zero defunct runtime children on both updated runs. This does not establish the cause of the timeout.

All 204 Matches in the three complete runs and the 50 earlier completions were checked in the disposable database. For each of 17 positions, the comparison keyed on room size, pair and slot. It replaced the generated Match ID and the two revision IDs with a Match placeholder and side-specific source hashes before hashing the full stored Chronicle in memory. All repeated positions matched, including private sections. Each original Chronicle separately passed reconstruction through every event. Reconstructed state sequences and outcomes matched, with zero runtime violations. Room checks mapped disposable handles to their distinct languages and compared seat and initiative combinations, winners and recalculated standings. Python earned 12 exhibition points. Rust and Zig tied with 16 each and Python had zero in the round robin. No private inputs or recordings are retained here.

### Interruption and contention

On separate test ports 8098 and 3118 an additional Standard Cross exhibition used real Go, PostgreSQL and Docker. With two running and two pending, the test killed Go with SIGKILL, kept the runtime alive and immediately started a new Go process. The two pending jobs completed. Standings remained unavailable. After the normal five minutes both abandoned claims became system failures. An entrant retried. The database retained six attempts, two without outcome or Chronicle and four successful conditions. Each player had four games scored. The Go tests also exercised concurrent manual and background calls, a busy refusal, a non-retryable service error, competing entrants and a duplicate retry.

### Local verification

- `FORMAT_BASE=c73b5610 pnpm check:product` passed 42 tasks, with no strict import, ownership or retired worker findings. The existing 19 report-only imports remain.
- With the dedicated PostgreSQL database, the Go local Workshop and trial evidence selection passed. The slot and competition tests also passed with the Go race detector.
- Rebuilt the practice images. Docker runtime, database scope and preflight tests passed 49/49 with a single Vitest worker.
- Account-required Chromium passed 3/3 with two slots, including ownership checks, desktop and narrow boards and spectator replay. Default serial guest practice passed 4/4, including an intentional player violation, a full series and a mirrored rematch.
- The HTTP Docker matrix passed 80/80 with serial execution. Ten language pairs played both arenas under all four conditions. Checks include canonical starts, visible board bounds, privacy, reconstruction and four same-input repeats.
- The original friends web, Go and runtime listeners retained their process IDs. The sign-up page returned HTTP 200 and both health checks reported unranked mode. All test jobs used separate ports and a disposable PostgreSQL instance.

### Findings at the end of the first pass

The creation inventory in `scripts/check-v1-37-integrity-boundaries.test.ts` and the aggregate `scripts/check-boundary-monitors.test.ts` reported the same six paths at `388ae9a6`. Local `apps/runtime-service/src/local.ts` invoked `MATCH_KERNEL.runMatchV119`. The public `runVersionedMatchV119` takes a `CanonicalStrategyRuntime` that binds each effect to an authenticated invocation. The local adapter supplies plain results or violations. A type assertion or fabricated authentication would misrepresent those results. The follow-up below introduced an explicit unranked contract. The five independent private loops were in the Strategy lab runtime bridge, oracle teacher, tactical corpus, lean cold corpus and serious league runner. No exception was added, no historical proof was changed and v1.38 remains closed.

The two legacy files ran 74 tests. The two inventory assertions failed and a separate Phase 257 rewritten-observation test timed out at five seconds, including in isolation. That assertion passed in 6.99 seconds under a diagnostic 15-second Vitest limit. No checked-in timeout was changed.

## Solo follow-up

With the unranked entry point from `835ce803`, a controlled Chromium comparison varied the running solo refresh between 2,000 and 500 ms. The shorter interval and frame-based benchmark shipped locally in `48eed13a`. Both settings used the same unranked entry point, one slot, new accounts, the first TypeScript template against Cautious on Smoke and isolated PostgreSQL on port 55439. Each measurement used a fresh launcher. No heavy tests overlapped. The first refresh for a pending job remains at two seconds. Further refreshes wait for the previous response. Series and competition schedules are unchanged.

The main comparison used animation frames to detect a visible link, then checked it with Playwright. The database clock sample follows the browser observation. The difference from `finished_at` includes the final commit and sampling overhead. Launch-to-board ends at visible canvas, followed by the rendered start assertion.

Milliseconds, warm median (min–max) over six Matches per setting. First use is a single separate Match per setting. The shorter interval ran first here.

| Endpoint | 2,000 ms warm | 500 ms warm | 2,000 ms first | 500 ms first |
| --- | ---: | ---: | ---: | ---: |
| Finish to link | 678 (537–774) | 220.5 (174–545) | 1,081 | 617 |
| Launch to link | 4,341 (4,295–4,359) | 3,958.5 (3,937–3,990) | 6,546 | 6,260 |
| Launch to board | 4,674 (4,559–4,682) | 4,286.5 (4,268–4,340) | 9,463 | 9,170 |
| Status GETs per Match | 2 (2–2) | 4 (4–4) | 2 | 4 |

An initial pair in the opposite order used Playwright locator retries, which can add an additional polling delay. Its six warm Matches per setting also favored the shorter interval. Finish-to-link medians were 819 ms (646–1,200) and 513 ms (376–1,016). Launch-to-board medians were 4,804 ms (4,741–4,990) and 4,638.5 ms (4,271–5,338). These samples are separate from the frame-based comparison.

A final one-slot repeat at `e6110b9d` after sharing the driver saw 160.5 ms (77–256) from finish to link, 3,333 ms (3,292–3,392) to the link and 3,637 ms (3,545–3,679) to the board, with three status reads per warm Match. The first Match took 455, 4,980 and 7,167 ms respectively, with two reads. This was a separate verification run. Host and execution times varied, so the additional gain cannot be attributed to the driver refactor.

All 35 disposable solo Matches completed without a runtime violation. Each original Chronicle reconstructed through every event. Compared in memory, the full stored Chronicle, outcome and every reconstructed state matched after replacing the generated Match ID and both revision IDs with stable placeholders for these fixed inputs. No player IDs or other data needed normalization.

### Integrity follow-up

The separate unranked v1.19 entry point admits ordinary isolated runtime results, requires explicit initiative and projects only the fields needed for a full Match. The authenticated API is unchanged. The same driver owns advances, resumes and bounds for regular play and private inspection. Offline inspection can suspend, branch and observe transitions. It cannot issue recorder evidence. Provider verification, accounting checks and retained-result comparisons stay with the private callers.

Both inventory suites passed all 74 tests without scanner changes. Phase 257 now builds the historical fixture once under its existing 15-second construction budget. The mutation assertion works on a copy and passed alone with default Vitest settings. SHA-256 comparisons matched for the cold corpus and 120 synthetic teacher receipts before and after migration. These cover two arenas, two initiative choices, two opponent hypotheses and 15 node budgets from 2 through 256. No evidence, manifest or approval was updated. The closed v1.38 experiment remains closed.

Fixed Docker diagnostic labels preserve the startup failure signal even if cleanup also fails. The original timeout remains unexplained. No runtime limit or retry policy changed.

### Follow-up verification

- `FORMAT_BASE=388ae9a6 pnpm check:product` passed 42 tasks after correcting browser globals in the benchmark. There were zero strict import, ownership and retired worker findings. The existing 19 report-only imports remain. The formatter recognized existing debt in seven source files. The runtime service, lab and oracle teacher also passed a separate TypeScript build.
- Engine tests passed 154/154 and replay tests passed 230/230. The synthetic tactical corpus suite passed 22/22. Three selected retained-failure cases covered interrupted effects and tampering. The offline driver, lab, oracle teacher, cold corpus, Workshop and container diagnostics passed their focused checks.
- The Go local Workshop and trial-evidence tests passed. The Docker runtime, database and preflight suite passed 49/49. Account-required two-slot Chromium passed 3/3 and serial guest practice passed 4/4. The separate HTTP Docker matrix passed all 80 language, geometry and seat/initiative cases. The first pass's live interruption test is recorded above. This follow-up did not change Go claims or recovery.
- Before teardown the disposable database held 82 completed Matches and zero failed or pending jobs. The friends server retained its original three listeners, both health checks reported unranked mode and the sign-up page returned HTTP 200. Only the disposable PostgreSQL instance was stopped.

The next useful experiment is to measure starting the two isolated entrants concurrently within a single slot. Include cleanup when one side fails to start and check whether container contention increases timeout risk. The current implementation still opens them in sequence.
