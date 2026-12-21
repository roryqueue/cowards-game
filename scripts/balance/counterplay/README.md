# Counterplay study

The v1.43 findings are historical. Fresh runs use the v4 rules and a separate output directory.

See the [decision](../../../.planning/v1.43.md) and [player comparison](../../../docs/counterplay-trial.md). Everything here is local and unranked. No Workshop database is needed. Use the pinned Node version, installed workspace dependencies and the v4.0.0 Docker practice compiler and runtime. Start in a fresh checkout with no previous `.strategy-lab/v4/counterplay` directory. From the repository root, run the following.

```sh
umask 077
pnpm exec vitest run scripts/balance/counterplay
node --import tsx scripts/balance/counterplay/run.mjs 0 1 6
seq 0 2 | xargs -P 3 -n 1 sh -c 'node --import tsx scripts/balance/counterplay/run.mjs "$1" 3' sh
node --import tsx scripts/balance/counterplay/report.mjs --verify
node --import tsx scripts/balance/counterplay/run.mjs --repeat A-scout-local-smoke-0 F-scout-local-standard-cross-0
```

The six pilot reservations count. Each lane takes whole groups of six. The original run started lanes 1 and 2 during the pilot and resumed lane 0 afterward. For a slower host choose fewer lanes and pass 144 as the third argument to prioritize Scout–Local, Pincer–Haven and Scout–Pincer. The clock starts before compilation and survives restarts. Stop at two hours, leaving a minute for the final in-flight job. Reservations prevent replaying a failed slot. A missing file, an interrupted job, a system error and a player violation are distinct. Report only complete groups. The two explicit repeat checks compare uncompressed Chronicle bytes and never add scores.

For the single post hoc counter, use a separate 30-minute budget. The two settings are C and F. Compare Scout against Pincer and Local, retaining both arenas and all starts. The separate directory and revision lock prevent pooling these runs with the main matrix. Compare the two summary files under `table.C.scoutByOpponent` and `table.F.scoutByOpponent`.

```sh
(
  export COUNTERPLAY_FOLLOWUP=1
  seq 0 2 | xargs -P 3 -n 1 sh -c 'node --import tsx scripts/balance/counterplay/run.mjs "$1" 3' sh
  node --import tsx scripts/balance/counterplay/report.mjs --verify
)
```

## Frozen policies

The [source generator](roster.mjs) patches existing submissions in memory. All ports use the same Round selection as their own base, including Scout’s fallback to an integer central square when no opening exists. Visibility never selects a different revision body. Only Scout changes code across order formats. The three pairings without Scout serve as controls for contract effects. No Soldier can query live state outside its legal inputs.

- **Scout** chooses an exposed rear. JSON brings a second opening and a compact map of occupied cells from Round selection. The Soldier substitutes those estimates only for UNKNOWN. The map can go stale. Structured orders send the primary point and signal, with center as fallback. A sideways Push into uncertainty is allowed. The comparison bundles the extra post and the map.
- **Local** uses Flanker’s selection, omits the objective, infers nearby edges from WALL and routes toward visible rears or center. It favors a lateral look when the forward lane is obscured, discounts an uncertain Push and never floods through UNKNOWN.
- **Pincer** bids for separate posts around one opponent. It probes uncertain landings at a discount and avoids immediately retrying the same direction from the same position. It can retry after a TURN.
- **Haven** selects only positive formation gains. It treats UNKNOWN as occupied and may choose STONE by an ally after four Cycles without an Advance and negative move value. Its target is a placeholder.
- Structured Scout, Pincer and Haven use twice the current board inset plus the Round 4 flag as the signal. This reconstructs the exact concentric bounds on both arenas. Pincer and Haven send the same three fields in JSON. The cap permits coding conventions. It does not force autonomy.
- **Follow-up Scout** remembers attempted blind directions while stationary within one Activation. It infers a failed probe from remaining in place. Intervening movement can fool that inference. It changes neither selection nor the other scores.

