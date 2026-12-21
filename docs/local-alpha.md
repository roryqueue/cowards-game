# Playing together on one computer

New local starters use [Author v1](../CowardsGameSpec_LocalPlay_v2.0.md#local-author-callbacks). Keep `callbacks: "author-v1"` with the source. An unmarked submission uses classic callbacks. Use the clock and `lastAction.result` to check your own previous MOVE, even after displacement. Temporary `activationMemory` shares the Soldier's 2 KiB. WAIT spends a Cycle holding your facing. Choose when to Advance yourself. Editable TypeScript geometry helpers are available in Workshop and the MCP game guide.

[Match memory](../CowardsGameSpec_LocalPlay_v2.0.md#using-memory) starts at `null` for each player and each Soldier in every Match. Each valid return replaces that private value. To detect the opening Round, use `phaseNumber === 1 && roundNumber === 1`. A null value can also mean a later clear, even mid-Activation.

Your Soldiers start at the bottom facing UP in either position. RIGHT increases x and UP decreases y. Both callbacks receive `input.startingSide` as `"bottom"` in player coordinates. Use `mySoldiers` and `enemySoldiers` to identify teams and preserve each Soldier’s ID. Initiative is independent.

The local alpha runs unranked exhibitions and round robins on the host computer. Each player needs a separate account. Use separate browser profiles or [connect one local MCP process per player](mcp.md). Public replays work without signing in. The Workshop, Go backend, runtime and database listen on loopback. A room link alone does not provide remote access.

## Start the server

Use the Node version in `.nvmrc`, pnpm 11.1.2, Go 1.25 or later and Docker with Compose and Linux amd64 container support. Start Docker, stop any older Workshop launcher with Ctrl+C, and leave `DATABASE_URL` unset. Run from the repository root. If you use nvm, run `nvm install && nvm use` first.

```sh
corepack enable pnpm
pnpm install --frozen-lockfile
pnpm serve:friends
```

The first build downloads the compiler and runner images and toolchains. Keep the terminal running. Use [Create account](http://127.0.0.1:3000/auth/sign-up) in each browser profile. Pick distinct usernames and public handles. Keep passwords private. There is no password reset service.

Use the same host name and port throughout. Separate profiles keep cookies and drafts apart. Tabs in the same profile share the signed-in account. Use disposable credentials and play only with people you trust on this machine. Anyone with access to the host, its database or Docker can inspect private data. The compiled server binds to 127.0.0.1 and allows only local play routes. Keep it and the internal services off public networks. Do not forward the ports or share a tunnel. For development with hot reload, use `pnpm dev:friends` instead.

## Choose your starting side

In **Solo practice** or **Practice Match**, set **Starting position** to **Position A · Blue** (default) or **Position B · Orange**. Set **Initial initiative** to **Act first** (default) or **Act second** independently. Both choices apply to **Save & run** and **Launch test**. Coach offers the same controls for a new baseline. Fixed series still play both sides with both initiative orders.

The preview shows your opening. In Standard Cross the stones are near the opponent on the left in A and near you on the right in B. Soldier 1 starts at (2,11) in A and (9,11) in B. In Smoke the open terrain makes the two starts look similar. Try both.

**Watch latest Match** opens your side. In Arcade or Classic choose **Spectator** for the shared board, or select either team to sit behind it. **Link to #** preserves the event, camera and selected Soldier. The spectator view and Position A share axes. For a program marked **Global coordinates**, use Spectator to see its directions. **Inspect my decisions** follows the program’s recorded frame.

To try player coordinates on an existing global Strategy, open **Strategy setup → Port a copy to player coordinates**. Check code that flips directions, mirrors targets or infers a seat from IDs before submitting. Your saved revision stays intact. A global and a player-relative opponent can play together with matching orders and visibility.

To test against your last entry, submit a revision, then edit and submit another. Under **Practice Match**, select the new revision and choose the earlier one under **Opponent → My revisions**. Match the order format and visibility. For a mirror, choose the same revision twice. Select **Position B · Orange** and **Act second**, then **Launch test**. Blue acts first. **Inspect my decisions** shows only Orange’s observations.

**Rematch** and **Test draft from this start** keep a personal opponent fixed even after further submissions. Compare revisions against the same opponent version on the same arena, side and initiative. A changed preset or an unknown opponent version calls for a fresh baseline. Reviews across local settings are labeled separately.

## Starting examples

In **Workshop → Strategy playground → Program**, choose an example and its language. Previewing the source or trying a callback leaves your draft alone. **Load editable copy** replaces the editor and settings after a warning if you have work to protect. It never submits or selects a revision. The Scout lesson, trained examples and direct programming remain available.

| Example            | What to try                                                                                                                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Empty skeleton     | Complete both typed callback bodies before running.                                                                                                       |
| Minimal Strategy   | Inspect the empty orders. A real Match fills the quota automatically without objectives. Each Soldier returns WAIT for one Cycle.                         |
| Objective delivery | Run the Commander. Copy its objective into SoldierBrain and compare the returned zero with the null you get when you omit the objective.                  |
| Persistent memory  | Start with null, then supply the returned true on a second call. The example returns false. Memory persists in a Match. Playground calls are independent. |
| Awareness Grid     | Place terrain one square above your Soldier in program coordinates. Cell 7 changes from EMPTY to TERRAIN_STONE.                                           |

These are small demonstrations of Author v1 with Structured orders and Stone cover. The Rust and Zig wrappers read the specific compact JSON fields used here. Adapt the parsing if you change the data format.

## Strategy playground

Open **Strategy playground** below the code editor. Choose the draft or a saved revision, then select a callback. Smoke starts with all sixteen Soldiers. Pick a Soldier and tap an empty square to move it, or choose Terrain to toggle stones. A smaller board requires moving or removing pieces outside its bounds. Phase and bounds are independent so you can ask hypothetical questions.

For example, choose Orange, second initiative and Soldier 1. Put terrain at (2, 1) and preview SoldierBrain with Stone cover. The editor shows the spectator board. In player coordinates the Soldier is at (9, 11) and the stone hides three squares. A question mark means UNKNOWN. To change the perception alone, enable **Synthetic grid edits** and enter `[{"index":2,"contents":"EMPTY"}]`. The result is labeled synthetic.

**Preview input** builds the observation without compiling or executing. **Run one callback** shows the exact input, raw return (including returned memory when available) and validation verdict. A valid Action has not been resolved. There is no continuation or retained state. To try another Cycle, supply any memory, objective and feedback yourself. Blank memory means null and blank objective means absent. Choose the Commander to try selection. Its raw list precedes quota truncation and automatic fills.

The playground uses the same isolated compiler, runtime and [resource limits](#credentials-and-resource-limits) as local practice. Source is limited to 64 KiB, StrategyMemory to 32 KiB, combined Soldier and Activation memory to 2 KiB and an objective to 1 KiB. The guest has one second per call, a 256 KiB output limit and a 64 KiB stderr limit. WebAssembly also has 10 million fuel and a 64 MiB memory limit. Each run uses a compiler request (15 per account per minute, 60 server-wide, shared with validation and submission). Previews have a separate 60/180 limit. Nothing is submitted, selected or added to Match history.

## Name and field a tested revision

In **Practice Match**, choose a saved **Revision** and give it a private name. You can keep editing the draft while practicing a saved ID. **Launch test** uses the dropdown. **Recorded starts and repeat options** lets you try that ID on a previous solo start, including a mirror against a fixed revision. A different opponent version, missing conditions or incompatible settings need a fresh comparison.

Tests belong to the exact ID, even when two submissions share source or a name. Completed solo tests include Coach trials. Series and competition results stay in their own histories. In Coach, **Try an accepted candidate** brings a compatible revision back to the current coaching moment.

**Select for competition** remembers a revision across visits. Check the ID and recorded starts in Competitions before creating or joining. Entry locks your choice. Renaming, practicing or changing the selection later leaves that entry intact.

## Coach your team

Open **Workshop → Coach your team** after signing in. The launcher adds a private notebook to the local database on startup. No new keys or services are needed. A fresh account can start without visiting the code editor.

1. Name the team and describe one principle, such as “Leave an escape route for every Soldier.” Choose a saved revision or let **Create team** save a trained TypeScript example. Choose **Reckless**, **Standard Cross**, **Cautious** and **Play baseline** for the example below.
2. Choose **Watch from start**. Seek to #581, then choose **Coach this moment**. You can also use **Final result → Backstabs** or the **Public event** menu in coaching. The caption is a recorded fact. Your instruction is an idea to test. Try “Give opponents more space so they can’t reach our rear.” Choose **Blue caught from behind** and **Save coaching moment**.
3. Choose **Give contact more space**. Reckless changes only `pressure` from 6 to −5. This makes close contact less attractive and can give up a useful Push. Inspect **Source diff** if curious. Choose **Validate & save candidate**, then **Run candidate from this start**.
4. Read the two outcomes, open the first differing Actions, then follow the next relevant event in each replay. Both start from the same opening with Blue at the bottom and acting first. Later positions can differ. The original event might never happen again.
5. Record a reason and choose **Keep current**, **Field candidate** or **Revise again**. Keeping returns you to the Match list. Revising lets you try another idea from the same saved moment. Fielding changes the team for future choices. **Lineup & decisions** shows up to 12 choices and can restore a prior revision. Even a winning candidate stays on the bench until you field it.
6. **Review room entry** prefills the normal competition form. Review the revision, orders, visibility, arena and seats before entering. Changing your lineup leaves all existing entries and Matches untouched.

**One observed exchange.** Both Matches used Structured orders and Stone cover. At Blue choice 49 (#543), Blue 5 moved left from (6,6) instead of up. Orange 6 turned left in the original and down in the trial (#549). In the original, Orange 6 caught Blue 5 from behind at #581. In the trial Blue 4 caught Orange 2 at #602 before Orange 6 finally caught Blue 5 at #645. Blue suffered six Backstabs instead of seven but lost one ACTIVE Soldier to contraction instead of zero. Cautious won both Matches, finishing with five ACTIVE in the original and three in the trial. Is buying time for Blue 4 worth risking the rim?

**Which starts count?** Coaching uses completed Matches with your fielded revision among your latest 12 solo runs. The server checks the exact opponent revision, settings, arena, seat and seed. If an opponent changed or the original dropped out of recent history, run a fresh baseline and pin a new event. The frozen JSON / Clear series is a separate experiment. Blue falls can include a STONE Soldier falling later. Blue lost to contraction counts Soldiers who were ACTIVE immediately before the rim disappeared.

### Review an outside proposal

Open **Work with an outside agent**. Read the preview before copying. It includes your instruction, a public event, the measure, language, setup and rules. **Include my saved source** adds only your fielded code. Remove any secrets from what you choose to share, including comments. No account credentials, private Soldier views, memories, objective payloads or opposing source are added by the game. You decide whether and where to paste the brief.

Use **Paste a proposed revision** for a full file in the same language, then inspect the diff. Saving runs the usual isolated checks. Invalid code stays editable. The proposal and the direct editor use separate encrypted browser drafts, recoverable with the same account, browser and launcher session. If the team changed in another tab, copy the proposal for review, reload and compare it with the new lineup before resubmitting. An older proposal must be deliberately discarded before a new paste.

Automatic changes require the exact current trained Reckless or Cautious source. To write your own Strategy or edit Scout’s signal, return to **Strategy Workshop**. Use **Field a saved revision** to select an existing revision. Inspect private Soldier observations only through the Workshop’s owner review.

## Your first two Strategies

1. Open [Home](http://127.0.0.1:3000/). Choose a prediction in the staged lesson, then rewind. The arrow shows facing. A sideways Push can displace a Soldier. An ACTIVE enemy directly behind it at a Cycle check turns it to STONE. Contraction removes the outer ring.
2. Choose **Play Scout with Stone cover** and sign in or register. Keep **Starting position** on **Position A · Blue** for this walkthrough. **Run Scout vs Cautious** validates the TypeScript code, saves a revision and launches Standard Cross. Scout picks one ACTIVE Soldier and sends it toward (5,5). The Commander sees the whole board at Round start. A Soldier must decide each Action using its current view.
3. Choose **Watch latest Match**. In **Final result**, choose **Edit Strategy**. The Workshop loads a copy with the recorded side, arena, orders and visibility. Preset rematches use the current trained opponent. **Inspect my decisions** shows your private pre-Action view alongside the actual board. In **Blue choice**, pick 8. At (3,5), the stone at (3,4) hides three squares, including (4,3). Predict what stepping right will reveal. At choice 9, the stone at (4,3) is visible.
4. Choose **Back to editor**, then **Change signal to 2**. **Save & run** is directly below the code, one Tab away. **Compare revisions** opens at the first different Soldier or Action. At choice 8 Scout now turns up. Facing the stone costs a Cycle and leaves the same squares hidden. Does your new plan ever get around it? Try a different response, such as looking only once before moving on.
5. **Rematch** selects a Match from your latest 12 solo runs. For a fair comparison, play both revisions against the same opponent. **Test draft from this start** uses your current draft against that personal revision or the current version of the preset. Later positions can change. Public replay links keep the Soldier’s view private.

The Workshop shortcuts take you to **Code** for the editor, **Setup** for language, orders and visibility, and **Practice** for the saved revision, opponent and arena. Keep the arena and opponent the same for a matched comparison.

**Watch a recorded Match** on Home opens Vanguard Pressure vs trained Reckless on Smoke without an account. **Play highlights**, **First Backstab** and **See before** let you study facing. **Play this Strategy** preserves JSON / Clear. Run Vanguard, then change centerBias from 1 to 8 and compare Blue choice 37. Which Soldier opens Round 3?

Use **API help & completion** or Ctrl+Space to insert a field. Escape cancels completion. To resume after a reload choose **Recover draft**. A signed-in browser keeps one encrypted recovery copy per account, including the label and notes. Editing a new draft replaces it. Recovery requires browser storage and the same running server. Only submitted revisions survive a server restart. Guest practice has no private recovery. Use separate profiles for different players.

For independent sessions on a disposable stack see the [facilitator guide](playtest.md). No registration is required to view the lesson or public recording. Neither runs a Strategy.

## Search a replay

Did Orange 5 keep trying a blocked MOVE? Open the [original Vanguard replay](http://127.0.0.1:3000/matches/vanguard/replay) and expand **Search replay events** below the playback controls. Choose **Orange 5**, **MOVE** and **failed**. Nine results span two pages. Choose **Before #366**, then **#366** to see the first block. The final one is #564. All nine name a STONE Soldier as the obstruction. The recording establishes what happened. It cannot explain the author’s intent.

Filters combine. Activation and Cycle numbers start at one. Activation counts both teams’ slots within the Round. **Failed** includes MOVE and Push blocks and walking off the board. A successful Push counts as one MOVE. Filter by returned for an uncredited return. Use event type **PUSH RESOLVED** for the Push itself. A loss belongs to the affected Soldier. For a Backstab victim, look for **SOLDIER STONED** with reason **BACKSTAB**. In the [trained replay](http://127.0.0.1:3000/matches/vanguard-trained/replay), filter only **CONTRACTION RESOLVED** and open **Before #1076** to inspect the last board before the edge disappears. Copy an event link to share its public position.

## Private diagnostics

For matched solo starts, **Matched start** shows the first recorded decision that differs. If only the boards differ, it shows that change. Open **Earlier** and **Selected** to see the corresponding replay positions. Missing evidence can hide a difference. The first change alone cannot explain the outcome.

Choose **Show private diagnostics** in Workshop owner review or in a completed series position’s Activation panel. For a matched pair use **Compare private diagnostics** in owner review, Coach or the series position. The account must own both practice runs. The practicing side alone supplies the counts, even in mirrors. Follow the first occurrence links to the public board and use **Inspect Activation** separately for the private evidence.

- Explicit orders and automatic fills use the recorded prefix of accepted selections. Count a selected slot once even if the Soldier never gets a call. The Cycle distribution includes zero and ignores repeated skips. **Closed without Advance** uses called slots with an Activation end event. It includes voluntary STONE and other endings. A Match can finish before a slot closes.
- Count a delivered objective once per called Activation, even over many Cycles. Distinct signals count unique values including zero across readable Structured deliveries. JSON has no signal measure.
- Count changes to the whole JSON value per Commander or Soldier call, separately for each Soldier. Key order is irrelevant. Violations retain memory. Missing initial values or returns reduce coverage. Counts use only known cases. Unavailable evidence stays unavailable.
- Matching requires the same arena, opponent and exact opponent revision, settings, side and initiative seed. Cross-setting reviews stay separate. Compare selections at the same Round slot, objectives at first delivery, Actions at resolution and boards at corresponding public events. The links on each side use that Match’s own sequence numbers. Later outcomes can differ for many reasons. Sharing a link reveals no private counts or values.

## Inspect an Activation

In the Workshop, open **Inspect my decisions** on a completed Match from your latest 12 solo runs. Pick a choice and select **Inspect Activation**. In a comparison, choose the earlier or selected revision. **Back to choices** restores the original view. For a fixed JSON / Clear series or rematch, expand the opponent in **Practice series** and choose **Inspect Activation** beside a completed Match.

- Choose Phase and Round, then an Activation. Numbers include the opponent’s interleaved slots, so gaps are normal. **Soldier** jumps to that Soldier’s first Activation. **Next Activation** also reaches selections that never got a turn.
- Read **Commander selected** and **Automatic fills** together. In the [automated mirror example](../apps/web/e2e/alpha.spec.ts), Orange 8 receives signal `0` in Round 1. In Round 2 the Commander orders Orange 7 without an objective. The engine adds Orange 1. Both show **Objective · absent**. The recorded order count distinguishes the two.
- Step through the Cycles to compare the actual area with the recorded Awareness Grid. Check the resolution and Advance for each Action, then the Activation end. **Replay Cycle** opens the public event. A selection can end before the first call. A violation can leave a call without an Action.
- **Show objective** and **Show memory** reveal private JSON separately for this Activation. Memory shows the values before and after selection or a SoldierBrain call. A violation retains the previous value. A valid return can clear it to `null`. Switching Activations hides these values again.

**Open Cycle in playground** copies the pre-Action position, the recorded revision and the Soldier’s private inputs, including memory and the objective. It replaces the current playground setup. Choose **Preview input** to see what the Soldier saw, edit the position or **Run one callback**. **Clear private setup** resets the playground. The draft and fielded revision stay unchanged. This requires a complete recording of your own call.

Only the practicing side is available, including in a mirror. Earlier recordings can lack the selection count, initial memory evidence or observations. **Unavailable** means the recording cannot establish that fact. The inspector never runs a Strategy. Ordinary playback, shared links and coaching briefs omit these details.

## Watch a Match

Open the [public recording on Smoke](http://127.0.0.1:3000/matches/vanguard-trained/replay) without signing in. Choose **Play Cinematic** for the whole Match. It starts at the current event, holds the formation, skips most unchanged boards and slows down for exchanges and contractions. Watch the Push, the Advance and the Backstab separately at [#497–500](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=497). The finish stays on screen until you leave or replay.

**Watch the upper left of each Arcade square.** A number counts the chances left to Advance in an open Activation. A check means the Soldier has Advanced. A turn, a wait or a blocked move spends a chance. Being pushed earns no credit. A teammate can still make room. At [#1173](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=1173), play Cinematic and follow Blue 8 and Orange 4. Both need an Advance. The [countdown](replay-art.md#the-last-chance) works with motion off.

**Pause Cinematic** keeps your place. Step one event in either direction, change perspective, follow a public link or drag the timeline to inspect even a skipped Action. Resume from that position, choose **Start** to return to the opening, or choose **Full playback** and press **Play replay** for every event. Speed and Motion apply to Cinematic. With System motion and reduced motion enabled, positions change without animation.

**Play highlights** pauses before key Actions. The numbers beside the team portraits count ACTIVE Soldiers at the displayed position. **Stop highlights** holds the frame. **Rewind exchange** plays the current or most recent exchange once. Try [#498](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=498), where Blue pushes a teammate into position for a Backstab. Then rewind [#938](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=938) to watch Orange use the edge against Blue.

- **Arcade** shows a foundry on Smoke and a forest on Standard Cross. Blue starts at the bottom with a single stripe. Orange starts at the top with two studs. A helmet or fox ears identify each team across seat swaps within a pairing. Two eyes face down, a visible back means up and the brim or muzzle points left or right in profile. A Soldier that turns to STONE keeps its last facing as a grey statue. Mossy blocks are terrain. A red cross on a standing Soldier means blocked, a cross on a vacated square marks a fall.
- **Classic** shows facing arrows, numbered pieces and STONE diamonds. On compact boards select a Soldier to see the number in the inspector. Switch looks at any point. **Motion → System** follows reduced motion, **On** enables effects and **Off** holds still frames. Browser storage remembers these choices when available.
- **Play replay** follows the timeline at the selected speed. Clear **Skip idle events** to include lifecycle events. Step buttons always move one event. Drag the slider to seek, or choose a timeline row. **See before** and **Show result** compare positions. **Link to #** opens that public event. Copy the address to share it on this installation.
- **Final result** reveals the outcome, totals, event links and next steps. **Practice changes** opens the solo side’s losses. Use **Edit Strategy** for an owned Match to inspect decisions in the Workshop. Only public side or opponent names appear on solo replays. The public recording names its two fixed Strategies.

### Try Soldier training

Open **Soldier training · TypeScript** near the editor. Load an editable solo opponent with the current visibility and orders. Cautious aims for the interior. Reckless seeks side contact and tries uncertain Pushes. To keep a TypeScript draft, choose **Append trainedStep** and call the helper inside your brain. See the [author guide](soldier-training.md) for examples and limits.

Solo Matches use trained opponents. The twenty-Match series and its four-Match rematches use a fixed opponent lineup. [How the Workshop compares revisions](soldier-training.md#comparing-solo-matches).

## Keep or port an existing Strategy

- **Load source** or **Rematch** opens an editable copy under the revision’s own settings. Recover a private draft before editing.
- To port a JSON Strategy, choose **Keep code and switch to Structured orders**, then **Visibility → Stone cover**. For example, replace `objective: { rally: [5, 5], hurry: true }` with `objective: { targetX: 5, targetY: 5, signal: 1 }`. Read the new fields in SoldierBrain, interpret 1 as hurry and handle `UNKNOWN` separately from `EMPTY`. Or omit the objective and guard its absence. Validate, label and submit a new revision. The original stays available.
- **Order format** and **Strategy language** load fresh code. Language changes keep both settings. Changing visibility keeps the source. **New Scout** resets the current language to Structured / Stone cover. The Strategy library loads JSON / Clear examples.
- Bookmark [classic Workshop](http://127.0.0.1:3000/workshop?starter=classic) to start future drafts with JSON / Clear. The ordinary Workshop link starts with Structured orders and Stone cover. For the fixed four- or twenty-Match series, choose a JSON / Clear revision or **Load JSON / Clear starter**, validate and submit.

## Try cover

Under the [v3.0.2 local play rules](../CowardsGameSpec_LocalPlay_v2.0.md), new [Workshop](http://127.0.0.1:3000/workshop) drafts use **Structured orders · Stone cover**. All four languages support both order formats and all three visibility settings in single Matches and competitions.

| Visibility  | What an adjacent blocker hides                                 |
| ----------- | -------------------------------------------------------------- |
| Clear       | Nothing. The entire 5×5 Awareness Grid stays visible.          |
| Stone cover | Terrain stones and STONE Soldiers of either side cast shadows. |
| Full cover  | ACTIVE Soldiers on either side cast the same shadows too.      |

The Commander still sees the whole board at Round selection. Every applicable Cycle, the Soldier gets 25 cells in row order. Only the outer ring can be obscured. A straight blocker hides up to three squares behind it. A diagonal blocker hides the far corner. With Stone cover an ACTIVE Soldier leaves its potential Push landing visible. Full cover can hide it. Shadows combine. WALL always wins and FALLEN never blocks. A cell with `contents: "UNKNOWN"` has the usual coordinates and no facing. Ground, terrain and Soldiers look identical there. Your orders and memory may still give you clues.

1. Sign in to inspect your decisions. Choose **Orders and sight → Load Peek · TypeScript** with Stone cover selected, confirming replacement if prompted. Peek needs no objective, so it works with either format. Set **Arena** to Standard Cross and **Opponent** to Cautious. Choose **Save & run**. Guest practice uses **Validate source → Submit revision → Launch test** and public replay only.
2. Watch Blue approach the cross. Peek tries to step sideways when the square two ahead disappears. Open **Inspect my decisions** or **Compare revisions** in the Workshop. Use **Next obscured view** or the **Blue choice** menu. Compare the same 5×5 area on the actual board and in the recorded view. `?` is obscured, `·` empty and `×` a wall. The center is your Soldier. **Before #** and **View Action #** open the corresponding public replay events without private observations.
3. Change only visibility and run again. With Clear, the same code sees the stone and everything behind it. With Full cover, even the opening friendly line can hide cells. Try Smoke against Reckless. When a potential Push destination is unknown, would you risk a blocked Cycle or look around first?

Single Matches pair Cautious or Reckless with the same settings automatically. In **Competitions**, everyone must submit matching orders and visibility. Practice series keep JSON and Clear. Cover validation checks Blue’s opening selection on Smoke and the first SoldierBrain call, even if the Commander submits an empty list. Later positions can still expose mistakes.

See the [experiment notes](../.planning/v1.42.md) for staged positions and a reproducible command-line run.

## Required Activations

Each Phase requires 1, 2, 3 and 4 Activations per team in successive Rounds. If you have fewer ACTIVE Soldiers than the quota, all must activate. Your Commander picks the order. When a valid list is short, the game keeps your choices and adds unselected ACTIVE Soldiers in ascending number order with no objective. A selection violation discards the list and fills every required slot the same way. This applies to both JSON and Structured orders.

Your last Soldier must activate every Round. A successful MOVE earns Advance credit unless it returns to the square that Soldier left on its previous successful MOVE. A return is legal, even with a Push. It updates position, facing and the departure square, spends one Cycle and leaves the slot open. TURN, WAIT, blocks, skipped selections and Round or Phase changes preserve that square. Being Pushed by either team clears it and resets lastSuccessfulMoveDirection to null without granting credit. With no remembered square the next successful MOVE earns credit. Credit starts false and stays earned for the rest of the Activation, even after a return or displacement.

After Cycle 12, remove all selected Soldiers still ACTIVE without credit together as FALLEN. Their squares are empty. This includes automatic fills and early closures. Invalid decisions close the slot immediately. Check victory once after removal, before contraction. Mutual elimination draws. Combat ending the Match cancels cleanup.

## Try Structured orders

Structured orders are the starting format. A signal is a private convention between your Commander and SoldierBrain. The engine gives the number no special meaning.

The Strategy sees the whole board when choosing Soldiers for the Round. Give each selected Soldier a `soldierId` and optionally one objective.

```json
{
  "soldierId": "bottom-soldier-3",
  "objective": { "targetX": 7, "targetY": 4, "signal": 3 }
}
```

Use exactly these three integer fields. Check each coordinate against the current board’s inclusive minimum and maximum after contraction. Occupied squares and terrain are fine. Signals range from 0 to 15. You decide what they mean. Omit `objective` for no advice. Zero is a signal. Null, extra fields and strings are invalid. Only the first Round quota of orders counts, within the usual transport limits.

The lead Scout gets an objective. Soldiers added by the engine use (5,5) and signal 0 as their own fallback. The Scout heads for (5,5). When sight two squares up or down the route is obscured, signal 1 tries a step right into a visible empty square if that would avoid an immediate reversal. Signal 2 turns toward the blocker. With Clear this branch never fires. Its SoldierBrain gets the same objective throughout the Activation and a fresh 5×5 Awareness Grid each applicable Cycle. No order moves a Soldier automatically. Try assigning a second Soldier to approach from the side.

**Validate source** checks compilation and samples Blue’s first Smoke selection. Later invalid orders can still cause a player violation. Choose **Submit revision** and **Launch test** against Cautious, Reckless or a compatible saved revision of your own, or use **Save & run** when signed in. For two different authors, [enter a competition](#enter-a-competition) with matching formats. Practice series require JSON and Clear.

A 12×12 board allows 2,304 messages plus omission per selected Soldier. That shrinks with the board. Coordinates can form a codebook. Selection, ordering, memory and visible behavior can still convey information. Public replays keep the objective, code and private memories hidden.

### Compare the formats

Use the [disposable playtest setup](playtest.md#prepare-and-reset) and a fresh account. Allow 10 minutes per format and swap which goes first between players. Load Scout, select **Clear** for both runs, then use **Keep code and switch to JSON** if JSON goes first. Use Smoke and Reckless both times.

1. Ask “Can you get two Soldiers to approach the same enemy from different directions? What should they do if one route closes?” Give equal time to edit and play. Note time to first working attempt, queue delays and where help was needed.
2. Watch the replay. Ask “What surprised you? Show me the decision that explains it.” Use **Rematch**, keep the code and switch formats. Adapt the objective if necessary. Run again, then choose **Compare revisions across settings**. If there is also an earlier compatible revision with identical settings, **Compare revisions** selects that one first.
3. Ask “Which version would you spend another ten minutes improving, if either? What would you change?” Record preference, explanation and voluntary edits separately from wins. Note whether time went into tactics or packing data.

## Credentials and resource limits

`pnpm workshop:up` creates a private password file at `${XDG_CONFIG_HOME:-~/.config}/cowards-game/cowards-workshop.password` (mode 0600). The filename follows the Compose project name. The launcher runs this step automatically. It updates the role on existing Workshop volumes through the container's local socket, preserving accounts and Matches. Stop old launchers before upgrading. Any manually configured client that uses the old password needs the new credential. Keep this file private and out of the repository.

- The web process allows 30 combined sign-in and registration attempts per rolling minute. Validation and submission share 15 requests per player and 60 overall. Practice launches and competition changes each allow 12 per player and 60 overall. Sprite submissions and default changes share 30 requests per player and 90 overall. These counters reset with the server. After a rate limit, wait a minute before retrying.
- Account, room and practice requests allow 4 KiB of JSON. Sprite requests allow 8 KiB. Validation and submission allow 512 KiB of JSON including escapes. Strategy source still has a 64 KiB limit.
- Each player can have one solo Match and one practice series in progress. Rooms a player has entered can have up to 60 queued or running competition Matches combined. The shared queue allows 120 pending or running Matches. When the final entry would exceed a limit, the seat stays open. Wait for Matches to finish before joining again.

## Native PostgreSQL

The optional `pnpm dev:local` launcher needs PostgreSQL client and server tools on your path. It creates a dedicated cluster under `${XDG_DATA_HOME:-~/.local/share}/cowards-game/postgres` with peer authentication on its private socket and SCRAM on loopback. It uses a separate `native.password` file alongside the Compose credential. Use `PGPORT` and `COWARDS_PGDATA` to select another port and directory. Stop this cluster with `pg_ctl -D "${XDG_DATA_HOME:-$HOME/.local/share}/cowards-game/postgres" stop` or substitute your chosen directory.

For a native PostgreSQL cluster, start it separately, replace any shared password and verify its host authentication settings. Supply a dedicated loopback `DATABASE_URL` for `cowards_workshop`. The launcher leaves externally managed credentials and server configuration alone.

## Choose a team sprite

Open [Account → Team sprites](http://127.0.0.1:3000/account#team-sprites). Pick Rook, Fox or one of your custom sets and check both team colors, facing and STONE. Select **Save default** for future practice and competitions. **Automatic** restores the original Rook and Fox assignments. You can [submit a custom 16×16 set through MCP](mcp.md#give-your-team-a-sprite), then refresh the page.

In Competitions, **Team sprite** starts on your default. A different choice applies to that entry only. The sprite follows your team through the side swaps and retries. Your choice locks as soon as you enter, even while waiting for another player. People watching a public replay can see your chosen art and its name. Use Arcade to see the sprites. Classic keeps its numbered pieces.

## Enter a competition

1. In the [Workshop](http://127.0.0.1:3000/workshop), select a language and edit the starter. Give the revision a label, select **Validate source**, then **Submit revision**. Use **Load source** on a saved revision to edit a copy. Only submissions are permanent. The browser warns before leaving an edited draft. Agree on both settings before submitting. Everyone in a room needs the same order format and visibility. On phones, **Wrap lines** changes the display while preserving indentation and the submitted text.
2. Choose **Smoke** or **Standard Cross**, an opponent and **Launch test**. The latest solo Match and up to 11 earlier ones remain available in the Workshop. If a status read fails, the page retries with increasing delays up to 15 seconds. It never automatically resubmits a launch. Review the public replay. **Final result** and **Match-end statistics** reveal the outcome and totals when you want them. With a JSON / Clear revision, choose one opponent under **Practice format** for four Matches or the full roster for 20. Compare finished runs with matching arenas and opponent revisions.
3. The host opens [Competitions](http://127.0.0.1:3000/competitions), selects a revision and sprite, names the competition, picks the arena and number of players, then selects **Create and enter**. Two seats make an exhibition. Three to six seats make a round robin.
4. Choose **Copy room link**. Each other player opens the link on the same computer in their profile, selects their own revision and sprite and chooses **Join competition**. The link follows a player through sign-in or registration. New players can submit a revision and choose **Return to room**. Anyone with a local account can fill an open seat. A player can enter once per room. Entries cannot be changed. Use a new room for a rematch.
5. When the room fills, Go queues every pair in both side assignments with both initiative orders. The total is four Matches for two players, 12 for three, 24 for four, 40 for five or 60 for six. The local worker runs one Match at a time by default. You can leave the page and return using the room URL.
6. Open **Replay** for any finished Match. Blue starts at the bottom and Orange at the top. Standings appear after the entire matrix finishes. A win earns three points, a draw one and a loss zero. Wins break points ties. Equal records tie. These results never affect trial ladder Seasons or ratings.

## Choose queue capacity

Use `COWARDS_LOCAL_MATCH_SLOTS=2 pnpm serve:friends` to try two Matches at once on a host with spare CPU and memory. Stop the launcher with Ctrl+C before changing capacity. Restart with `pnpm serve:friends` and the variable unset or explicitly set to `1` to return to serial play. Both services reject other values. Keep one launcher per database. No data migration is needed.

Go reserves capacity before claiming a job. Manual runs and background polling use the same limit. The loopback runtime accepts up to the same number of jobs, each with its own coordinator. Two slots can run four isolated side containers at once. Every guest call still starts a fresh process. Competition scoring waits for all four conditions for every pair. More host contention can affect wall-clock limits, so use one slot if timeouts increase.

A running solo practice Match refreshes every 500 ms after the previous response. Queued Matches, series and rooms keep their existing refresh schedules. Automatic Workshop test polling stops at a terminal result.

## Recover from an interruption

If a compiler is unavailable, check Docker and restart the launcher. A validation service failure gives no verdict on the Strategy. A player runtime violation is an event in the Match. A system failure produces no result. Pending jobs survive a restart. Go marks an abandoned running claim as failed after five minutes. Any entrant can select **Retry failed Matches**. The earlier jobs remain recorded and successful conditions are never rescheduled. For practice, launch a fresh run after fixing the service.

An explicit `practice_busy` response means the runtime did not start the Match. Go waits and retries the same claim within its four-minute budget. Do not resubmit a room while work is pending. An HTTP 500, transport error or exhausted budget is a system failure. Check Docker availability, host load and the launcher log before retrying. If Docker cleanup fails, use `docker ps` to identify leftover containers and confirm that no active launcher owns them before removing any individually.

The runtime logs fixed messages for container failures. `practice-container startup_timeout` means no ready response arrived within 15 seconds. `startup_failed` means the transport closed or the response was unusable. `cleanup_failed` means Docker did not confirm removal. Both startup and cleanup can fail on the same attempt. These messages contain no Strategy inputs. Check `docker info`, available memory and the practice images before retrying.

Stop the launcher with Ctrl+C. Run `pnpm workshop:down` to stop PostgreSQL and Redis while preserving the volume. Use `pnpm serve:friends` again to resume. The default `pnpm dev` also permits a single shared guest Workshop. Sign in before writing anything private.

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
  Runtime --> Kernel[TypeScript game engine]
  Kernel --> Bottom[Isolated bottom container]
  Kernel --> Top[Isolated top container]
  Kernel --> Chronicle[Chronicle recording and reconstruction]
  Chronicle -->|verified terminal result| Queue
  Queue -->|complete or failed system| DB
  Go -->|public scores and server-only Chronicle| Web
  Web -->|public replay projection| Players
```

Each side has a separate Docker container and a fresh process per call. The compiler and runner have read-only roots, no host mounts, no network and bounded resources. Only compilation and WASI artifact staging use writable temporary storage. Runtime limits include one CPU and 128 MiB per runner. The compiler has 768 MiB. The local compiler and runner use Python 3.13.18. Validation uses Python 3.9 grammar. The shared contract limits source to 64 KiB, StrategyMemory to 32 KiB, SoldierMemory to 2 KiB and a JSON objective payload to 1 KiB. Structured orders also enforce the three-field limit. The service keeps up to 12 checked compiler results in memory. Submission and execution look up exact source content and language. Each Match separately checks the submitted metadata, proof and artifact bytes against the compiler result before dispatching a copy. A restart or eviction requires compilation again. Local checks supply no production attestation.

## Feature support

| Language   | Isolated validation and execution          | Saved revisions | Practice 1 / 4 / 20 and comparison | Exhibition and round robin | Public replay | Counted |
| ---------- | ------------------------------------------ | --------------- | ---------------------------------- | -------------------------- | ------------- | ------- |
| TypeScript | Transpiled JavaScript, Node                | Yes             | Yes                                | Yes                        | Yes           | No      |
| Python     | Python validation and isolated interpreter | Yes             | Yes                                | Yes                        | Yes           | No      |
| Rust       | Rust 1.95.0 to WASI, Wasmtime 45           | Yes             | Yes                                | Yes                        | Yes           | No      |
| Zig        | Zig 0.16.0 to WASI, Wasmtime 45            | Yes             | Yes                                | Yes                        | Yes           | No      |

Single Matches and competitions support all six settings combinations in every language. The four- and twenty-Match series require JSON / Clear. The local score table is separate from the hosted ladder. See [counted prerequisites](alpha-counted.md) for the provider, execution version and authority gaps.

## Measure player wait

See the [measured results and limitations](../.planning/local-alpha-performance.md). Use a disposable PostgreSQL 18 instance and the service test ports. The example assumes the local Workshop Redis is already up. With no Redis, append `--skip-redis` to the benchmark command. Run one benchmark at a time with no other suites active.

```sh
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
docker run -d --rm --name cowards-timing -p 127.0.0.1:55439:5432 \
  -e POSTGRES_USER=cowards -e POSTGRES_PASSWORD \
  -e POSTGRES_DB=cowards_workshop_test postgres:18
export DATABASE_URL="postgresql://cowards:$POSTGRES_PASSWORD@127.0.0.1:55439/cowards_workshop_test"
unset POSTGRES_PASSWORD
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
COWARDS_REQUIRE_ACCOUNT=1 pnpm e2e:service --alpha-only --serve
pnpm e2e:service --practice-only
bash scripts/build-practice-images.sh
COWARDS_RUN_CONTAINER_SANDBOX=1 pnpm exec vitest run --maxWorkers=1 apps/runtime-service/src/local.test.ts
COWARDS_RUN_PRACTICE_MATRIX=1 pnpm exec vitest run --maxWorkers=1 scripts/local-matrix.test.ts
pnpm workshop:test-go
pnpm workshop:down
```

The service suite uses ports 3187, 8088 and 3108. With the default Compose setup, the launcher creates a separate `cowards_workshop_test` database if needed. If using custom local credentials, create that database on the same server first. The combined browser suite includes a guest practice flow, so leave `COWARDS_REQUIRE_ACCOUNT` unset for that suite. CI runs the two groups separately with `COWARDS_REQUIRE_ACCOUNT=1 pnpm e2e:service --alpha-only --serve` for the friends launcher and `pnpm e2e:service --practice-only` for guest practice.
