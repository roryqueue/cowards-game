# Championship spectator guide

Start with **Watch Match** or **Start in order**. Each team fields an autonomous program. Eight Soldiers try to stay ACTIVE as the rim disappears. Watch their facing and the chances remaining to Advance. A Soldier can be pushed off the board, caught from behind or turned to STONE after failing to Advance. Read [the timing and markers](replay-art.md#the-last-chance).

Choose Spectator or a team, then Play Cinematic. The board stays fixed through contraction. Step through individual events, open **Inspect current event** for the public record in physical coordinates or use **Link to #** to share the exact camera and event. **Continue** follows the schedule. Resume uses browser storage when available. Some browsers isolate local files, so reopen the same Match for **Resume here**. The event link works independently of storage.

The Match list starts without results. Filter by either team, both teams, arena, matchday or stage. **Show all stages and results** includes any tiebreaks. Opening a later round requires revealing its participants. The report asks separately before showing standings, statements, evidence and downloads. Spoiler controls help viewers choose what to see. Anyone with the files can read the results.

## Rehearse locally

Use the pinned Node and pnpm, the [director prerequisites](championship.md#rehearse), Playwright Chromium, zip and unzip. Choose a fresh season ID, fresh output name and an [Atlas pool](arena-atlas.md#curate-locally). Only the disposable slots are used. No author or model calls. Three local workers execute different frozen conditions through the Go runner and isolated guests.

```sh
pnpm atlas sample init
node --import tsx scripts/championship/spectator/demo.mjs stands sample
pnpm --silent spectator stands review > .strategy-lab/championship/stands/review.json
```

The demonstration uses Comet (Reckless, then Haven), Ember (Cautious) and Tide (Pincer) from the [local practice pool](../scripts/league/pool.mjs). The change is scripted. The two matchdays, unscored Smoke exhibition and any consequential tiebreaks must be complete before review. A regular season from a real championship cannot enable disclosure. Use the [full edition rehearsal](championship-edition.md) to include knockout rounds and the final closure check.

**Review before enabling disclosure.** Inspect the fielded copies, statements, release hashes and each team’s proposed SHA-256 list in the private review file. Clear only entrants and exact bytes approved for disclosure. Set `closed` to `true` only after the entire demonstration closes and the list is cleared. The credential scan catches common mistakes and cannot replace operator review. Missing permission, changed evidence or a bad source blocks the complete edition. Restore exact approved files from private backup. Never redact or substitute an entry.

```sh
pnpm spectator stands export edition < .strategy-lab/championship/stands/review.json
node --import tsx scripts/championship/spectator/browser.mjs stands edition
python3 -m http.server 3434 --bind 127.0.0.1 --directory .strategy-lab/spectator/edition
```

Open [the local edition](http://127.0.0.1:3434/) without signing in. Stop the foreground server with Control-C. To test the running server as well, append its loopback URL with trailing slash to the browser command. Extract `championship.zip` and open `index.html` for offline use. Only serve the completed edition. Keep the private director store, review file, Atlas pool, build directories and browser screenshots outside the served root and Git.

After interruption follow [director recovery](championship.md#evidence-and-recovery). Check that the parent and all three workers and runners exited before clearing a stale lock. Restart the demo with the same names for an interrupted frozen batch. Verified jobs are reused. For an interrupted author turn use a fresh disposable ID. A failed export leaves the evidence intact. Rerun with a new output name.

## Curate and inspect

- The report explains the weights, what they miss, which results affect the pre-reserve table and how ordinary fixtures compare. The index picks distinct pairings per board and prioritizes one league Match per day. No prediction system. A reversal is a change of ACTIVE leader across actual Chronicle boards, with intervening ties ignored.
- To replace or pin choices, add a `pins` array of up to five Match keys from `dataset.json` to the private review file, in display order. The first leads the site. The first pinned league Match for each day takes that round. Add `cues` keyed by Match key with the exact sequence of a recorded Push or Advance to edit the associated preview. Use a fresh export name. The stable links stay the same for unchanged evidence.
- Give every entrant the same [identity brief](../scripts/league/sprite-prompt.txt) and [technical constraints](model-league.md#ask-a-model-to-design-its-team). Keep distinctive family features and legible imperfections. Correct technical and legibility issues before approval. The rehearsal uses the approved Astra, Sol and Terra artwork in roster order. Supply reviewed custom sets by team ID in the review file’s `art` object for replacements. The exporter validates palettes and facing grids and rejects identical sets.
- Authors may use `notes` before locking to supply an optional public `statement` of up to 500 UTF-8 bytes. Opponents and spectators can see it with the results. Authors decide what to disclose and must exclude code and private evidence. The released statement and locked revision appear together in the dataset. The report separates these claims from the observed results.
- Recompute points from `scores.csv` with [the league method](championship.md#format-and-ties). Only league rows contribute. Use `dataset.json` for released bounds, terrain, starting positions in Soldier ID order, physical player IDs, both revision IDs and digests, public event file hashes, selections, sessions and reserve decisions. Each Match links separately to two inert code pages. Hash the UTF-8 text of `#source` without trimming. The raw recordings and private author material never enter the archive.
- The [Cup director](../scripts/championship/cup.mjs) supplies the verified lock for **each segment** to `programs` in [the evidence adapter](../scripts/championship/spectator/evidence.mjs). Reserves keep the latest locked pair. The three-team demo above has no Cup. The four-team edition tests both final segments and a changed entrant under both physical seat assignments.
