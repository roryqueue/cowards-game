# Local exhibitions

New play follows [mandatory Round selection](../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection). The archived exhibitions below used optional selection. Their results and event numbers describe those recordings. Recheck any older SoldierBrain that assumes an objective is always present before entering it again.

Use the installed workspace, Node from `.nvmrc` and running local Docker with the existing Linux amd64 practice images. The runner uses the local research path. It needs no server, database, network downloads, model or key. It never starts the friends stack. Run commands from the repository root.

## Defending the second Push

Watch the [defender study](../.planning/v2.7-defense.md) offline. The report scores **the defender**. Contest always attacks. Each defender plays as Blue and as Orange, with each side taking the initial initiative once per color.

```sh
open .strategy-lab/exhibition/guard27/report/index.html
open .strategy-lab/exhibition/guard27/demo.webm
```

1. Select **Original vs Brace → Astra 2 → Blue first**. At **First changed facing**, compare the arrows on Blue 5 at event #80. Turn off the center focus to see the whole board.
2. Under Brace 2, open **Within center #95** and step forward. The Push at #95 shifts Blue 5 onto another central square. Only the Push at #106 removes Blue 5 from the center. Compare **After Phase 2** and **Finish**.
3. Try **Astra 1 → Blue second**. The change of facing at #75 precedes three outward Pushes against Brace 1. The original drew this Match.

Rebuild the report or audit this saved session without new play. The optional audit verifies the pinned controls, reconstructs the public replays, checks both repeats and tests a resume on a disposable copy with its budget exhausted.

```sh
nvm use
node --import tsx scripts/exhibition/counter-cli.mjs guard27 report
DEFENSE_AUDIT=guard27 node --import tsx --test scripts/exhibition/defense.test.mjs
node --import tsx scripts/exhibition/browser.mjs guard27
```

For a separately authorized new study, use a fresh name and the same CLI with `prepare-defense`, then `play`, then `report`. Preparation requires the complete local `center27` archive. It checks the archive hash, copies eight verified controls and validates four new private defender files in isolation. Play reserves 90 seconds before each launch within a 30-minute limit for 16 starts and two byte repeats. Keep partial results if the run stops.

## Contesting the center

Open the [Smoke counterplay study](../.planning/v2.7-counter.md) directly in a browser. The short captioned video and the interactive replay work offline on the operator’s computer.

```sh
open .strategy-lab/exhibition/center27/report/index.html
open .strategy-lab/exhibition/center27/demo.webm
```

Start with **Race vs Contest · Astra 1 · Orange second**. In the gold square, grey Soldiers are STONE and white arrows show facing. Follow Orange 3 via **Push #434** in Contest. Step through the Push, Advance and Backstab. Return to the report and choose **Finish** to compare survivors. **Sol vs Late** checks what changes if the first two Phases stay fixed. The initials W, D and L always describe the challenger in the report. The worker log uses Astra’s perspective.

Rebuild and check the evidence without launching any Matches. Keep the ignored `center27` directory intact. Only the saved HTML files are needed to watch.

```sh
nvm use
node --import tsx scripts/exhibition/counter-cli.mjs center27 report
COUNTER_AUDIT=center27 node --import tsx --test scripts/exhibition/counter.test.mjs
node --import tsx scripts/exhibition/browser.mjs center27
```

The runner needs the complete local `ready27` archive, including its private files, to prepare a new session. For a separately authorized run, use a fresh name in place of `center27` and run the same CLI with `prepare`, then `play`, then `report`. Preparation verifies eight archived finals, validates four generated files in isolation and freezes the schedule. Play uses a 30-minute worker budget for 24 new starts and two repeats, with 90 seconds held in reserve before each launch. A stopped or unresolved run stays closed. Use `report` for partial evidence. Keep all sources, raw recordings and session files local.

## Watch the calibrated trial

