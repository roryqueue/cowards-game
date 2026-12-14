# Testing one-square cover

Hold Structured orders fixed on both seats. Use the [original v1.43 roster and starts](../README.md), including the original Structured Scout. Every arm uses the same four source hashes. Do not use the later Scout variants.

| Arm | Blockers                           | Shadow     |
| --- | ---------------------------------- | ---------- |
| D   | None                               | Clear      |
| G   | Terrain and STONE Soldiers         | One square |
| E   | Terrain and STONE Soldiers         | Wide       |
| H   | Terrain, STONE and ACTIVE Soldiers | One square |
| F   | Terrain, STONE and ACTIVE Soldiers | Wide       |

G and H are research settings. They hide the in-bounds square two steps away in a cardinal direction if there is a blocker one step away. No diagonal interference. Wide cover hides up to three squares behind a cardinal blocker and one behind a diagonal blocker. WALL stays visible. Both sides' Soldiers count equally.

## Run from the repository root

Use Bash or Zsh with the pinned Node version, workspace dependencies and local practice images installed. Keep both `COUNTERPLAY_*` study switches unset. Use the 144 original D/E/F recordings in `.strategy-lab/counterplay`. When starting without them, recreate those controls first in a clean checkout.

```sh
umask 077
s=scripts/balance/counterplay
node --import tsx "$s/run.mjs" --only {D,E,F}-{scout-local,pincer-haven,scout-pincer,local-haven,scout-haven,local-pincer}-{smoke,standard-cross}-{0,1,2,3}
```

[Prepare](prepare.sh) extracts pinned sources into a fresh ignored directory. It links installed dependencies and applies the [experiment patch](experiment.patch) there only. The kernel uses the same observation for the isolated runtime and Chronicle. The new modifiers are scoped to that copy. Do not load these experimental revisions or recordings into the Workshop.

```sh
umask 077
bash scripts/balance/counterplay/cardinal/prepare.sh
(
  cd .strategy-lab/cardinal || exit 1
  s=scripts/balance/counterplay
  node --import tsx --test check.mjs
  seq 0 3 | xargs -P 4 -n 1 sh -c 'node --import tsx scripts/balance/counterplay/run.mjs "$1" 4' sh
  node --import tsx "$s/report.mjs" --verify
  node --import tsx audit.mjs
  node --import tsx compare.mjs
  node --import tsx geometry.mjs
)
```

The runner assigns both G and H for the same start to one lane. The 96 reservations have a 45-minute budget from first launch, with no new job in the final minute. The existing runner preserves failures and refuses duplicate scored attempts. Inspect the manifest before comparing. A system error or a player violation has no payoff. The audit stops on a missing or invalid recording. The comparison uses only groups with all five audited records.

## Interpret the output

- `audit.mjs` verifies each control against its original digest and checks the observed cells against independently computed shadows on reconstructed public boards. It counts calls hiding an ACTIVE enemy and sidesteps followed on the next call by sight of the same enemy on the same square. This can include incidental sightings.
- `compare.mjs` checks identical pre-Action boards at the first divergence, counts changed results, and writes `summary.json` and `differences.json`. A different trace means any change of acting Soldier or Action. Outcomes always refer to the first named entrant. Follow the [original conventions](../README.md#inspect-a-result) for all other counts.
- `geometry.mjs` applies every visibility mask to the exact same pre-Action boards from D. It counts how many actual successful Pushes in D would have had an unseen destination. It also checks for a visible enemy with an empty rear reachable in one or two ordinary moves on a stationary board, respecting the reversal rule and remaining Cycles. These are opportunities on frozen positions. They cannot predict the intervening moves or score another Match.

Keep raw recordings, observations and inspection output private. From inside the snapshot, `node --import tsx scripts/balance/counterplay/inspect.mjs scout-local-smoke-0 GH 312` checks a matched pair. For public playback use `node --import tsx scripts/balance/counterplay/replay.mjs G-scout-local-smoke-0@312 H-scout-local-smoke-0@312`.

## Original run and recovery

The [recorded study](../../../../.planning/v1.43-cardinal.md) had a Docker startup and cleanup failure on `H-local-pincer-smoke-1`. The [manifest](../../../../.planning/v1.43-cardinal.json) keeps that system error under `attempts` and the successful replacement under `recovery`. A clean run needs no replacement.

To reproduce the analysis of the retained recordings on this computer, run the commands below inside `.strategy-lab/cardinal`. The parent directory has 95 original recordings. The recovery directory contains copies of those 95 plus the one replacement. The recovery run inherited the original roster and start time and used `node --import tsx ../scripts/balance/counterplay/run.mjs --only H-local-pincer-smoke-1` before adding the other recordings. Match identity was checked against the original reservation. Keep the original evidence intact.

```sh
node --import tsx audit.mjs DEF
(
  cd recovery || exit 1
  mkdir -p audit
  cp ../audit/[DEF]-*.json audit/
  node --import tsx ../scripts/balance/counterplay/report.mjs --verify
  node --import tsx ../audit.mjs GH
  node --import tsx ../compare.mjs
  for file in audit/[GH]-*.json; do
    if [ "$file" != audit/H-local-pincer-smoke-1.json ]; then cp "$file" ../audit/; fi
  done
)
node --import tsx compare.mjs
node --import tsx scripts/balance/counterplay/run.mjs --repeat G-scout-local-smoke-0 H-scout-local-smoke-0
```

The parent comparison includes 47 complete starts. The recovery comparison includes all 48. The final two sample Matches are checks for identical Chronicle bytes and carry no scores.
