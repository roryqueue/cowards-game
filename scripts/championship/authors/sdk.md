# Training in /work

Run TypeScript with `node study.mts` or use Python and NumPy to analyze JSON. For example, put this in study.mts.

```ts
import { board, simulate } from "/game/sdk.mjs"
import a from "./draft.ts"
import b from "/game/control.ts"
const stones = [{ x: 4, y: 3 }]
console.log(board(stones))
for (const ordinal of [0, 1, 2, 3]) {
  const { slot, outcome } = simulate(a, b, { ordinal, stones })
  console.log(slot, outcome)
}
```

The default is the 12×12 line formation. For custom training use `board(stones, starts)` or `simulate(a, b, { ordinal, stones, starts })`. Supply 16 distinct `{x,y}` cells in Soldier ID order, bottom 1–8 in rows 6–11 facing UP, then top 1–8 in rows 0–5 facing DOWN. Groups can be separated or asymmetric. Read actual positions from the board. Each relative program still sees itself on the lower half facing UP. For example, try `const starts = Array.from({length:16}, (_,i)=>({x:2+i%8,y:i<8?10-i%2:1}))`. Supply unique integer cells inside 0–11 clear of starting Soldiers. Omit stones for Smoke. Player A is the first argument, starting bottom first, bottom second, top first or top second in ordinal order. The result contains the slot with seed and initiative, canonical opening, events and outcome. Both programs see their own relative coordinates. Reuse deterministic pure callbacks with no hidden state. The SDK executes your own modules directly inside your workspace. It does not enforce per-call sandbox or compiler limits. Check real submissions with official practice. Keep scripts, notes and data as top-level UTF-8 files for persistence. Subdirectories and binary files are scratch space.

Two public examples are in `/game/practice.json`. For either example use `simulate(a,b,{ordinal, starts:example.atlasStarts, stones:example.terrainStones})`. Official timed practice still uses Smoke.