Open the [December 15 trial](../.planning/v2.7-trial.md#local-result) on the operator’s computer. The completed session uses brief 2.7.0. Rival 1 and Rival 2 are the frozen Astra 2 and Sol 2 submissions from **v2.6**. The Astra and Sol entrants in this trial are fresh submissions.

```sh
open .strategy-lab/exhibition/ready27/report/index.html
open .strategy-lab/exhibition/ready27/demo.webm
```

Under **Watch the finals**, choose **Watch the ending** in the Astra 1 vs Sol 1 card. Before pressing Play, see how many Soldiers on each team occupy the four central squares. To compare rivals, scroll to **What changed with the opponent?** and choose the two linked endings for one opening. The replay selector distinguishes Initial, Revised and Final.

Rebuild the report and check the stored evidence without launching any new Matches.

```sh
nvm use
node --import tsx scripts/exhibition/cli.mjs ready27 report
CALIBRATION_AUDIT=smoke27 EXHIBITION_AUDIT=ready27 node --import tsx --test --test-concurrency=1 scripts/exhibition/{check,pairs,calibration,contraction}.test.mjs
node --import tsx scripts/exhibition/browser.mjs ready27
```

### Race for the center

The [contraction study](../.planning/v2.7-trial.md#contraction-study) uses the same 40 recordings. The report command above rebuilds the interactive page for a complete calibrated trial. The captioned walkthrough is a separate saved recording.

```sh
open .strategy-lab/exhibition/ready27/report/contraction.html
open .strategy-lab/exhibition/ready27/contraction.webm
open .strategy-lab/exhibition/ready27/counterexample.webm
```

Start with **Final · Astra 1 vs Sol 1 · Blue first**. Choose **Last shrink**. Orange leads 7–6. Count the squares each side holds inside the gold box, then step forward once. **Full replay** opens the same event with every intermediate Action available.

For a reversal, scroll to **When the center leader lost** and choose **Revised · Astra 2 (Blue) vs Rival 2 · Orange first**. Press **Play**. Watch what happens to Blue 5 after the fourth contraction. The short viewer skips between changes in center occupation and the positions around each shrink.

The second video shows the [earlier counterexample](../.planning/v2.7-trial.md#archive-comparison-result). To inspect it in the v2.6 report below, expand Sol 2’s four starts. Choose **Revised** against Cautious as Blue second and jump to events #2513, #3418 and #3831.

For the read-only comparison with the previous two-pair archive, run these commands with the same Node version. They print JSON and leave both reports untouched.

```sh
node --import tsx scripts/exhibition/contraction-check.mjs ready27
node --import tsx scripts/exhibition/contraction-check.mjs pairs26
```

Each record gives wins (`ahead`), draws and losses (`behind`) by the Phase 2 leader. `tie` counts equal positions at the checkpoint and `early` counts Matches that ended before it. `opposite` includes only openings where center control and total ACTIVE favored opposite teams. Its record belongs to the center leader.

## v2.7 · Practice calibration

Open the saved report on the operator’s computer. Select any W, D or L for the full Match. The four buttons in each group give the development entry’s side and initiative. **Astra 25** and **Sol 25** are the v2.5 initial entries. Higher scores mean easier practice. The other names identify frozen opponents.

```sh
open .strategy-lab/exhibition/smoke27/report/index.html
open .strategy-lab/exhibition/smoke27/demo.webm
```

The [calibration design](../.planning/v2.7.md) compares both entries on Smoke, with the same seed for each condition across all opponents. The first eight recordings come from the v2.5 Cautious controls. The 40 new starts cover Pincer and the four v2.6 finalists. The report compares each cross-family pair against the Cautious and Pincer reference. “Different” counts openings where the same entry gets a different W/D/L when the opponent changes. Use the two links for the same opening to inspect the first loss and the ending.

To rebuild and audit the saved session without playing Matches, run the following. The browser check uses local Chromium. The audit operates on a disposable copy and sets an exhausted budget before checking resume.

```sh
nvm use
node --import tsx scripts/exhibition/calibrate.mjs smoke27 report
CALIBRATION_AUDIT=smoke27 node --import tsx --test scripts/exhibition/calibration.test.mjs
node --import tsx scripts/exhibition/browser.mjs smoke27
```

The silent walkthrough compares the first loss and ending for Astra 25 as Blue with first initiative. The [calibrated trial](#watch-the-calibrated-trial) used this selection in `ready27`. That session is complete.

The report saves a private `private/roster.json` with the selected file references and hashes. Missing or invalid conditions, a failed repeat or no qualifying pair leave the opponent list empty. For a separate authorized experiment, `node --import tsx scripts/exhibition/calibrate.mjs smoke27 stage example27` verifies the calibration and creates an empty session with a fresh name. It copies the selected Strategies into private storage and labels them Rival 1 and Rival 2 in the shared 2.7.0 packet. Follow the two-pair instructions below using that name, skipping `exhibition prepare pairs`. Staging spends no Match budget. The prior work and labels are known, so this roster is for development practice only.

Preparing a separate calibration requires the original ignored `duel25` and `pairs26` sessions on the operator machine. A fresh checkout alone cannot recreate historical submissions. For a separately authorized rerun, replace `smoke27` with a fresh name and use `prepare`, then `play`, then `report` with `calibrate.mjs`. The original sessions remain read-only. Resume only through the same named session. Keep the first and last unscored repeats, the 45-minute cap and all existing attempts. After an interruption or integrity failure use `report` to inspect exclusions.

## v2.6 · Watch both pairs

Open the [two-pair Smoke exhibition](../.planning/v2.6.md) with a browser. No server is required.

```sh
open .strategy-lab/exhibition/pairs26/report/index.html
open .strategy-lab/exhibition/pairs26/demo.webm
```

Each final has its own four replays. The links show the first entrant’s side, initiative and outcome. **Compare the decisions** jumps to the first different Action in an opening, prioritizing changed outcomes. Expand an author’s starts to see each initial and revised Match with its final ACTIVE count. Practice points require all four prescribed starts across the two samples of a model against one opponent. Each sample covers only two starts per opponent.

For the comeback, choose **Sol 2 vs Astra 2** under **Watch the finals** and press **Play**. The viewer lists Blue first. The **Changed outcomes** links jump directly to both endings of each practice reversal.

To rebuild the HTML and audit saved evidence without launching Matches, use the installed workspace and local Docker images.

```sh
nvm use
node --import tsx scripts/exhibition/cli.mjs pairs26 report
EXHIBITION_AUDIT=pairs26 node --import tsx --test scripts/exhibition/{check,pairs}.test.mjs
node --import tsx scripts/exhibition/browser.mjs pairs26
```

### Run a new two-pair session

Use a fresh name for an authorized new experiment. The `pairs` argument selects [brief 2.6.0](exhibition-pairs.md). The packet includes the full contract, example and types. Use a private input directory containing `a1`, `b1`, `a2` and `b2`. Each subdirectory holds that author’s `initial.ts`, `initial.txt` and `initial.json`, then the equivalent `revision` files. Fill the JSON metadata from the generated `attribution.json` template. Keep the same model in a1 and a2, another in b1 and b2. Give each submission a distinct alias, for example Astra 1 and Astra 2. Disclose any assistance. The runner checks identity consistency, hashes and file sizes. Token usage and attribution are self-reported.

```sh
session=trial26
inputs=/path/to/private/entries
exhibition() { node --import tsx scripts/exhibition/cli.mjs "$session" "$@"; }
d=".strategy-lab/exhibition/$session"
exhibition prepare pairs
open "$d/brief"
import_entries() {
  for seat in a1 b1 a2 b2; do
    file="$inputs/$seat/$1"
    exhibition import "$1" "$seat" "$file.ts" "$file.json" "$file.txt" || return 1
  done
}
import_entries initial && exhibition practice && exhibition feedback
```

Deliver only each seat’s own `feedback/<seat>/results.json`, with its original packet, source and note. Each JSON file is limited to 32 KiB and four starts. The three public examples prefer a first own loss against Pincer (Rival 2 for calibrated practice), a first opposing loss against Cautious (Rival 1 for calibrated practice) and a last loss from a third start. Keep each author’s input separate. Do not disclose other submissions, notes or results. The local trial used a fresh context for each turn.

```sh
import_entries revision && exhibition freeze && exhibition play
exhibition report
open "$d/report/index.html"
```

One 45-minute execution budget covers both pairs and two unscored repeats. The first and last scheduled Matches are repeated. Use the same stop and recovery procedure described below. Earlier two-entry sessions keep their original schedule and feedback.

## Watch Astra vs Sol on this computer

Open the saved [v2.5 exhibition](../.planning/v2.5.md) directly. Viewing the files needs only a browser. The recordings and author files stay outside Git.

```sh
open .strategy-lab/exhibition/duel25/report/index.html
open .strategy-lab/exhibition/duel25/demo.webm
```

The eight final links show Astra’s side, initiative and outcome. Select **Watch the finish** and press **Play** to see the last contraction on Standard Cross. The short video shows this reversal and a Smoke exchange. Expand **Compare Pushes and losses** for both finalists. In **Watch the exchanges**, the paired Action links show the initial choice on the left and its revision on the right. **Compare all eight starts** opens the complete practice comparison for each author.

Practice also flags the first paired win in schedule order where fewer Soldiers finished ACTIVE after revision, if there was one. Select either number to see the ending. These counts add context and carry no points.

To reconstruct and check the saved run without author prompts or new Matches, use the installed workspace. The report command rebuilds the HTML from disk. The audit uses the isolated compiler and verifies a disposable copy of the recordings.

```sh
nvm use
node --import tsx scripts/exhibition/cli.mjs duel25 report
EXHIBITION_AUDIT=duel25 node --import tsx --test scripts/exhibition/check.test.mjs
node --import tsx scripts/exhibition/browser.mjs duel25
```

## Watch the fixture rehearsal

```sh
nvm use
docker image inspect --format '{{.Id}}' cowards-practice-{compiler,runtime}:v1.39.2
node --import tsx scripts/exhibition/cli.mjs rehearsal rehearse
open .strategy-lab/exhibition/rehearsal/report/index.html
```

On other platforms open the HTML file directly. The same command on a completed session rechecks the saved results. Use a new session name only for a separately authorized experiment. To regenerate just the spectator files run `node --import tsx scripts/exhibition/cli.mjs rehearsal report`.

Scout switches signal 1 to 2 and trained Reckless changes pressure 6 to −5. These edits are scripted in advance. Neither entrant is a model. Select a final start to watch it from the opening, or follow the exchange links and use **Back 5** and **Play**. Expand **Compare all eight starts** for matched practice replays.

## Evaluate two supplied entries

Keep each session local to one trusted operator. Use a new name such as `trial`. Two-entry sessions use author packet 2.5.0 by default. Existing sessions, including the old `blank`, retain their original brief. The shell function takes the command followed by its arguments.

```sh
session=trial
exhibition() { node --import tsx scripts/exhibition/cli.mjs "$session" "$@"; }
d=".strategy-lab/exhibition/$session"
exhibition prepare
open "$d/brief"
```

1. Give both authors the identical `brief/` directory. It includes the [new instructions](exhibition-author.md), the Play and Contract sections of the [earlier brief](exhibition-brief.md), TypeScript declarations and a legal example. Each stage has a single response of up to 8,000 tokens and a 65,536-byte file. Keep the short explanatory note separate. Keep author files outside the checkout or inside their ignored private directories. Never import the code as a module.
2. Fill in a copy of `attribution.json` for each submission. Supply a short public alias (letters, digits, spaces and underscores), track (`model-only` or `human-assisted`), model including version, settings, tools used, usage (prompts and tokens) and intervention. All are strings. Use `none` for no intervention, `unavailable` for unknown details. Keep the alias and model fixed. Record extra help or budget departures as assisted. One assisted submission makes the exhibition assisted. Manual imports cannot prove origin, settings or usage.
3. Import files as shown below. Practice freezes both initial files and trained Cautious. Give each author only their own `feedback/alpha/results.json` or `feedback/beta/results.json`, with access to their original brief, file and note. Keep HTML and viewer files on the operator side. Never share the session root. The separate folders are for manual distribution and offer no isolation against other users with access to the operator account.

```sh
exhibition import initial alpha /path/a1.ts /path/a1.json /path/a1.txt
exhibition import initial beta  /path/b1.ts /path/b1.json /path/b1.txt
exhibition practice
exhibition feedback
open "$d/feedback/alpha/index.html"
```

4. After one revision each, lock both before any further play. The final command renders a spectator directory containing only the report and public replay viewer. Run it after a stop as well to inspect exclusions.

```sh
exhibition import revision alpha /path/a2.ts /path/a2.json /path/a2.txt
exhibition import revision beta  /path/b2.ts /path/b2.json /path/b2.txt
exhibition freeze
exhibition play
exhibition report
open "$d/report/index.html"
```

## Reading the evidence

The last argument of each import is the private author note. Omit it for entries without a note. Keep these notes under 500 characters and out of the spectator report. The operator should record any deviations. The runner checks file sizes, hashes and submission count. Token use and note length are author instructions.

Each revision packet is capped at 32 KiB. It gives the eight scheduled outcomes, the entrant’s first losses from ACTIVE by cause, successful and blocked Pushes and both sides’ ACTIVE totals at each Phase end. An existing STONE falling from the board adds no loss. A blocked MOVE counts separately in the Action trace and contributes no blocked Push. The packet lists at most three public violation categories per start.

Three examples are selected in schedule order from distinct valid starts when available. The first looks for the entrant’s first loss of a Soldier on Smoke, favoring a lost Match. The second looks for an opponent loss on Standard Cross, favoring a won Match. The third looks for the last loss of either team, favoring a lost Match. Missing examples fall back to other valid starts. Each includes a public board before up to four recent Actions and their effects through the selected event. The selected moments are descriptive. Only the full valid outcome groups supply points.

The two authors have no role during execution. For the local Codex trial the operator used the same instructions in two fresh contexts, allowed only text reads and writes, then delivered one revision request per original context. Distinct folders and instructions prevent accidental mixing. Both authors share the host, so this procedure cannot prove independent access control.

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
