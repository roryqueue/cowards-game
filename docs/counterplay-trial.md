# Which Strategy would you revise again?

A voluntary 18-minute comparison for 4–6 independent players already familiar with one edit and replay. Keep these observations separate from the [first-time onboarding study](playtest.md). No players have participated yet. The purpose is to compare **JSON / Clear** with **Structured orders / Clear**. Only the order channel varies. This trial cannot establish a preference about cover.

## Prepare

Use the [disposable account setup](playtest.md#prepare-and-reset) in a separate checkout and browser profile. Wait if its ports are occupied. Leave the existing friends server alone. Use a fresh throwaway account per person. Ask permission for anonymous notes and remind players they may stop at any time. Skip anyone who declines. Do not record credentials, names, source, account or Match IDs, screenshots or private observations.

Generate the materials from the [local study](../scripts/balance/counterplay/README.md). With recordings already present, the following commands create the two replays and readable TypeScript starters. In a fresh checkout, first run the study runner with arguments `0 1 42` if only these recordings are needed.

```sh
node --import tsx scripts/balance/counterplay/starters.mjs
node --import tsx scripts/balance/counterplay/replay.mjs A-scout-local-standard-cross-2@560 D-scout-local-standard-cross-2@560
```

Open the files in `.strategy-lab/counterplay/`. Each replay starts just before the same Action. **Study moment** returns to it. Hide the study report. Assign odd-numbered participants A then D, even-numbered D then A. Record order and any carryover. Give both versions equal time and assistance.

| Version | Public replay file                  | Order format      | Starter           |
| ------- | ----------------------------------- | ----------------- | ----------------- |
| A       | A-scout-local-standard-cross-2.html | JSON              | json-v1.txt       |
| D       | D-scout-local-standard-cross-2.html | Structured orders | structured-v1.txt |

In the [test Workshop](http://127.0.0.1:3187/workshop) select TypeScript, the indicated format, then Clear. Paste the corresponding starter **after** changing format. Use Standard Cross and Reckless both times. The study clip follows Orange against Local. The editable practice example follows Blue against a built-in opponent. The same position need not recur. Keep that distinction explicit.

## Read aloud

**Minutes 0–2.** “In each version the Strategy chooses Soldiers at Round start. Each Soldier acts on its own view as the board changes. You’ll see the same starting problem twice. We’re testing the rules. You can skip any question or stop whenever you like.”

**Minutes 2–8 and 8–14.** Start each block from an untouched starter.

1. “The marked Soldier’s route is crowded. What would you do next? What could go wrong?” Record a prediction before **Reveal Action**. Advance one step. “What did you expect it to know?”
2. “Now try your own team. Please run this starter, find a risky move and show what the Soldier could see.” Choose **Save & run**, watch the replay, return to **Inspect my decisions**, then select the Blue choice. Ask for a prediction before checking **View Action**. Compare the actual and perceived boards.
3. “Change one behavior and run again. What changed? What would the opponent do about that?” Use **Edit Strategy**, **Save & run** and **Compare revisions**. Offer the same hint only if requested. “You can adjust pushBonus or edgePenalty at the top, or change another rule.” Note the help and queue time separately. Keep interrupted sessions.

**Minutes 14–16.** “What felt clever? What felt arbitrary? Point to a moment. Was there a counter you wanted to program? Which version would you choose for one more Match, if either? Why?”

**Minutes 16–18.** “That’s the end. You can stop or keep playing.” Observe any voluntary edits or replay visits without suggesting a task. Sign out, discard the temporary profile and reset per the setup guide.

## Anonymous feedback form

Copy one block per person outside Git. Leave unavailable fields blank. Keep contrary views and partial sessions.

```text
Anonymous code ___   Order ___   Completed both? ___   If stopped, when? ___
A | prediction ___ | specific board moment ___ | edit and result ___ | plausible counter ___
D | prediction ___ | specific board moment ___ | edit and result ___ | plausible counter ___
Clever ___   Arbitrary ___   Hard to express or understand ___
Another Match? A / D / either / neither / unsure    Reason ___
Voluntary edit, replay or stop ___   Help, delays or outages ___
```

After 4–6 sessions, report choices with denominators by order, voluntary edits separately from prompted edits, explanations tied to specific positions, and dissent. If players disagree about the value of a backup order, preserve both explanations. A small preference split alone cannot settle the default.
