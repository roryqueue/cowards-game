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

Maps use the official 12×12 line formation. Supply unique integer cells inside 0–11 clear of starting Soldiers. Omit stones for Smoke. Player A is the first argument, starting bottom first, bottom second, top first or top second in ordinal order. The result contains the slot with seed and initiative, canonical opening, events and outcome. Both programs see their own relative coordinates. Reuse deterministic pure callbacks with no hidden state. The SDK executes your own modules directly inside your workspace. It does not enforce per-call sandbox or compiler limits. Check real submissions with official practice. Keep scripts, notes and data as top-level UTF-8 files for persistence. Subdirectories and binary files are scratch space.
