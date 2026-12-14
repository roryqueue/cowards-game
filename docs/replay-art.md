# Drawing a replay

The [replay client](../apps/web/app/matches/%5BmatchId%5D/replay/replay-client.tsx) owns one position, Soldier selection and playback clock. Both renderers consume the same board model at that Chronicle sequence. A sprite never writes back to the board.

## Artist’s map

In [the replay folder](../apps/web/app/matches/%5BmatchId%5D/replay/) start with these files.

- `presentation.ts` assigns Smoke to the foundry and Standard Cross to the garden. `scenery.tsx` draws the distant landscape. `arcade.ts` paints the 24-pixel floor tiles, playable rim, void and terrain blocks from the recorded board bounds. Background art has no collision or visibility meaning.
- `pixel-art.ts` contains two 16×16 masks. Edit the masks to change both the score portraits and Pixi sprites. In a duel the earlier public handle in string order wears the round helmet and the other wears fox ears. This keeps the costumes stable across the two seats of a pairing. A different opponent can change the costume. In solo practice the built-in opponent wears fox ears. The bottom side always has a Blue stripe, the top side two Orange studs. Large cells show every Soldier number. Compact cells reserve numbers for the selection and the current Action. A grey statue has no facing arrow. Classic uses numbered pieces and diamonds, with arrows taking priority on compact boards.
- `presentation-controls.tsx` stores the viewer’s preset and motion choice on this browser. Missing arena art falls back to Classic. No server settings or external assets are needed.
- `replay-board-model.ts` derives transitions from consecutive public positions. `presentation.ts` supplies durations. `replay-board.tsx` projects both looks into the same Pixi canvas, stops the automatic ticker and draws only on demand. The texture cache belongs to the mounted board.

| Chronicle change             | Arcade frame sequence                                                                | Maximum |
| ---------------------------- | ------------------------------------------------------------------------------------ | ------: |
| MOVE_ADVANCED                | Hop from the prior square, leave a short trail, settle facing the recorded direction |  225 ms |
| TURN_RESOLVED                | Update the arrow and mark the acting square                                          |  160 ms |
| MOVE_BLOCKED or PUSH_BLOCKED | Shake in place and mark with a red cross                                             |  205 ms |
| PUSH_RESOLVED                | Mover leans and recoils, target tips and slides, chevrons mark the vacated square    |  310 ms |
| BACKSTAB_RESOLVED            | Startled eyes, then all newly petrified Soldiers become statues together             |  460 ms |
| SOLDIER_STONED               | Squash into a statue on an actual status change                                      |  380 ms |
| FALLEN transition            | Tumble past the old edge, leaving a cross on the former square                       |  400 ms |
| CONTRACTION_RESOLVED         | Crack the lost ring and show every fall together                                     |  530 ms |

A Push and the mover’s subsequent Advance have separate frames. Confirmations never repeat a status change. Fast playback caps the effect at 85% of one event interval and shows stills at 8× and above. Manual steps interrupt immediately. Seeking across changed positions, going backward or changing art draws a still. System motion follows the browser’s reduced-motion preference.

## Story timing

`match-story.ts` selects public changes. `exchanges.ts` links consecutive visible effects within the recorded Cycle or the same Soldier’s no-Advance cleanup at Activation close. It compares ACTIVE counts immediately around a contraction. A reversal requires a change in the sign of the lead. The cut favors different kinds of events and reserves a final reveal. It holds a lead-in for 1.1 seconds where available, a question for 2.4, intermediate effects for 1.55 each and the consequence for 3.15. The last position and result get another 4.5 seconds. These timings are independent of the full timeline speed.