## Inspect a result

Each key identifies setting, first and second Strategy, arena and start. Start 0 is bottom with first initiative for the first Strategy, 1 bottom with second, 2 top with first, 3 top with second. The [schedule](schedule.mjs) uses the service’s duel seats and seeds and derives Match IDs from the two revision IDs and setting, arena, pairing and start. Revision IDs use the local TypeScript prefix, optional order and cover modifiers, then the source hash in the manifest. W, L and D refer to the first named Strategy.

The ignored study directory holds the compact manifest, aggregate summary, private probes, first Action differences, and compressed recordings. Keep the raw files and private output on this computer. The report checks revision hashes, settings, identity, initial initiative, outcomes, status exits and Push accounting. With `--verify` it also runs the product’s public replay builder including canonical geometry, every reconstructed board and privacy checks.

```sh
node --import tsx scripts/balance/counterplay/inspect.mjs scout-local-standard-cross-0 EF 572
node --import tsx scripts/balance/counterplay/replay.mjs E-scout-local-standard-cross-0@572 F-scout-local-standard-cross-0@572
```

The first command prints private research data, including the Round order. It requires equal pre-Action boards across the chosen records. Uppercase initials are friendly facing, lowercase enemy. The second writes portable HTML files alongside the recordings. These use only public projection and board data. Each step advances to the next Action with intervening effects applied. The study IDs are offline references and will not resolve on a Workshop server.

Contact counts decisions with an orthogonally adjacent ACTIVE enemy. A side-on enemy gives a candidate landing before movement-history checks. Only emitted Pushes count as attempts. A repeat is another block in the same direction from the same square on the next call of that Activation. A sidestep is an ordinary Advance perpendicular to facing. A reveal counts a later sighting of an ACTIVE enemy on a previously obscured square on the very next call from the expected destination. The enemy could have moved there. A rear approach also requires advancing onto that enemy’s rear immediately. A screen counts decisions with at least one shadow behind a voluntarily stoned Soldier, including allied observers and cases where an ACTIVE Soldier already cast that shadow. None of these counts measures enjoyment.

## Structured Scout retest

This [separate retest](../../../.planning/v1.43-fallback.md) replaces Structured Scout’s fallback when another piece or terrain occupies a visible target. Only Clear is scheduled. The 24 revised Matches have a separate directory, 30-minute limit and source lock. Use the original 48 Scout recordings for A and D. In a clean checkout, recreate just those controls first with the following command in Bash or Zsh.

```sh
umask 077
node --import tsx scripts/balance/counterplay/run.mjs --only {A,D}-scout-{local,pincer,haven}-{smoke,standard-cross}-{0,1,2,3}
```

Leave both study switches unset outside the subshell. The final command checks the control recordings against the committed v1.43 manifest and compares the first different Action in each matched pair. It requires all 72 recordings. The repeat checks the revised Chronicle without adding a score.

```sh
BALANCE_DOCKER=1 pnpm exec vitest run scripts/balance/counterplay
(
  export COUNTERPLAY_FALLBACK=1
  seq 0 2 | xargs -P 3 -n 1 sh -c 'node --import tsx scripts/balance/counterplay/run.mjs "$1" 3' sh
  node --import tsx scripts/balance/counterplay/report.mjs --verify
  node --import tsx scripts/balance/counterplay/run.mjs --repeat D-scout-local-standard-cross-2
  node --import tsx scripts/balance/counterplay/replay.mjs D-scout-local-standard-cross-2@560
)
node --import tsx scripts/balance/counterplay/compare-fallback.mjs
```

Use the [facilitator guide](../../../docs/counterplay-trial.md) for matched Smoke clips and editable starters. Original D files and revised D files have the same names under different directories. Check Match IDs before combining them. Keep raw recordings, logs and private inspection output out of the trial pack.
