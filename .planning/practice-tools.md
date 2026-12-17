# Practice and experimentation

**Sessions 1–4 implemented · December 17, 2026** · [Current handoff](STATE.md) · [Product roadmap](ROADMAP.md) · [Local rules](../CowardsGameSpec_LocalPlay_v2.0.md) · [Model League](../docs/model-league.md)

Players should be able to ask their own questions, run a fair experiment and see what happened. A Strategy that never sends an objective or writes memory can be an excellent Strategy. Keep those choices with the author.

## How to run the work

The next session is [5 · Neutral starting examples](#session-5). The [playground](../docs/local-alpha.md#strategy-playground) is available in v3.0.7.

For each remaining row, open a fresh Codex session in the same Coward’s Game checkout and copy the prompt under that session’s heading. Each prompt points back to its full scope, checks and shared instructions. No earlier conversation is required.

| Session                                             | Size   | What a player can do                                               | Builds on                                            |
| --------------------------------------------------- | ------ | ------------------------------------------------------------------ | ---------------------------------------------------- |
| [1 · Practice conditions and self-play](#session-1) | Large  | Choose side, initiative and a preset or personal opponent          | Existing solo practice                               |
| [2 · Private Activation inspector](#session-2)      | Large  | Trace one order through the Soldier’s actual decisions             | 1 supplies verified seat and revision identities     |
| [3 · Diagnostics and replay queries](#session-3)    | Large  | Investigate patterns and compare revisions against a matched start | 1 supplies conditions, 2 supplies private facts      |
| [4 · Strategy playground](#session-4)               | Large  | Try one callback on a position the author creates                  | Existing isolated runtime and the input views from 2 |
| [5 · Neutral starting examples](#session-5)         | Medium | Start blank or explore one mechanic at a time                      | 4 makes examples immediately testable                |

**Suggested checkpoint after Session 3.** At that point all four priority improvements are available, along with replay queries. Before expanding the authoring tools, a useful optional playtest is to give someone two revisions and ask them to explain one difference they care about. Record what they chose to investigate, where they got stuck and what they would try next. Avoid naming a tactic or metric in the task. Automated checks alone cannot establish how people reason or whether the tools change their play.

## Shared instructions

- Start with `AGENTS.md`, its required planning reads, `git status` and the current implementation. Check the preceding session’s handoff and tests. Give a short plan, then implement the selected session autonomously, including verification. Resolve small prerequisite gaps in scope. If a whole earlier session is missing, identify the missing dependency and the prompt to run. Preserve unrelated edits.
- Keep this local and unranked. Preserve the rules, existing settings and historical recordings. Keep direct programming, saved revisions and explicit fielding decisions. No automatic tactical advice, quality scores, recommended usage targets, forced practice or rewards for using a feature.
- Give browser users, general MCP clients and restricted Model League authors equivalent **capabilities within their permissions**. Keep the league’s seat CLI and MCP schemas, tool descriptions, generated packets and examples in sync. Respect existing format and language limits. Preserve the four discretionary practice Matches per team per day, existing clocks and release gates. An opponent’s only inspectable play is its public replay. Never offer a rival’s revision as a practice opponent.
- Keep private details behind an explicit owner request. Verify the account or season, seat and run on the server. Do not infer authorization from team color, a shared player ID or knowledge of a Match ID. Keep source, objectives, memory and private views out of public projections, exports, scouting, coaching briefs and logs. Keep live and archived season data untouched.
- Use bounded, disposable fixtures and isolated local services. Follow the repository’s test requirements. Run focused tests, `pnpm check:product`, `pnpm league:test` for league changes and relevant Go and service tests. Check changed UI in a browser and exercise the equivalent agent path. For Match creation or replay changes, verify deterministic reconstruction, canonical starts, terrain, board bounds and a full opening board in the browser.
- Update affected guides and add a short dated handoff in `.planning/STATE.md` with the implemented behavior, commands run, gaps and next session. Commit scoped changes locally, including planning updates, without sweeping in unrelated work. Report actual passes, skips and blockers. Stop after this session. Do not run a tournament, push, deploy or release.

<a id="session-1"></a>

## Session 1 · Practice conditions and self-play

```text
In Coward’s Game, implement Session 1 of .planning/practice-tools.md, “Practice conditions and self-play”. Read that section and Shared instructions, then execute the work through verification and local handoff. Check for the existing starting-side changes in the working tree before editing. Preserve them. Finish with a short example of launching a top, second-initiative Match against an earlier revision. Stop before Session 2.
```

**Player question** — Can I run the same matchup from the other side, act second, or test against my previous entry?

At writing, the working tree already offers bottom or top with the author acting first. Those edits were uncommitted when this plan was written. Check actual behavior in the chosen checkout. If the selector is absent, include it here. The old default is bottom with first initiative.

- Offer independent **Starting side** and **Initial initiative** controls in Workshop solo practice and Coach baselines. Extend `launch_practice` and league `practice` with the same options. A proposed request uses `startingSide: "top"` and `initialInitiative: "second"`, both relative to the author. Use the four canonical conditions and existing seed mapping. Keep fixed series, exhibitions and league fixtures unchanged.
- Let the author choose a preset or an immutable, compatible revision they own. Include earlier valid submissions from the same league seat, including same-day submissions superseded by a revision. Keep a private list if the current turn only retains its latest entry. Allow exact mirrors. A personal opponent consumes one ordinary practice slot. Keep the seven training opponents available under the existing training rules.
- Freeze both revision IDs, roles, settings, arena, side, initial initiative and seed at launch. Keep the author identifiable even if both hashes match. Carry the actual conditions through results, history, replay, rematch, Coach and league status. Bind comparisons to the same verified opponent revision and conditions. Preserve existing labeled cross-setting reviews. Treat an unknown historical identity as unavailable for a matched comparison.

**Start in** `packages/spec/src/practice-series.ts`, `packages/persistence/src/workshop.ts`, `apps/go-backend/local_workshop*.go`, `apps/runtime-service/src/local.ts`, `apps/web/lib/solo-seats.ts`, `apps/web/app/workshop/`, `apps/mcp/` and `scripts/league/{actions,solo}.mjs`. Several checks currently recognize only Cautious and Reckless. Replace those assumptions with narrow, validated opponent identities.

**Acceptance** — Exercise all four conditions on both arenas with a preset and an owned opponent in fixtures. Verify actual first actor, color, revision, outcome and replay. Run a live self-play rematch after another submission. Confirm the opponent stays frozen, a mirror keeps the right owner view, mixed starts cannot be presented as matched, and another account or seat cannot list or select the revision. Reject incompatible settings and invalid options before consuming a slot.

<a id="session-2"></a>

## Session 2 · Private Activation inspector

```text
In Coward’s Game, implement Session 2 of .planning/practice-tools.md, “Private Activation inspector”. Read Shared instructions and Session 2, verify Session 1’s author and opponent identities, then implement and test the owner-only trace in the browser and agent tools. Demonstrate an explicit order without an objective alongside an automatically filled slot. Include privacy and historical-recording checks in the local handoff. Stop before Session 3.
```

**Player question** — What did my Commander send, what could my Soldier see, and what happened on each Cycle?

- Add a private inspection path for the author’s side of their own practice Matches, including league practice. Navigate by Phase, Round, Activation, Soldier and Cycle. Link to the same public replay sequence. Preserve the existing single-choice view.
- Show the Commander’s accepted selection, automatic fills and recorded violations separately. Show the delivered objective or its absence, the recorded Awareness Grid alongside the actual board, Action, resolution, Advance and end reason. A selected Soldier may never act. Distinguish an omitted objective from signal zero. Never infer automatic selection from a missing objective.
- Provide explicit, bounded owner-only disclosure of StrategyMemory at selection and SoldierMemory at each call, including before and after values when supported. Preserve `null`, `false`, `0`, empty strings and empty containers. Distinguish unavailable evidence from a recorded null. Use recorded facts and the verified rules for that build. If a fact is missing, add only the necessary private evidence for future runs. Never guess a historical value or re-execute code to fill gaps.
- Keep ordinary playback public. Scope private access to the practicing side even in self-play. Make the agent operation explicit, with raw memory and objectives opt-in. Keep private responses out of shared caches, public replay URLs and automated summaries.

**Start in** `packages/engine/src/activation.ts`, `packages/engine/src/kernel/step.ts`, `packages/replay/src/{record,project}.ts`, `apps/web/app/api/workshop/inspect/route.ts`, `apps/web/app/workshop/{solo-review.ts,inspect.tsx}` and `scripts/league/solo.mjs`. Audit which fields survive storage and projection before changing the Chronicle. Preserve historical schemas and replay hashes.

**Acceptance** — Verify both sides, interleaved Activations, an explicit order with no objective, a zero signal, auto-fill after partial selection and after a violation, a skipped Action, memory retention and clearing, and an older recording. Use distinctive private test values. Prove that public, rival, wrong-account, wrong-seat and tampered-ID requests cannot recover them.

<a id="session-3"></a>

## Session 3 · Diagnostics and replay queries

```text
In Coward’s Game, implement Session 3 of .planning/practice-tools.md, “Diagnostics and replay queries”. Follow Shared instructions and Session 3. Build on the verified conditions and private Activation evidence from Sessions 1–2. Deliver optional factual summaries, searchable replay events and matched comparisons to humans and agents. Verify the results against a hand-counted Chronicle, document access boundaries and leave the local handoff. Stop before Session 4.
```

**Player question** — How often did something happen, where can I see it, and when did two attempts diverge?

- Offer on-demand private counts of explicit and filled Activations, objectives delivered, distinct Structured signals, StrategyMemory and SoldierMemory changes, Cycles per Activation and endings without Advance. Count a delivered objective once per Activation. Define denominators, skipped slots, memory changes and partial coverage. Treat unsupported fields as unavailable. Show counts and links without grades, red flags for non-use or a preferred play style.
- Provide bounded, composable filters for team, Soldier, Phase, Round, Activation, event type, Action and outcome. Return counts, stable sequence links and paginated results. Support queries such as every failed MOVE by one Soldier or the board immediately before each contraction. Use resolved outcomes. Avoid interpreting an emitted MOVE as success.
- Build public queries solely from the existing public projection. Allow the owner to drill into their own practice evidence separately. Apply league release and seat checks before filtering or counting. Keep private facts out of public counts, pagination and snippets.
- Extend existing revision comparison to show the first evidenced difference in selection, objective or Action and the first public board divergence, when available. Name the kind of difference and link both events. Align by game context rather than equating sequence numbers across Matches. Once positions differ, describe later outcomes without claiming a causal effect.

**Start in** `apps/web/app/workshop/{replay-window,solo-review,solo-compatibility}.ts`, `apps/web/app/workshop/coach/`, `apps/web/app/matches/[matchId]/replay/`, `apps/mcp/{server,contracts}.ts` and league scouting. Reuse the inspector’s definitions and existing replay navigation.

**Acceptance** — Check the same fixture through UI and agent calls, including multiple Cycles, a blocked MOVE, a contraction, identical revisions or decisions, differing private orders with identical public Actions, missing history and an unmatched opponent. Verify pagination without gaps or duplicates. Confirm private-only changes cannot affect public query results. Leave a short walkthrough of one question a player can answer from the evidence.

<a id="session-4"></a>

## Session 4 · Strategy playground

```text
In Coward’s Game, implement Session 4 of .planning/practice-tools.md, “Strategy playground”. Read Shared instructions and Session 4. Reuse the isolated runtime and the input displays from Session 2. Let an author construct a position, invoke one of their own callbacks and inspect its exact input and output. Test isolation, limits and browser/agent parity. Document the actual budget and leave the local handoff. Stop before Session 5.
```

**Player question** — What would my code return for this exact input?

- Provide a small board editor and an equivalent validated agent request. Begin with an unopinionated legal opening. Let the user set board bounds, terrain, Soldier status, position and facing, side, Phase, Round and initiative. Let them supply relevant memory and, for SoldierBrain, the Soldier, objective, Cycle and Advance state. Show the exact input the callback will receive.
- Derive the Commander’s board and the Soldier’s Awareness Grid with the existing input builders and visibility rules. Allow a separately labeled synthetic Soldier input for editing individual grid cells. Validate its schema and clearly distinguish it from an engine-derived position. Do not imply every hypothetical state is reachable.
- Invoke exactly one `selectActivations` or `soldierBrain` callback on the author’s draft or owned revision in the existing sandbox. Return the raw decision, returned memory and validation result privately. Separate invalid setup, Strategy violation, timeout and system failure. No automatic continuation, opponent execution, action search, scoring or changes to a saved entry.
- Keep practice slots separate. Proposed league budget for the first playtest is **12 single-callback evaluations per seat per day**. Make it configurable, identical for all seats and visible in status. Persist usage across reconnects and enforce it across CLI and MCP together. Reject malformed setups before execution. Apply existing resource bounds and document charging and clock behavior. Keep authoring language support consistent with each surface.

**Start in** `packages/engine/src/runtime-inputs.ts`, `apps/runtime-service/src/local-provider.ts`, `apps/runtime-service/src/local-runner.mjs` and the Workshop validation path. Use the existing isolation boundary. Never execute Strategy code in a web, API or Go process.

**Acceptance** — Compare each callback with a known real invocation under the same supplied input. Cover both sides, a covered cell, contraction bounds, null and falsey memory, missing objectives and invalid returns. Test malformed, excessive and unauthorized inputs, sandbox limits, simultaneous budget requests and reconnects. Confirm an evaluation cannot create a Match or alter a lineup, submission or standings.

<a id="session-5"></a>

## Session 5 · Neutral starting examples

```text
In Coward’s Game, implement Session 5 of .planning/practice-tools.md, “Neutral starting examples”. Read Shared instructions and Session 5. Connect optional examples to the playground, Workshop, MCP and fresh league packets. Preserve current drafts, onboarding, existing seasons and direct programming. Run the cross-session walkthrough, record what was actually verified and close the local handoff. Do not start a tournament or publish anything.
```

**Player question** — Can I learn one interface without adopting somebody else’s game plan?

- Offer an empty typed skeleton and four independent examples covering a minimal valid Strategy, objective delivery, persistent memory and Awareness Grid access. Mark an incomplete skeleton clearly. Let the author preview and load an editable copy or try a callback in the playground. Protect unsaved work. Leave explicit Scout lessons and trained examples available by choice.
- Demonstrate transport, persistence or observation with the least decision logic needed. Explain automatic fills, the initial null and an absent objective wherever relevant. Avoid tactical names for signals, ranked choices, optimized coefficients, suggested formations and claims of effectiveness.
- Keep equivalent examples discoverable by browser and agent users in their supported languages. For fresh league packets, show a compact menu and let authors request the source they choose. Keep the same menu and cost for every seat. Preserve historical packets and existing tool contracts where practical. Do not require contestants to read, copy or use any example.

**Start in** `apps/web/app/workshop/local-draft.ts`, the existing starter sources, MCP `get_starter`, `scripts/league/{example.txt,store.mjs,actions.mjs,author-turn.txt}` and the author guides. Prefer shared, tested sources so examples do not drift between entry points.

**Acceptance** — Validate the runnable examples and exercise the demonstrated behavior in isolation. Check that edits survive switching views and that selecting a sample never submits or fields it. Compare two fresh seat packets for equal access. Finish with a disposable browser and agent walkthrough covering example selection, a single callback, two owned revisions, top with second initiative, a private Activation, a diagnostic linked to its event, a matched comparison and a public replay privacy check. Report remaining limitations separately from player feedback.
