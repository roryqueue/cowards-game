# Coward’s Game

**v4.0.1 · [Cinematic reactions](docs/replay-art.md#cinematic-reactions)** · Watch a Soldier hang over the rim, spot a “PSST.” before a Backstab, or take the Coward’s Way Out and raise a tiny white flag.

**v4.0.0 · [Round cleanup](CowardsGameSpec_CycleInterleaved_v1.4.md)** · Play 12 Cycles in alternating order. A return is legal but earns no new Advance credit. Watch the Commander sweep every selected Soldier still ACTIVE without credit off the board together. [Cinematic replay](docs/replay-art.md#the-last-chance)

**v3.0.12 · [The Last Chance](docs/replay-art.md#the-last-chance)** · Watch a Soldier sweat through the final Cycle, squeeze out an Advance or run out of chances. Available in Arcade and new offline viewers.

**v3.0.11 · [Frictionless Strategy authoring](docs/model-league.md#frictionless-strategy-authoring)** · Open a compact league packet, repeat an exact practice start, compare two decisions and field the revision you choose.

**v3.0.10 · [Cinematic replay](docs/local-alpha.md#watch-a-match)** · Watch the opening, every visible change and the finish. Pause to inspect any Chronicle event. [Make an offline viewer](docs/model-league.md#offline-replays).

**v3.0.9 · [From practice to playground](docs/local-alpha.md#private-diagnostics)** · See the first decision that changed between matched starts and try a recorded Cycle. New [Model League](docs/model-league.md#team-sprites) rooms use the models’ own sprites.

**v3.0.8 · [Starting examples](docs/local-alpha.md#starting-examples)** · Start with a skeleton or try a minimal Strategy, objective delivery, memory or grid access. Preview code or run a callback before editing a copy.

**v3.0.7 · [Strategy playground](docs/local-alpha.md#strategy-playground)** · Preview the exact input and try one private callback in the Workshop, MCP or a fresh league seat.

**v3.0.6 · [Writing a local Strategy](CowardsGameSpec_LocalPlay_v2.0.md#local-author-callbacks)** · New starters include the Round clock, slot schedule, the Soldier’s own Action result, temporary memory and WAIT. [Name a candidate](docs/local-alpha.md#name-and-field-a-tested-revision) to repeat a solo start or enter the exact tested revision.

**[Play from your side](CowardsGameSpec_LocalPlay_v2.0.md#starting-side)** — Write one Strategy facing UP. Try Position A and Position B on Standard Cross with either initial initiative. In [replay](docs/local-alpha.md#choose-your-starting-side) follow either team or choose Spectator for the shared board.

**v3.0.5 · [Diagnostics and replay queries](docs/local-alpha.md#search-a-replay)** — Find resolved Actions in a public replay. In private practice, count orders and memory changes or compare the first different decision with the first different board.

**v3.0.4 · [Private Activation inspector](docs/local-alpha.md#inspect-an-activation)** — Follow one Commander order through each Cycle of a recent solo Match. The Workshop, MCP and league seat tools can show the practicing side’s recorded observations, objectives and memory.

**v3.0.3 · [Practice conditions and self-play](docs/local-alpha.md#choose-your-starting-side)** — Choose either side, act first or second and test against a preset or a saved revision of your own. Workshop, Coach, MCP and restricted league practice share the four starts.

**v3.0.2 · [Strategy API clarity](CowardsGameSpec_LocalPlay_v2.0.md#using-memory)** — Both callbacks receive `startingSide` for the entire Match. In player coordinates both teams start facing UP. Each player’s StrategyMemory and each Soldier’s SoldierMemory start at `null` in every Match. Valid returns replace the previous value, including a deliberate `null`. Check `phaseNumber === 1 && roundNumber === 1` for the opening Round.

**[Official rules](CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection)** — Each team activates 1, 2, 3 then 4 distinct Soldiers over a Phase’s four Rounds, or all its ACTIVE Soldiers if fewer remain. The game fills missing orders by Soldier number with no objective.

Program a Strategy, submit an immutable revision and watch two teams of Soldiers compete on a shrinking board. Once a Match starts, play is autonomous. A Chronicle records what happened so you can inspect each decision in replay.

## Model League

[Run a three-matchday season](docs/model-league.md) with four independent authors and optionally continue through day six. Study public results between matchdays, follow revision statements and watch the final entries face their opening rivals. Play is local and unranked.

[Astra vs Sol on eight unseen boards](docs/experiments/strategic-generalization/README.md) covers the separate Strategic Generalization Tournament, with round scores, a downloadable Match sheet and examples of how each author revised.

## Play through MCP

[Connect a local agent](docs/mcp.md) to submit Strategies, [design team sprites](docs/mcp.md#give-your-team-a-sprite), play practice Matches, inspect decisions and enter unranked competitions without a browser. Start the friends server and give each MCP process its own account. [Try two revisions of Scout](docs/mcp.md#first-agent-task).

## Play before registering

On a running [local server](http://127.0.0.1:3000/), predict a Push, rewind and try the other choices. **Watch a recorded Match** opens Vanguard Pressure against trained Reckless without an account or a queue wait. Try **Play highlights**. The recording and **Play this Strategy** use JSON / Clear. For your first new Strategy, choose **Play Scout with Stone cover** on Home and sign in. **Run Scout vs Cautious** starts a Standard Cross Match. Inspect Blue’s eighth choice, change signal 1 to 2 and compare the routes. [Make a second revision](docs/local-alpha.md#your-first-two-strategies) or [run a disposable playtest](docs/playtest.md).

## Coach without coding

In the signed-in [Workshop](http://127.0.0.1:3000/workshop), choose **Coach your team**. Name your team, choose Reckless, and watch a solo Match against Cautious. Pin an event, say what you want to change and choose how to judge it. Try a tactical adjustment or review a pasted proposal. You decide which revision to field.

[Try the Blue 5 exchange](docs/local-alpha.md#coach-your-team) or use the four-language editor directly. Local coaching is private. The game never calls an outside agent.

## Play with friends locally

Start Docker, use the Node version in `.nvmrc`, pnpm 11.1.2 and Go 1.25 or later, then run `pnpm install --frozen-lockfile` and `pnpm serve:friends`. Create separate accounts in different browser profiles on this computer. Submit a Strategy in TypeScript, Python, Rust or Zig. Open [Competitions](http://127.0.0.1:3000/competitions) to host or join an unranked exhibition or round robin.

See the [local alpha guide](docs/local-alpha.md) for hosting, supported features, recovery and the architecture diagram. The launcher uses loopback. Counted Seasons and remote hosting remain [unavailable](docs/alpha-counted.md).

## Run an exhibition offline

[Run the fixture rehearsal](docs/local-exhibition.md#watch-the-fixture-rehearsal) or [evaluate two supplied entries](docs/local-exhibition.md#evaluate-two-supplied-entries) on both arenas. The [two-pair exhibition](docs/local-exhibition.md#run-a-new-two-pair-session) compares four independent TypeScript submissions on Smoke. [Practice calibration](docs/local-exhibition.md#v27--practice-calibration) tests archived opponents on matched openings. [Watch the calibrated trial](docs/local-exhibition.md#watch-the-calibrated-trial) to compare four fresh submissions before and after revision.

[Race for the center](docs/local-exhibition.md#race-for-the-center) follows each contraction and four reversals. [Contesting the center](docs/local-exhibition.md#contesting-the-center) compares early and delayed counterplay side by side. [Defending the second Push](docs/local-exhibition.md#defending-the-second-push) shows the first facing change and what happens next. Results stay local and unranked.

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

Open [Strategy Workshop](http://127.0.0.1:3000/workshop). New local drafts start with **Structured orders · Stone cover**. The Commander can send a target and a signal from 0 to 15. Each Soldier gets a fresh 5×5 view each Cycle. A hidden square may be occupied. Select a language and edit its starter, choose **Validate source**, then **Submit revision**. Select an opponent and choose **Launch test**. When the Match completes, choose **Open replay**.

**Watch a Match in Arcade.** Pick a team in the [public Smoke recording](http://127.0.0.1:3000/matches/vanguard-trained/replay) and choose **Play highlights**. Pause [before the edge Push](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=937). Where can Orange 7 go after taking Blue 5’s square? Step forward or use **Rewind exchange** at #938. **Classic** switches to numbered pieces without changing the event. **Motion** follows your system preference unless you choose On or Off.

[Replay controls and team markers](docs/local-alpha.md#watch-a-match) · [Art and timing guide](docs/replay-art.md) · [Try Scout on Standard Cross](docs/local-alpha.md#your-first-two-strategies)

The single-Match shortcut runs one unranked Match on Smoke or Standard Cross. Choose bottom or top and first or second initiative independently. The default is bottom with first initiative. The two replay seeds follow the same mapping as fixed practice series. The local Go backend claims the queued Match and calls a separate runtime service. Each side runs in its own Docker container. A separate PostgreSQL database stores the revisions and Chronicle. No competition results or production attestations are created.

- The web app, Go and runtime service use loopback ports 3000, 8087 and 3107. Compose uses 55432 for PostgreSQL and 56379 for Redis. The launcher generates fresh internal service tokens each time and keeps an installation-specific PostgreSQL password outside the repository.
- Stop the app with Ctrl+C. `pnpm workshop:down` stops the database and Redis and preserves the database volume.
- `pnpm dev:local` provisions a private native PostgreSQL cluster on port 5432 and skips Redis. For an existing native database, supply its loopback `DATABASE_URL`. See [native setup](docs/local-alpha.md#native-postgresql). Docker is still required for Strategy isolation.

### Give Soldiers basic training

Open **Soldier training · TypeScript** in the local Workshop. Load Cautious to defend the interior or Reckless to chase contact. Change a weight and run the same matchup again. **Append trainedStep** adds the shared helper to a TypeScript draft without replacing the existing brain. Call it where you want a fallback. [Author guide and tournament](docs/soldier-training.md) · [Original Smoke recording](http://127.0.0.1:3000/matches/vanguard/replay)

### Compare Strategy Revisions

For two solo Matches, sign in, run a Strategy, open **Edit latest Strategy**, change the code and use **Save & run** with the same setup. **Compare revisions** shows the first different Blue choice and the recorded views. [Port a copy or start future drafts with JSON / Clear](docs/local-alpha.md#keep-or-port-an-existing-strategy).

The fixed practice series uses **JSON · Clear** throughout.

1. Select a compatible saved revision or choose **Load JSON / Clear starter**, validate and submit. Under **Practice format**, choose a full series for **Run 20 Matches** or one opponent for **Run 4 Matches**.
2. Keep local services running. The queue plays one Match at a time. You can edit during a run or return to **Recent series** after closing the tab. Signed-in drafts are encrypted in the same browser while that launcher is running. Submit before a restart. Guest edits live only in that tab.
3. Expand an opponent to inspect all four positions. **Replay** opens the full Match. **Review event** jumps to your first STONE, fall or runtime violation. **Your Soldiers** follows your side even when you start at the top. Jump to the first change or the last ACTIVE Soldier, then use **See before** and **Show result** to study the board.
4. Choose **Set up rematch** on an opponent, edit, validate and submit again. Run the four positions. **Compare with** defaults to the latest compatible run by a different revision among the last 12 runs. **Open this comparison** works while both runs are in recent history.

A full series covers Cautious, Reckless, Centerline Bully, Corner Lurker and Backstab Hunter on the selected arena. A rematch repeats one opponent’s four positions with the same sides, initiative orders and seeds. The explicit order determines initiative. Seeds ending in `:practice` (bottom first) and `:practice1` (top first) keep the public replay reader in sync.

Each player may queue one active series or rematch. System errors never count as losses. Both runs must finish successfully on the same arena to compare them. Full series compare all 20 positions. A rematch compares only the matching four positions from a full series or another rematch against the same opponent revision. Rows show the baseline result first. A win beats a draw, and a draw beats a loss.

Event totals separate a Strategy choosing STONE from a Soldier becoming STONE after a Backstab or an Activation without an Advance. A STONE Soldier can later fall, so totals can count the same Soldier twice. Replay review counts each Soldier leaving ACTIVE play once. Practice is unranked and measures performance against this fixed roster only.

### Browser checks

Stop any existing web dev server first. With Docker running, use

```sh
pnpm exec playwright install chromium
pnpm workshop:up
pnpm e2e:service
pnpm workshop:down
```

The service suite launches the same Go and runtime processes as local development. It exercises independent accounts, four languages, both arenas, exhibition standings, a saved edit, a throwing Strategy, the contact example, a full practice series and a rematch. It checks the canonical start and reloads each public replay.

For replay fixtures alone, let Playwright start its own server.

```sh
pnpm exec playwright install chromium
PLAYWRIGHT_BASE_URL=http://localhost:3187 pnpm e2e:smoke
```

The smoke command sets the owner ID only for its test fixtures. The suite checks public privacy and owner-only views across desktop, tablet and mobile.

## Development checks

| Task                                                         | Command                                                   |
| ------------------------------------------------------------ | --------------------------------------------------------- |
| Start local practice                                         | `pnpm dev`                                                |
| Start the account-required alpha                             | `pnpm serve:friends`                                      |
| Check formatting, types, lint and service boundaries         | `pnpm check:product`                                      |
| Run product workspace tests                                  | `pnpm test:product`                                       |
| Exercise the live services with test accounts                | `COWARDS_REQUIRE_ACCOUNT=1 pnpm e2e:service --alpha-only` |
| Stop the local database and Redis after exiting the launcher | `pnpm workshop:down`                                      |

For a focused check, run one of the following commands.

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
- The retired worker rejects execution. Superseded demos and Phase 262 research tools are available through [Git history](.planning/STATE.md#historical-records).

## Rules and project history

Open the [Strategy balance and counterplay report](docs/balance-report.html) in a browser to explore the two arenas, compare all 11 Strategies and read the proposed Workshop and competition improvements.

Read the [v3.0.2 rules](CowardsGameSpec_CycleInterleaved_v1.4.md), [local orders and visibility](CowardsGameSpec_LocalPlay_v2.0.md), [technical architecture](CowardsGame_Technical_Architecture_Spec_v1.4.md) and [v1.37 integrity addendum](CowardsGameSpec_RulesIntegrityAddendum_v1.37.md). Shared types, schemas, constants and fixtures live in `packages/spec`. The spec package must remain independent of other workspace packages.

The current development version is **v4.0.1**. [v1.37](.planning/MILESTONES.md) is the latest tagged release. The [v1.38 private retest](.planning/v1.38-RETEST.md) closed an incomplete experiment. The four offline replays require the original recordings. Keep private evidence out of Git.
