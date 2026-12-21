# Drawing a replay

The [replay client](../apps/web/app/matches/%5BmatchId%5D/replay/replay-client.tsx) owns one position, Soldier selection and playback clock. Both renderers consume the same board model at that Chronicle sequence. A sprite never writes back to the board.

[Custom team sprites](mcp.md#give-your-team-a-sprite) use the same renderer and score portraits as the built-in costumes. The local queue stores a snapshot for practice, and competition seats store theirs when entrants join. Replay resolves the selected art from the frozen seat and revision, including replacement attempts. The renderer mirrors the right profile for LEFT and converts the last facing to granite from the feet up, adding a plinth. Missing art and older Matches retain the original automatic selection. None of these choices enters the Chronicle or affects a Strategy.

## Artist’s map

In [the replay folder](../apps/web/app/matches/%5BmatchId%5D/replay/) start with these files.

- `presentation.ts` assigns Smoke to the foundry and Standard Cross to the garden. `scenery.tsx` draws the distant landscape. `arcade.ts` paints the 24-pixel floor tiles, playable rim, void and terrain blocks from the recorded board bounds. Background art has no collision or visibility meaning.
- `pixel-art.ts` holds 16×16 front, back, profile and statue masks for each costume. Score portraits use the front. On the board, two eyes mean DOWN, a visible back means UP and the brim or muzzle points RIGHT or LEFT. LEFT mirrors the RIGHT profile. With Automatic in a duel the earlier public handle in string order wears the round helmet and the other wears fox ears. This keeps the costumes stable across the two seats of a pairing. A different opponent can change the costume. In solo practice the built-in opponent wears fox ears. The bottom side always has a Blue stripe, the top side two Orange studs. Large cells show every Soldier number. Compact cells show numbers for the selection, the current Action and Soldiers still needing an Advance. Each grey statue keeps the Soldier’s last facing. The plinth and cracks distinguish STONE from ACTIVE. Classic uses numbered pieces and diamonds, with arrows taking priority on compact boards.
- `presentation-controls.tsx` stores the viewer’s preset and motion choice on this browser. Missing arena art falls back to Classic. No server settings or external assets are needed.
- `replay-board-model.ts` derives transitions from consecutive public positions. `presentation.ts` supplies durations. `replay-board.tsx` projects both looks into the same Pixi canvas, stops the automatic ticker and draws only on demand. The texture cache belongs to the mounted board.

| Chronicle change             | Arcade frame sequence                                                                   | Maximum |
| ---------------------------- | --------------------------------------------------------------------------------------- | ------: |
| MOVE_ADVANCED                | Hop from the prior square, leave a short trail, settle facing the recorded direction    |  225 ms |
| TURN_RESOLVED                | Change the pose and mark the acting square                                              |  160 ms |
| MOVE_BLOCKED or PUSH_BLOCKED | Shake in place and mark with a red cross                                                |  205 ms |
| PUSH_RESOLVED                | Mover leans and recoils, target tips and slides, chevrons mark the vacated square       |  310 ms |
| BACKSTAB_RESOLVED            | Strike from behind, recoil, then petrify all new victims together                       |  760 ms |
| SOLDIER_STONED               | Freeze from the feet up, scatter chips and settle onto a plinth                         |  620 ms |
| NO_ADVANCE                   | One COWARD! call, startled eyes, two curling gusts and dust. All squares clear together | 1040 ms |
| FALLEN transition            | Tumble past the old edge, leaving a cross on the former square                          |  400 ms |
| CONTRACTION_RESOLVED         | Crack the lost ring and show every fall together                                        |  530 ms |

`petrification.ts` uses the last ACTIVE facing during the transition. Each frozen row replaces the corresponding costume row. Once all 16 rows are stone, both palettes show the same statue per costume and direction. Stills and later events use the facing retained in the Chronicle. The foot marks retain the side. Each Backstab uses its own victim’s back, regardless of the attacker’s facing. Classic keeps its original timing.

In the historical recording, open the trained recording at [#499](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=499) or [#1198](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=1198) in Arcade and step forward once with Motion on. Orange 6 takes a Backstab at #500 and stays facing right. Blue 8 becomes STONE without an Advance at #1199 and keeps facing up. In the original recording, step from [#477](http://127.0.0.1:3000/matches/vanguard/replay?sequence=477) to see Blue 5 and Orange 4 freeze together facing opposite directions.

A Push and the mover’s subsequent step have separate frames. Confirmations never repeat a status change. Fast playback caps the effect at 85% of the current interval and shows stills for intervals below 100 ms. Manual steps interrupt immediately. Seeking across changed positions, going backward or changing art draws a still. System motion follows the browser’s reduced-motion preference.

## The Last Chance

The upper-left counter belongs to the Soldier on that square. It starts at 12 on Activation start. Gold counts remaining chances. Red 1 marks the last one, and 0 marks a spent slot before cleanup. A mint check replaces the countdown as soon as the Soldier Advances. It means this requirement is met. A Backstab or contraction can still take that Soldier. Markers clear on elimination, slot closure or Match end.

`last-chance.ts` follows the [recorded Activation](../CowardsGameSpec_CycleInterleaved_v1.4.md#cycle-boundaries) forward. It reads public IDs, Cycle indices, resolutions and visible status. Each turn (including a wait) or block spends one opportunity. The Cycle end uses the same index, so it cannot charge twice. A Push moves the target without giving it credit. The mover gets the check only when MOVE_ADVANCED carries advanceCredit true. A return spends a chance and preserves credit already earned. Missing starts and gaps leave clocks unknown. The viewer never tests for possible exits.

`chance-art.ts` supplies the same small pixel frames to Arcade and the portable canvas. A bead forms at five chances and grows at three. At one the group shivers in staggered bursts. A first Advance on the last Cycle sends the bead flying. A confirmed NO_ADVANCE batch plays one shared sweep. Reduced motion cuts directly to empty squares with the cause caption. Only the recorded loss gets that effect. A Backstab retains its slash in Arcade, voluntary STONE retains its ordinary freeze, and a fall leaves the square. With motion off, read the counter, check and cause caption. Classic retains its shapes and shares the group animation. The [sweep art](../apps/web/app/matches/%5BmatchId%5D/replay/sweep.ts) supplies the shout, startled eyes, gust and dust for both skins and the portable viewer.

In the historical viewer, try [the trained recording just before #1174](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=1173). Blue 8 and Orange 4 reach one chance each at #1194. Step to #1197 to see Blue 8 spend the last one, then to #1199 to see the result.

## Cinematic reactions

Choose **Play Cinematic** with Motion on. Try these moments in the public Smoke recordings.

- **UH-OH.** Start at [trained #937](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=937). Orange 7 shoves Blue 5 over the edge. Blue 5 hangs in the air, scrambles, tumbles and disappears. Walking off the board and falling during contraction keep their ordinary effects.
- **PSST.** Start at [trained #499](http://127.0.0.1:3000/matches/vanguard-trained/replay?sequence=499). Watch the glint behind Orange 6, then the slash and the statue. At [original #477](http://127.0.0.1:3000/matches/vanguard/replay?sequence=477), two Soldiers catch each other. Both freeze together under one callout.
- **COWARD’S WAY OUT** appears when a Soldier chooses TURN_TO_STONE. A white flag rises, turns to granite and drops away. The Soldier remains on its square as STONE. The public Smoke examples contain no voluntary STONE.

The [reaction selector](../apps/web/app/matches/%5BmatchId%5D/replay/reactions.ts) requires both the public cause and the corresponding status change. Confirmation events cannot repeat a reaction. The web and portable players share [twelve pixel frames per reaction](../apps/web/app/matches/%5BmatchId%5D/replay/reaction-art.ts). Each fits inside the existing loss hold, up to 820 ms. Arcade and the portable viewer retain the recorded costume and facing. Classic uses its tokens. Motion off or reduced motion with System goes straight to the settled board.

## Cinematic timing

[cinematic.ts](../apps/web/app/matches/%5BmatchId%5D/replay/cinematic.ts) compares consecutive public boards in their original coordinates. It compares all four bounds, terrain squares and each visible Soldier’s ID, side, square, status and facing. The board comparison ignores array order, clock, past moves, captions, selection and private detail. The opening and the terminal sequence always have a hold. A change on the terminal sequence shares that hold. A later confirmation of a change has no second effect.

At the web default of 2×, a turn gets 140 ms and a quiet move 190 ms. A Push gets at least 550 ms, a loss 950 ms and a changed rim 1.2 seconds. The preceding setup gets at least 380 ms before a loss or contraction, as does the position after a Push. Opening and finish each get 1.4 seconds. Speed scales the holds. These are scheduled times. The renderer and browser can add time. Hidden tabs suspend playback. A camera change redraws the current sequence.

Cinematic can also pause at the start of a Cycle layer for everyone still needing an Advance. At the default speed the three-chance warning lasts 330 ms and the last chance 690 ms. Skip the first if the previous stop already showed those Soldiers with five chances or fewer. A last-chance Advance gets at least 600 ms. The entire no-Advance group shares a single 1.25 second hold, even if both sides lose Soldiers. The first confirmed event reveals the final positions for the whole group. The remaining entries identify individual losses without adding pauses. A longer setup hold still wins. No future outcome is needed to trigger a warning.

The web cursor stays on the original timeline. After an exact seek between stops, automatic play continues to the next change. Snapshot-only evidence without aligned positions keeps its existing controls. Highlights and Skip idle events retain their own event selections.

The [offline exporter](../scripts/balance/arenas/frames.mjs) saves the same holds by sequence. It keeps packed resolutions intact and adds the intervening public event labels and any missing board changes. This lets an offline Backstab appear at the original check even when its confirmation follows later. **Resolutions** preserves the compact controls. **Full playback** and manual steps in Cinematic use every event. The offline default of 1× matches the web default Cinematic timing. Offline Cinematic animates the warning, escape, no-Advance, edge Push, Backstab and voluntary STONE beats. Other events use stills. The camera stays fixed as the rim contracts, so each square keeps its original size and position. Open a saved link such as `#latch-haven-0-pockets@2040@top` in the corresponding viewer.

## Story timing

`match-story.ts` selects public changes. `exchanges.ts` links consecutive visible effects within the recorded Cycle or the same Soldier’s no-Advance cleanup at Round end. It compares ACTIVE counts immediately around a contraction. A reversal requires a change in the sign of the lead. The cut favors different kinds of events and reserves a final reveal. It holds a lead-in for 1.1 seconds where available, a question for 2.4, intermediate effects for 1.55 each and the consequence for 3.15. The last position and result get another 4.5 seconds. These timings are independent of the full timeline speed.

## Offline arena viewer

The [study generator](../scripts/balance/arenas/view.mjs) embeds the costume poses and shared reaction frames. Marker changes and captions sit beside the packed resolutions, keyed by public sequence. The packed square’s remainder modulo five selects UP, RIGHT, DOWN, LEFT or STONE, in that order. ACTIVE Soldiers also have a facing arrow. For STONE, the viewer reads the Soldier’s entry in `stonePoses`. Indices 4–7 select the same four directions in granite, without an arrow. The arena and exhibition viewers share this convention so the packed frames used in comparisons stay unchanged. Number colour retains the team. The staged lesson uses its own arrows.

Existing HTML keeps its embedded art. With the verified Turning Pockets recordings and pinned snapshot already present, rebuild into a temporary directory from the repository root. These commands read the saved Matches without playing new ones.

```sh
export ARENA_STUDY=turns ARENA_VIEW_DIR="$(mktemp -d)"
node --import tsx scripts/balance/arenas/view.mjs preview
node --import tsx scripts/balance/arenas/view.mjs
node --import tsx scripts/balance/arenas/browser.mjs
open "$ARENA_VIEW_DIR/watch.html"
```

Choose **Pockets · The reply to Haven**. Seek to #2039 and watch Blue 8 at (7,7). The next visible event, #2041, shows a grey statue with a blue number in Resolutions. In Cinematic, the Backstab appears at #2040. Step back to compare the same downward pose in Blue. These are study event numbers, separate from the public Smoke recordings.
