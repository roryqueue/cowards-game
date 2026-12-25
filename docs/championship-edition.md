# Coward’s Game Championship 2026 · Edition 1

Local, unranked and pending approval. The Model League is the primary benchmark. The Coward’s Cup has its own title. Measure improvement against prior evidence first, performance on unseen boards second and opening strength third. The results describe this field and season. Different boards and opponents complicate comparisons. Reviews alone cannot demonstrate learning. Model-family claims would require independent replication.

**December 19 update.** Follow the [open-weight plan](../.planning/championship/v3.6.md) for the field, session costs and approval stages. The v3.5 live sequence below lacks OpenRouter support and session spending limits. Keep live play on hold.

[Rehearsal measurements](championship-readiness.md) · [League director](championship.md) · [Author isolation](championship-authors.md) · [Atlas](arena-atlas.md) · [Spectator controls](championship-spectator.md)

## Private rehearsal

Use the pinned Node, pnpm, Go, Playwright Chromium, zip, unzip, the existing [practice images](model-league.md#start-a-season) and the v3.3 author image. Build the latter with `pnpm championship:image` if missing. Choose a fresh lowercase rehearsal and export name. Pass the private Atlas pool ID to exclude all its candidate terrain. The demo generates a separate disposable schedule, uses response doubles and starts no live provider.

```sh
pnpm championship:demo dress-35 field-33
pnpm --silent spectator dress-35 review > .strategy-lab/championship/dress-35/review.json
```

Four scripted authors use both transport formats, two at a time. Comet changes from Reckless to Haven. Ember, Tide and Luna start with Cautious, Pincer and Relay. All four qualify after two scored matchdays. The first semifinal deliberately fields Pincer on both sides to force reserves. The first finalist switches to Contest for the last four boards. This is a workflow test. Never use its tactics, outcomes or timing to pick entrants.

Check each statement and every proposed digest against the exact fielded files. In the private review file set `closed` true only after verifying permission for every source. The approved scripts may then be exported locally.

```sh
pnpm spectator dress-35 export inaugural-35 < .strategy-lab/championship/dress-35/review.json
node --import tsx scripts/championship/forecast.mjs dress-35 inaugural-35
python3 -m http.server 3535 --bind 127.0.0.1 --directory .strategy-lab/spectator/inaugural-35
```

Open [the demo](http://127.0.0.1:3535/) without signing in. Stop the foreground server with Control-C. Extract `championship.zip` and open `index.html` for offline use. In a second terminal check the archive and loopback resume with `node --import tsx scripts/championship/spectator/browser.mjs dress-35 inaugural-35 http://127.0.0.1:3535/`. Keep the entire director store, approvals, raw logs, unused openings and screenshots outside the served directory and Git.

## Format for approval

Freeze the year, edition number, unique model IDs, team IDs, cutoff and season length in the Atlas settings. Use four places for eight, eight for twelve or sixteen and explicitly choose four or eight for any other field before play. Propose four for 9–11 and eight for 13–15. Use 12 days unless ten is agreed before play. Never change the format mid-event.

- Start empty. A single 30-minute opening (allowed range 25–30) locks Smoke and the first unseen board together. No interim feedback. Later windows last 15 minutes, with fresh context, private files, the common SDK and a shared release snapshot. Allow pre-lock public statements. Use [A](championship-comparison.md) throughout. Scouting is limited to standings and public replays. No frozen panel, retrospective opponent study or inference during Matches.
- All live pairs swap both physical sides and initiative on each board. League points are 3/1/0 with equal weight. Use points inside the original equal-points group, then total Match wins. Follow [the multiway procedure](championship.md#format-and-ties) for a title or cutoff tie. The highest consequential group plays all four starts per pair on the next fresh reserve with the last league lock. Preserve separated places, repeat for remaining consequential subgroups, and stop unresolved after the two league boards. Never use survivors. Retain shared places elsewhere. For Cup seeding only, sort equally placed qualifiers by ascending SHA-256 of compact UTF-8 JSON `[year,number,teamId]`. Fix IDs before play.
- Keep a fixed bracket. Quarterfinals pair 1–8 and 4–5 in one half, 2–7 and 3–6 in the other. With four qualifiers start with 1–4 and 2–3. Winners meet within each half, then in the final. Give each active contestant one fresh opponent-specific 15-minute session per tie. Use three boards per quarterfinal, five per semifinal and seven in the final. Release all parallel ties together after every entry has locked and all starts verify.
- Aggregate 3/1/0 over each tie. After the first three final boards release all 12 Matches to both finalists and give each a further 15 minutes. Retention is allowed. Lock again before the remaining four boards. Carry the earlier points forward. A level completed tie plays the next fresh four-start reserve with the latest lock, at most twice per stage. If still level advance the higher league seed. No extra author time on reserves. No Cup points in the league table.

## Single-operator sequence after separate approval

1. Review the [qualification checklist and code notice](championship-readiness.md#conditions-to-verify-before-admission). Obtain explicit authorization for the exact models and expenses before any live work. Run a separate disposable qualification with the common author tools. Check each exact model and digest, two windows, submission, official practice, recovery, scouting, latency, memory, cancellation and actual cost. Collect identities using the [common brief](../scripts/league/sprite-prompt.txt). Hold all external fees inside the same envelope. Stop for an unqualified field, unreliable isolation, timing inequity or any unbounded cost.
2. Prepare a private budget based on [the forecast](../scripts/championship/forecast.mjs) with actual local digests, identical roster order, policy A, measured compute, approved call caps and retry reserve. Run `pnpm championship ID estimate < budget.json`. Require a supported field and a ceiling strictly under $100. Finish calibration and review every Atlas flag. Include `"edition":{"year":2026,"number":1}` in the [Atlas roster](arena-atlas.md#freeze-and-verify). Freeze only once after approval. Keep a separately dated commitment. Never pass a private catalog to an author.
3. Use `pnpm championship ID prepare < frozen.json`, then `pnpm championship ID build`. For the remaining commands use the same `pnpm championship ID` prefix. Inspect `status` before every transition. For a league day use `open`, then `wave 1 < budget.json` with [authorized operator environment](championship-authors.md#separately-authorized-pilot-only), `balance`, `freeze`, `play 3`, `release`. Width one gives fair staggered authors. The three play workers run only frozen conditions. Confirm release before starting the next window.
4. If the final league decision has a next group, use `tiebreak`, `play 3`, `release` until resolved or exhausted. Then use `cup` once per segment or reserve. When status is open, run the same wave, balance and freeze steps. A reserve is already frozen. Run play and release. Repeat until `cup.champion` appears. The day counter advances only on author windows. The feed index counts every release including reserves. Authors can request a standings section or filter games by team. All authors see the same prior evidence.
5. Run `audit` and independently recompute from the released rows. Use spectator review and exact digest approvals only once the entire edition has closed. Supply approved distinct art for every real entrant. Check every replay, session, source link and reserve rule before considering external publication. Publication remains a separate decision.

## Stop and recover

Stop between batches if possible. For interrupted authoring, confirm that the operator, worker processes, Go runners and their guests have exited before clearing a stale `operator.lock`. Keep the same ID, checkout, images, private plan and recordings. Follow [author reconciliation](championship-authors.md#separately-authorized-pilot-only) for an interrupted seat. Reconnect with the original deadline and held requests. Never repeat an uncertain provider call. A missing opening blocks play.

For frozen work, run `recovery` and follow the [frozen batch procedure](championship.md#frozen-batches). After a confirmed technical failure, fix the cause and use `resume 3` when authorized. Verified results are reused. A technical failure blocks the whole release and awards zero points to either side. A Strategy violation stays in its Chronicle. For a verified batch repeat `release`. An already released batch returns its original result. For the scripted run rerun the same demo command after reconciliation. Restore any missing or damaged evidence exactly from private backup before continuing. A failed export needs a fresh output name. No successful rehearsal starts a real event.
