# Does one Match lead to another Strategy?

Run one build with 10–15 people who have never played. Aim for a mix of first-time, occasional and regular programmers. Use about 20 minutes per person. Stop a session whenever they want to stop. Keep the same introduction, time limits and starting page. Record a new cohort after a change.

## Optional coaching check

Allow ten minutes with a willing newcomer and a disposable account. Let them stop whenever they want. Start at **Coach your team**. Say “You’re coaching Blue. Watch what happens and decide what you’d like your team to do differently. You can use the suggestions or bring a proposal.”

Observe without explaining the controls. After their first decision ask “Which moment mattered? What did you expect to gain, what could you lose and what did the replay show?” Record their words, whether they chose a revision and any help they needed. Leave a minute free without suggesting another Match. Record a spontaneous replay or new Match separately from a prompted retry. Ask whether they enjoyed the decision and why. Avoid collecting code, handles or private drafts. Keep participant observations separate from automated journeys.

## Prepare and reset

Use a separate checkout with the pinned Node, pnpm, Go and Docker versions in the [local guide](local-alpha.md). Run `pnpm install --frozen-lockfile`. If the v4.0.0 practice images aren’t installed, run `bash scripts/build-practice-images.sh` when no other launcher is using them.

Run `pnpm playtest` and open [the starting page](http://127.0.0.1:3187/) in a new profile. It builds the account-required app and uses ports 3187, 8088 and 3108 plus a disposable loopback PostgreSQL container. Ctrl+C removes that test database, including all test accounts. Leave the launcher running between participants. Avoid concurrent test suites and keep the browser profile separate from other localhost accounts, because cookies can span ports.
For v4.0.0, record which path the player takes. Scout on Standard Cross uses Structured orders and Stone cover. Vanguard on Smoke keeps the recorded JSON / Clear setup. Both can lead to an owned Match. Changing Scout’s signal or Vanguard’s centerBias counts as an edit if it changes the Strategy’s behavior. Keep the [voluntary cover check](cover-check.md) and order comparison separate from onboarding.

Keep one participant at a time on this computer. Verify the sample loads, the queue is idle and validation works with a throwaway account, then close that profile. Never use an existing player's account. Don't reset the friends database.

1. For each person open a fresh temporary browser profile, with no tabs from earlier sessions, saved passwords, autofill, extensions or developer tools. Use the root URL. Note desktop or phone-sized view and the build. Use an arbitrary code like P04.
2. Ask for consent to take anonymous notes. Ask them to use a throwaway username and password unrelated to their real accounts. Look away during entry. Do not record the screen, names, handles, credentials, source, room links, Match IDs or private observations. Keep a copy of the [blank sheet](playtest.csv) outside Git.
3. At the end sign out and close all windows of the temporary profile. Discard it. Wait for queued jobs to finish. Verify the next profile is signed out and has no draft. No shared competitions. Delete only the disposable test data after the follow-up window. Skip follow-up if private return visits on this computer aren't feasible.

## Read aloud

**Minutes 0–10** — “Try this game. See what happens in a Match. If you can, change how your team plays and see what difference it makes. You can stop whenever you want. I’m testing the game, so I’ll stay quiet.”

Start the timer when the landing page first appears. No hints, pointing, prompting for another revision or naming controls. If asked for help say “What would you try if I weren’t here?” Log any intervention and the time it happened. Stop the uncoached interval at intervention, exit or 600 seconds, whichever comes first. Keep queue time on the clock. Note any service outage separately.

**Minutes 10–15** — “Show me one thing that happened and explain why. Where did you feel unsure or stuck? What did you expect there? What would you try next?” Record a brief paraphrase and the first obstacle, without quoting code. Score the explanation against the board and public event. A correct rule and consequence count. Repeating the winner alone doesn't.

**Minutes 15–20** — “That’s everything I needed. You can finish now or keep playing for another five minutes.” Step back. No goals or reminders. Note voluntary actions separately. At most one optional return observation within 168 hours, only with consent. The participant can bring back their anonymous code. Do not contact participants or store contact details.

## Return the anonymized rows

Use elapsed seconds from landing for the first ten minutes. Use Y, N or NA for flags. Use NR for a milestone not reached while observed and NA for missing measurements. Enter zero only for observed zero. Include stops, failures and partial sessions.

- Record when the first playable replay board appears, whether sample or owned. Also record the first sample board, first accepted owner launch and first playable owner replay separately. Lesson frames do not count.
- A meaningful edit changes behavior, including a deliberate parameter change. Exclude comments, whitespace, names and unchanged templates. Record the first edit and whether its resulting Match was viewed. Count a second revision only for a distinct submitted change to play, including when the starter was the first submission. Record a later voluntary revision separately.
- Count distinct completed owner Matches deliberately started by the player across both play intervals. Exclude the sample, automatic batch extras, duplicate clicks and system errors. Record voluntary starts separately from completions to see whether waiting limited play. Count a return only for another play session on a later day within seven days.

Report each timed milestone as reached / observed with the median among those who reached it. Include the NR count, NA count and early stops alongside the median. Report each rate as successes / observed, with missing counts. Report return only among consenting participants with a full window or an observed return. Targets are median first replay under 120 seconds, meaningful edit under 600, explanation 80%, second submission 70%, five voluntary Matches 50%, return 30%. Report voluntary replay and revision behavior even if the timing targets pass.

Triage lost work, privacy errors and blocked launches first. Then rank repeated confusion by distinct people affected and how often it stopped a second revision. Keep one short reproduction and expected result per issue. Add a regression and repeat the affected journey before retesting with 3–5 fresh players. Compare the same signals by build and keep uncertainty visible with small samples.

## Optional spectator check

Keep this separate from onboarding. With consent and a fresh browser profile, allow about three minutes on the [original Vanguard Pressure recording](http://127.0.0.1:3187/matches/vanguard/replay). The Home page now features the trained opponent with different event numbers. Leave the result closed. Avoid explaining the sprites or rules first.

1. At the opening ask “Who’s playing? Which side will you follow? Show me one Soldier on that side and tell me where it faces.”
2. Open event #475. Ask “Blue 3 is heading right. What do you expect to happen to Orange 4?” Note the prediction before advancing.
3. Step to #478. Ask “Who gained or lost a Soldier? Why did a move that helped Blue also cost Blue a Soldier?” Let the viewer rewind. Check whether they notice both exposed backs and the simultaneous change from 6–6 to 5–5 ACTIVE.
4. Say “That’s all. You can stop or watch another Match.” Offer [the same opening against trained Reckless](http://127.0.0.1:3187/matches/vanguard-trained/replay). Note what they choose without prompting a preference.

Record only an anonymous code, preset, viewport, answers, any help and voluntary choice. If a second Match is unavailable mark the choice unobserved. Keep these human observations separate from browser checks.
