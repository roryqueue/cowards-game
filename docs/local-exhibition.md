# Local exhibition · v2.4

Use the installed workspace, Node from `.nvmrc` and running local Docker with the existing Linux amd64 practice images. The runner uses the local research path. It needs no server, database, network downloads, model or key. It never starts the friends stack. Run commands from the repository root.

## Watch the fixture rehearsal

```sh
nvm use
docker image inspect --format '{{.Id}}' cowards-practice-{compiler,runtime}:v1.39.2
node --import tsx scripts/exhibition/cli.mjs rehearsal rehearse
open .strategy-lab/exhibition/rehearsal/report/index.html
```

On other platforms open the HTML file directly. The same command on a completed session rechecks the saved results. Use a new session name only for a separately authorized experiment. To regenerate just the spectator files run `node --import tsx scripts/exhibition/cli.mjs rehearsal report`.

Scout switches signal 1 to 2 and trained Reckless changes pressure 6 to −5. These edits are scripted in advance. Neither entrant is a model. Select a final start to watch it from the opening, or follow the exchange links and use **Back 5** and **Play**. Expand **Compare all eight starts** for matched practice replays.

## Evaluate two supplied entries later

Keep each session local to one trusted operator. Use a new name such as `trial`. Skip preparation if using the supplied empty `blank` session. The shell function takes the command followed by its arguments.

```sh
session=trial
exhibition() { node --import tsx scripts/exhibition/cli.mjs "$session" "$@"; }
d=".strategy-lab/exhibition/$session"
exhibition prepare
open "$d/brief"
```

1. Give both authors the identical `brief/` directory. It includes the [brief](exhibition-brief.md), TypeScript declarations and a legal example. Keep author files outside the checkout or inside their ignored private directories. Never import the code as a module.
2. Fill in a copy of `attribution.json` for each submission. Supply a short public alias (letters, digits, spaces and underscores), track (`model-only` or `human-assisted`), model including version, settings, tools used, usage (prompts and tokens) and intervention. All are strings. Use `none` for no intervention, `unavailable` for unknown details. Keep the alias and model fixed. Record extra help or budget departures as assisted. One assisted submission makes the exhibition assisted. Manual imports cannot prove origin, settings or usage.
3. Import files as shown below. Practice freezes both initial files and trained Cautious. Release only each entrant’s corresponding `feedback/alpha/` or `feedback/beta/` packet and their own initial file. Never share the session root. The separate folders are for manual distribution and offer no isolation against other users with access to the operator account.

```sh
exhibition import initial alpha /path/a1.ts /path/a1.json
exhibition import initial beta  /path/b1.ts /path/b1.json
exhibition practice
exhibition feedback
open "$d/feedback/alpha/index.html"
```

4. After one revision each, lock both before any further play. The final command renders a spectator directory containing only the report and public replay viewer. Run it after a stop as well to inspect exclusions.

```sh
exhibition import revision alpha /path/a2.ts /path/a2.json
exhibition import revision beta  /path/b2.ts /path/b2.json
exhibition freeze
exhibition play
exhibition report
open "$d/report/index.html"
```

## Audit and recovery

- The 16 initial, 16 revised and 8 final starts each use Structured orders, Stone cover and the canonical duel seed for their ordinal. Both known arenas have both seats with both initial initiatives. Each four-start group scores only when complete and valid. Compare practice on the same arena against the same Cautious. Share is the mean of both arenas’ points divided by four. The exhibition uses only the two locked revisions. Neither question measures generalization to unseen layouts.
- `protocol.json` binds the brief, runtime, image IDs, scoring and opponent. `initial.json` and `revision.json` bind entrant hashes and every start. `state.json` records imports, receipts, attempts, raw Chronicle hashes and execution milliseconds. Compare SHA-256 on decompressed `raw/*.gz` files. Original files and diagnostics stay in `private/`. Freezing saves the exact feedback packets in `private/issued/`. After freeze, `exhibition feedback` can refresh the local viewer while checking the result data against those originals. Keep these local. Hashes detect accidental substitutions, not a malicious operator rewriting the whole session.
- The first four Smoke starts count once. Two unscored checks repeat the first initial and last final starts byte for byte. The shared 45-minute clock includes automated Match worker startup, compilation, containers and replay checks. Time waiting for submissions is outside it. The runner reserves 90 seconds before each new launch and times out the worker at the remaining limit.
- Repeat an identical import or a finished stage safely. Completed attempts are checked and skipped. A recorded player violation retains the game outcome but invalidates the group. Compilation or opening rejection consumes the entry. A system failure, failed integrity check or unresolved reservation stops further launches. Do not delete attempts, replace files or extend the budget. After a hard interruption, check that the PID in `operator.lock` and its worker have exited before removing only the stale lock. Use `report` for partial results. A changed frozen input must be restored byte for byte from the original before the session can be read.

## Verification

```sh
EXHIBITION_AUDIT=rehearsal node --import tsx --test scripts/exhibition/check.test.mjs
node --import tsx scripts/exhibition/browser.mjs rehearsal
node --import tsx scripts/exhibition/browser.mjs rehearsal feedback/alpha
node --import tsx scripts/exhibition/browser.mjs rehearsal feedback/beta
pnpm exec vitest run --maxWorkers=1 --testTimeout=30000 packages/engine/src packages/replay/src apps/web/app/matches/ packages/runtime-js/src/local-container.test.ts packages/persistence/src/soldier-training.test.ts scripts/balance/counterplay
COWARDS_RUN_CONTAINER_SANDBOX=1 pnpm exec vitest run --maxWorkers=1 apps/runtime-service/src/local.test.ts -t 'opening prefix|limits hostile calls|rejects invalid typescript|rejects altered execution|missing Docker|rejects mixed order|rejects mismatched cover|reuses the same four|self-consistent substituted'
pnpm check:product
```
