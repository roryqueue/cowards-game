# Coward’s Game Championship · Model League

The championship runs locally and unranked. Use the [Arena Atlas](arena-atlas.md) for private formations, selection, commitments and rehearsal. For author sessions use the [author operator guide](championship-authors.md) and [access comparison](championship-comparison.md). The v3.1 serial rehearsal remains available below. Use disposable scripted teams only. The [pilot](model-league.md), closed [Astra–Sol study](experiments/strategic-generalization/README.md), Workshop rooms and official catalog keep their existing contracts. For the full Model League and separate Coward’s Cup use the [edition workflow](championship-edition.md).

## Rehearse

Run from the repository root with the pinned Node and pnpm, installed dependencies, Go and the [local practice Docker images](model-league.md#start-a-season). The browser check needs Playwright Chromium. No services, accounts, credentials or model calls are needed. Choose a fresh lowercase name for each rehearsal.

```sh
pnpm championship:test
node --import tsx scripts/championship/rehearse.mjs rehearsal
node --import tsx scripts/championship/browser.mjs rehearsal
node --import tsx scripts/championship/faults.mjs
```

The scripted rehearsal uses two teams and two matchdays. It checks practice, opening lock, partial execution, a new director instance, release in a separate process, duplicate release, replay reading, a changed entry and explicit retention. Find the private audit, HTML viewers and browser screenshots in `.strategy-lab/championship/rehearsal/`. The fault test uses its own temporary directory.

## Operate a fixture

```sh
pnpm --silent championship demo fixture 2 2 | pnpm --silent championship demo prepare
pnpm championship demo build
pnpm championship demo open
pnpm championship demo author team-1 1 start
node -e 'console.log(JSON.stringify({source:require("node:fs").readFileSync("scripts/league/example.txt","utf8")}))' | pnpm --silent championship demo author team-1 1 submit
pnpm championship demo author team-1 1 finish
```

Repeat the three author commands for team-2, then run the following.

```sh
pnpm championship demo freeze
pnpm championship demo play
pnpm championship demo release
pnpm championship demo feed team-1
pnpm championship demo audit
```

Use `open` again only after release. For matchday 2 use a fresh session and `author TEAM 2 start`, then `retain` or a new submission, then `finish`. Repeat freeze, play and release. Use `status` between steps. After the last day, check `decision` before proceeding. The [spectator exporter](championship-spectator.md) accepts this league-only format only for closed disposable rehearsals. Keep the director directory private. Publication requires separate authorization after the entire championship including the Cup closes.

### Author boundary

Only the trusted operator runs the CLI. Give a client the return value of its seat-bound `author TEAM DAY ACTION` call. Never provide shell access, the directory, operator status, another seat or a prior session's context. The manual CLI is a serial tool for supervised fixtures. The [managed wave](championship-authors.md#author-conditions) handles isolated workspaces, provider identity and concurrent scheduling. Choose one mode before starting any seat.

- `start` starts a durable elapsed clock once. Reconnect with the same team and day. `status` reads that packet during the window. It includes the incumbent, owned candidate IDs, notes, prior review, files, Smoke and released evidence. Development starts empty. A tournament matchday contains many Matches, each with its own engine Rounds.
- Supply JSON on stdin for actions with arguments. `submit` takes `{"source":"…"}` and selects on success. `candidate` validates without selecting. Both use the isolated TypeScript compiler and opening callbacks, with author-v1, relative coordinates, Structured orders and Stone cover. `select` and `source` take `{"id":"…"}` for an accepted owned revision. `retain` explicitly selects the preceding incumbent.
- `practice` takes `{"ordinal":0}`, optionally adding `id` and a different owned revision as `opponent`. Defaults are the selected entry and the [shared example](../scripts/league/example.txt). Ordinals 0–3 give bottom first, bottom second, top first and top second. Run as many sequential Smoke starts as fit the clock. `replay` takes `{"matchId":"…"}` for this turn’s completed practice or a released Match.
- `workspace` takes a full snapshot such as `{"files":{"draft.ts":"…"}}`. Use at most 256 simple filenames, 1 MiB each and 4 MiB total encoded JSON. `notes` takes optional `notebook` and public `statement` strings, up to 32,000 and 500 UTF-8 bytes respectively. `review` takes `{"observation":"…"}` as a private self-report up to 8,000 bytes. Exclude credentials, transcripts, private reasoning and environment dumps from all inputs.
- `finish` locks early. Otherwise expiry preserves the last valid selection, initially the incumbent on revision days. A compilation that finishes late cannot replace it. Every seat must start each day. A missing opening blocks freeze. Restore a documented pre-deadline selection from backup if one exists. Otherwise use `intervene abort-missing-opening`, preserve the failed attempt and start a fresh fixture with equal clocks and new boards. Never insert a default entrant or award a walkover.
- The operator can record numeric increments via `usage TEAM` with keys `inputTokens`, `outputTokens`, `cachedTokens`, `reasoningTokens`, `latencyMs`, `queueMs` and `costUsd`. Missing values are unknown. Do not add token subsets twice. Record before advancing the day.

### Format and ties

`fixture` defaults to 12 entrants and 12 matchdays. Use `fixture 8 10` to generate an alternative before preparation. The normal range is 8–16, targeting 8–12. Only explicitly marked two-day rehearsals accept smaller fields. The input freezes unique team and model IDs, qualification cutoff, day count, optional `openingMinutes` from 25 through 30 (default 30), regular boards and ordered reserves. The fixture generator defaults to four qualifiers for 8–11 and eight for 12–16. Review the cutoff before play.

The first lock covers an unscored Smoke exhibition and matchday 1 on a new board. Withhold both until the complete double schedule verifies. Each later session lasts 15 minutes including development and practice. Twelve days require twelve sessions per entrant. Every unordered pair plays four starts per board across physical seats and initial initiative, independent of any room. Every league win earns three points, a draw one and a loss zero. No other stage contributes.

Rank by cumulative points, then head-to-head points against the entire original equal-points group, then total Match wins. Share remaining equal places. If a tie includes first or spans the qualification cutoff, run `tiebreak`, `play`, `release` on the highest such group. All tied entrants use their last league revisions on the next unused reserve in a full four-start round robin. Apply the same ranking criteria to that board alone, keeping separated places fixed. Repeat only for consequential subgroups. League scores stay unchanged. Use `decision.groups` for resulting places. A tied group entirely inside the cutoff stays shared and appears in `unresolvedSeeding` for [Cup seed ordering](championship-edition.md#format-for-approval). If `exhausted` is true, stop with the unresolved group identified. Never use roster order, survivor counts or recycled boards.

## Evidence and recovery

The [versioned example](championship-v1.json) shows generator arguments, author inputs, a played fixture board, the complete second release and a public replay excerpt. The generator is deterministic. New preparations receive distinct private season IDs, so Match IDs and replay hashes vary.

- `plan.json` holds the schedule, catalog and rules. Atlas preparations take a private `atlas` commitment bundle and derive both arrays after verification. Each release contains its own opening proof. Legacy fixture inputs use `regular` and `reserves` arrays with the canonical line formation and 12×12 bounds with stones sorted by y then x, both starting rows clear, unique geometry and at least six stones on the first unseen board. These test layouts are disposable and predictable. Keep withheld studies outside this catalog.
- `state.json` holds sessions, selections, attempts at submission, observations, releases and clock boundaries in Unix milliseconds. `objects/` stores exact source, review, notebook and workspace content by SHA-256. `fielded/DAY-TEAM.ts` preserves selected source separately. The public replay never embeds it.
- `matches/KEY.json` binds the schedule, both revision IDs and source digests, board digest, seed, initiative, physical sides, attempts and result to the stable Match identity. The Go build uses the existing practice condition and Chronicle checks. A separate runtime process sees one private fixture board, validates isolated artifacts and runs Docker guests. `.gz` retains the original verified response. `.public.gz` holds only public events and viewer data, including for practice. File presence grants no access.
- `release` verifies the complete batch and writes the manifest under `releases/`. One atomic state replacement opens the table, statements and all replays together. Use `feed TEAM` or `feed TEAM MATCH_ID` for the competitor view, and `watch MATCH_ID` to build one local HTML file. Only committed release references qualify. Authorize access from the director, never by listing files.
- `audit` checks the evidence and writes private `audit.json`. Follow the previous and selected IDs, first changed line, practice counts, errors and conditions. Matched practice deltas require the same opponent revision, board, rules, side, seed and initiative in the same window. They describe only observed pairs. Changing boards and opponents can move identical entries. Reviews and activity counts do not establish learning. General claims about model families require independent replication.

For interrupted authoring, stop other commands and confirm the operator PID in `operator.lock` and any child runner have exited before removing that stale lock. Keep the same checkout, plan, images and files. Record `intervene restart` and inspect `status`. For an interrupted author operation, use `reconcile TEAM` to recover completed private practice and mark incomplete work interrupted. Reconnect within the original clock. Never silently repeat an uncertain write.

### Frozen batches

Use `pnpm championship ID recovery` for a read-only check, including during play. It reports the lock owner, surviving worker groups, labeled guests, attempt histories and the safe next command. Keep the same director, images, private plan and recordings. Never delete a lock or change a receipt to trigger another start.

- **wait** means an owner or guest may still be working. **check-docker** means guest exit is unconfirmed. **settle-holds** requires the documented billing reconciliation.
- **restore-evidence** blocks dispatch. Restore missing or inconsistent files exactly from private backup, record `intervene evidence-restored` and inspect again. A running attempt with no durable result and no confirmed failure stays blocked.
- **play** permits ordinary `play 3`. Use one to three workers. A slot failure leaves other work running. A lost worker, unavailable infrastructure or three consecutive dispatch failures stop new assignments.
- **resume** permits `resume 3` after resolving the underlying problem and confirming authorization. This command can reclaim a confirmed stale lock. It checks the frozen schedule and source hashes, reconstructs durable raw recordings and records each confirmed technical retry before dispatch. It skips verified starts. Author clocks and selections stay fixed.
- **release** permits a separate `release`. The director verifies every result and the exact decompressed public replay bytes before the first release. A Strategy violation remains in the Chronicle. Repeat `release` to check the committed release without scoring again.

### Private local checkpoints

With the director ready or released and all support windows closed, run `pnpm championship ID checkpoint`. Keep the returned checkpoint ID and the entire private `.strategy-lab/checkpoints/ID` directory together. The manifest records the checkout commit, Node, pnpm, Go, local image IDs, rules, stage, day and file hashes. Keep a clean matching checkout. Local image IDs describe the machine at checkpoint time.

The command verifies the director, compresses each distinct file once, checks the decompressed hashes and writes the manifest atomically. It excludes executables, credentials outside the director store, locks, viewers and exports. Stored source, notes and withheld boards are private. Compression provides no encryption. A same-disk copy cannot protect against disk loss.

Run `pnpm championship ID restore CHECKPOINT_ID` to verify the files in a fresh directory under `.strategy-lab/restores`. This leaves the original untouched. Check the returned toolchain and review the restored audit before any separately authorized use. The restore never starts workers or replaces an active director. Before dispatch, play checks available space using an estimate of 2 MiB per outstanding start. Longer Chronicles may need more space.
