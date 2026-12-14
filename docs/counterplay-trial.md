# Which Strategy would you revise again?

A voluntary 18-minute comparison for 4–6 independent players already familiar with one edit and replay. Keep these observations separate from the [first-time onboarding study](playtest.md). No players have participated yet. The purpose is to compare **JSON / Clear** with **Structured orders / Clear**. Both starters come from the v1.43 trial pack. The v2.0 Workshop opens with a different Scout and Stone cover. The JSON starter has a backup from the Commander. The revised Structured starter chooses a fallback from local sight. The trial compares these two ways of programming a contingency. It cannot separate the channel from the starter or establish a preference about cover.

## Prepare

Use the [disposable account setup](playtest.md#prepare-and-reset) in a separate checkout and browser profile. Wait if its ports are occupied. Leave the existing friends server alone. Use a fresh throwaway account per person. Ask permission for anonymous notes and remind players they may stop at any time. Skip anyone who declines. Do not record credentials, names, source, account or Match IDs, screenshots or private observations.

Use the local trial pack or generate it from the [retest](../scripts/balance/counterplay/README.md#structured-scout-retest). With recordings present, run the commands below. If you only need trial clips in a clean checkout, first run each replay command with `run.mjs --only` in place of `replay.mjs` and omit the `@…` suffixes.

```sh
s=scripts/balance/counterplay
node --import tsx "$s/replay.mjs" A-scout-local-smoke-2@532 A-scout-local-smoke-3@527
COUNTERPLAY_FALLBACK=1 node --import tsx "$s/replay.mjs" D-scout-local-smoke-2@532 D-scout-local-smoke-3@527
COUNTERPLAY_FALLBACK=1 node --import tsx "$s/starters.mjs"
cp .strategy-lab/counterplay/A-scout-local-smoke-{2,3}.html .strategy-lab/counterplay/fallback/
```

Open the files in `.strategy-lab/counterplay/fallback/` or the extracted pack. Use the **same column** for both versions per person. Each replay starts just before the same Action within that pair. **Study moment** returns to it. Keep the study report out of sight.

| Version               | Smoke 2 · #532             | Smoke 3 · #527             | Starter           |
| --------------------- | -------------------------- | -------------------------- | ----------------- |
| A · JSON              | A-scout-local-smoke-2.html | A-scout-local-smoke-3.html | json-v1.txt       |
| D · Structured orders | D-scout-local-smoke-2.html | D-scout-local-smoke-3.html | structured-v1.txt |

Assign players 1 and 2 Smoke 2, players 3 and 4 Smoke 3. If available, assign player 5 Smoke 2 and player 6 Smoke 3. Odd numbers see A then D, even numbers D then A. Record order and any carryover. Give both versions equal time and assistance.

In the [test Workshop](http://127.0.0.1:3187/workshop) select TypeScript, the indicated format, then Clear. Paste the corresponding starter **after** changing format. Use Smoke and Reckless both times. The study clip follows Orange against Local. The editable practice example follows Blue against a built-in opponent. The same position need not recur. Keep that distinction explicit.

## Read aloud

**Minutes 0–2.** “In each version the Strategy chooses Soldiers at Round start. Each Soldier acts on its own view as the board changes. You’ll see the same starting problem twice. We’re testing the two starters. You can skip any question or stop whenever you like.”

**Minutes 2–8 and 8–14.** Start each block from an untouched starter.

1. “The marked Soldier’s route is crowded. What would you do next? What could go wrong?” Record a prediction before **Reveal Action**. Reveal the Action and advance one step. “What did you expect it to know?”
2. “Now try your own team. Please run this starter, find a risky move and show what the Soldier could see.” Choose **Save & run**, watch the replay, return to **Inspect my decisions**, then select the Blue choice. Ask for a prediction before checking **View Action**. Compare the actual and perceived boards.
3. “Change one behavior and run again. What changed? What would the opponent do about that?” Use **Edit Strategy**, **Save & run** and **Compare revisions**. Offer the same hint only if requested. “You can adjust pushBonus or edgePenalty at the top, or change another rule.” Note the help and queue time separately. Keep interrupted sessions.

**Minutes 14–16.** “What felt clever? What felt arbitrary? Point to a moment. Was there a counter you wanted to program? Which version would you choose for one more Match, if either? Why?”

**Minutes 16–18.** “That’s the end. You can stop or keep playing.” Observe any voluntary edits or replay visits without suggesting a task. Sign out, discard the temporary profile and reset per the setup guide.

## Anonymous feedback form

Copy one block per person outside Git. Leave unavailable fields blank. Keep contrary views and partial sessions.

```text
Anonymous code ___   Smoke 2 / 3   Order ___   Completed both? ___   If stopped, when? ___
A | prediction ___ | specific board moment ___ | edit and result ___ | plausible counter ___
D | prediction ___ | specific board moment ___ | edit and result ___ | plausible counter ___
Clever ___   Arbitrary ___   Hard to express or understand ___
Another Match? A / D / either / neither / unsure    Reason ___
Voluntary edit, replay or stop ___   Help, delays or outages ___
```

After 4–6 sessions, report choices with denominators by order and clip, voluntary edits separately from prompted edits, explanations tied to specific positions, and dissent. If players disagree about the value of a backup order, preserve both explanations. A small preference split alone cannot settle the default.
