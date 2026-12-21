# Soldier training

New local starters use [Author v1](../CowardsGameSpec_LocalPlay_v2.0.md#local-author-callbacks). Keep `callbacks: "author-v1"` with the source. An unmarked submission uses classic callbacks. Use the clock and `lastAction.result` to check your own previous MOVE, even after displacement. Temporary `activationMemory` shares the Soldier's 2 KiB. WAIT spends a Cycle holding your facing. Choose when to Advance yourself. Editable TypeScript geometry helpers are available in Workshop and the MCP game guide.

**Try it first.** In the [Workshop](http://127.0.0.1:3000/workshop), expand **Soldier training · TypeScript**, choose **Load Reckless** and play Cautious on Standard Cross. Change `"pressure": 6` to `"pressure": -5` and play again with the same settings. Inspect the first different choice. Did the Soldier leave a gap, or decline a useful fight?

## Comparing solo Matches

**Rematch** and **Edit Strategy** open the saved Strategy with its recorded settings. To compare two edits, play both against the same trained opponent or the same personal revision on the same arena, side and initial initiative. The fixed JSON / Clear series and its four-Match rematches use a separate opponent lineup.

Within your last 12 solo Matches, **Compare revisions** looks back for a completed Match with a different Strategy Revision on the same arena against the same opponent code. It skips incompatible runs and prefers matching orders and visibility. **Compare revisions across settings** identifies a change in orders or visibility. That difference can also explain a changed Action.

The Workshop checks the recorded opponent, side, initiative and seed again when you open the comparison. If no pair qualifies, you can still inspect your own decisions. A missing opponent version never counts as a match.

## Use just the fallback

Choose **Append trainedStep** once. The Workshop adds an editable function below the current draft. It only acts when your code calls it. For example, replace your TypeScript `soldierBrain` method with this one. Adjust the example to match the meanings you give your signals.

```ts
soldierBrain(input) {
  // This Strategy uses 3 for caution and 1 for the last Round before contraction.
  const signal = input.objective?.signal
  return trainedStep(input, {
    pressure: signal === 3 ? -5 : 6,
    closing: signal === 1,
  })
}
```

Return your own Action before the call to override any decision. A Commander can omit the objective or send a target and signal under either order format. The helper steers toward integer `targetX` and `targetY` if provided. It only knows the contraction schedule when the Strategy supplies the hint. The two examples send signal 1 in Round 4. The target is fixed for that Activation and may go stale.

**For agent authors.** Read [the source](../packages/persistence/src/soldier-training.ts) or print a standalone Strategy from the repository root with the pinned Node version and installed dependencies.

```sh
node --import tsx --input-type=module -e 'import {trainedStrategy} from "./packages/persistence/src/soldier-training.ts"; console.log(trainedStrategy("reckless"))'
```

Use `"cautious"` for the defensive example. The module also exports `soldierTrainingSource` for assembling a custom draft. Submit the resulting self-contained text. The isolated guest has no module dependency. Saved revisions keep their own helper code. Python, Rust and Zig can play against both opponents. The editable helper is TypeScript only.

## How Soldiers choose

Your Soldiers start at the bottom facing UP in either position. RIGHT increases x and UP decreases y. Both callbacks receive `input.startingSide` as `"bottom"` in player coordinates. Use `mySoldiers` and `enemySoldiers` to identify teams and preserve each Soldier’s ID. Initiative is independent.

The Commander uses the full board to choose Soldiers. Cautious favors exposed troops far from contact and sends them toward the middle. Reckless selects nearby pursuers and targets an enemy’s last known square. Both prioritize the rim in Round 4. Each Soldier uses its refreshed 5×5 view, self, objective, Activation state and SoldierMemory.

1. Exclude WALL, STONE, a legal but uncredited return, head-on and same-facing collisions, and visibly blocked Pushes. Side contact can be useful even with an ally. The Soldier looks at the landing, too.
2. Score the remaining moves. Stepping behind an enemy or pushing one off the edge is valuable. A threatened rear costs points. A successful Advance leaves the mover’s old square empty. The threat is what an enemy might do next.
3. Seek an Advance before holding. At Round end all uncredited selected survivors become FALLEN together. If no acceptable move remains, TURN without exposing the rear. Turning to the current facing holds position for one Cycle. It cannot guarantee survival.

| Weight             | Raising it favors                                                |
| ------------------ | ---------------------------------------------------------------- |
| `pressure`         | Ending next to visible enemies                                   |
| `push`             | Pushing an enemy sideways                                        |
| `edge`             | Leaving the outer ring and avoiding a return                     |
| `guard`            | Avoiding a move when an enemy could threaten the vacated square  |
| `forward`          | Continuing in the current facing                                 |
| `wait`             | Holding after an Advance instead of taking a low-scoring move    |
| `blind`            | Trying a Push with an UNKNOWN landing                            |
| `ally`, `allyFall` | Accepting friendly displacement and, separately, a friendly fall |

The built-ins strongly penalize a friendly fall. Full cover can hide a landing but never a WALL. A Soldier remembers directions probed from the same square in this Activation. This infers a block from unchanged position. A displacement and return can fool it, and an opening may appear after the first attempt. Each Soldier starts each Match with `null` [SoldierMemory](../CowardsGameSpec_LocalPlay_v2.0.md#using-memory). It persists across Activations. The helper deliberately resets its probe list on Cycle 0. The helper returns `{ x, y, tried }` as SoldierMemory. If you already store state, keep the helper’s memory under a separate key and pass just that value back on the next call. Stay within 2 KiB.

These are editable policies. A submitted Strategy can still walk off the board, accept a sacrifice or fail to Advance. The engine applies the same rules to every Action.

## What changed in play

On [Smoke at #938](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=938), use **Rewind exchange**. Blue 5 is on the right edge, facing down. Orange 7 has a legal sideways Push. Blue falls, Orange Advances onto the rim, then holds facing right at #968. The rim is still dangerous. A later Backstab turns Orange 7 to STONE and the next contraction removes it. The old [Reckless recording](http://127.0.0.1:3000/matches/vanguard/replay?sequence=294) shows five voluntary walk-offs.

At [#498](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=498), Blue 6 pushes **its own teammate** Blue 3. Two events later Blue 3 catches Orange 6 from behind. That is why a friendly Push carries a cost instead of a blanket prohibition. Blue is the existing Vanguard Pressure Strategy. The recording establishes the effect, without telling us what the author intended.

### Local comparison

Each pairing plays Smoke and Standard Cross, both sides and both initiative orders on each board. The four original and trained policies play a round robin under Structured orders and Stone cover. An extra two pairings keep Vanguard Pressure fixed under JSON and Clear to match the public recording. Each setting is shared by both sides. All runs use the local practice compiler, isolated runtime and current engine. No ranking is implied.

In the table, each score gives wins, draws and losses for the first Strategy. Walk-offs, Pushes and blocks count both sides. “Old” identifies the original opponents. Vanguard is unchanged.

| First        | Second       | Smoke | Standard Cross | Walk-offs | Pushes | Blocks |
| ------------ | ------------ | ----- | -------------- | --------: | -----: | -----: |
| Cautious     | Reckless     | 1–0–3 | 3–0–1          |         0 |     53 |      0 |
| Old Cautious | Old Reckless | 0–0–4 | 0–0–4          |         0 |      0 |    338 |
| Reckless     | Old Reckless | 4–0–0 | 4–0–0          |        20 |     42 |    253 |
| Cautious     | Old Cautious | 4–0–0 | 4–0–0          |         0 |      0 |      0 |
| Reckless     | Old Cautious | 4–0–0 | 4–0–0          |         0 |      0 |      0 |
| Cautious     | Old Reckless | 4–0–0 | 4–0–0          |        11 |     39 |    622 |
| Vanguard     | Old Reckless | 4–0–0 | 4–0–0          |        16 |     17 |    636 |
| Vanguard     | Reckless     | 0–0–4 | 0–0–4          |         0 |     58 |     19 |

All 47 walk-offs in the 64 Matches belonged to old Reckless. The trained opponents won all 32 starts against the old pair. Against each other they split 4–4, with Reckless ahead on Smoke and Cautious ahead on Standard Cross. Four starts per board cover side and initiative. They give little evidence about other opponents or arenas.

Cautious held its facing and position on 747 of 1,301 Actions (57%) against Reckless. Reckless did so on 100 of 1,020 (10%). Cautious can look passive once it reaches the interior. To try a more mobile defense, lower its `wait` weight and compare the two replays. Even with no walk-offs, eight Soldiers turned to STONE for failing to Advance in these eight Matches. Eight more fall events came from contraction.

The old pair produced 338 blocked attempts and no successful Push in eight Matches. The trained pair produced 53 successful Pushes, including two over an edge, and zero blocked attempts. Both pairings had zero voluntary falls. The old Cautious immediately chose STONE, so comparing just those two pairings would miss the original ledge problem.

Against Vanguard, the old Reckless walked off 16 times across eight Matches. Trained Reckless never walked off. The pairing went from 17 to 58 successful Pushes and from 636 to 19 blocked attempts, counting both sides. Vanguard won all eight original starts and lost all eight trained starts. This opponent may be challenging for beginners. The experiment changes selection, movement and risk preferences together. It cannot attribute the result to one weight or establish human enjoyment.

### Reproduce locally

Use the pinned Node version, installed workspace dependencies and the existing Docker practice images. From the repository root in a fresh checkout run the following.

```sh
BALANCE_DOCKER=1 pnpm exec vitest run scripts/balance/training.test.ts
node --import tsx scripts/balance/training.mjs
node --import tsx scripts/balance/training.mjs report
```

The run reserves each start once. A restart continues unreserved starts. For two workers, use `run 2 0` and `run 2 1` as the respective arguments instead of the single run above. Keep the source hashes and raw files private in the ignored `.strategy-lab/training` directory. The report checks complete starts, revision identities, public reconstruction and geometry. A player violation, a system failure or a missing result prevents a complete tally. The public sample is a separate solo run from the Workshop and adds no score.
