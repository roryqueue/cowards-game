# Less bookkeeping when writing a Strategy

**Local work · December 16, 2026** · [Project state](STATE.md) · [Practice tools](practice-tools.md) · [Astra vs Sol](v3.0.5-lens.md) · [Local rules](../CowardsGameSpec_LocalPlay_v2.0.md)

An author should be deciding who goes first, what to communicate, when to risk an Advance and which revision to field. The game can supply the clock, the result of a Soldier’s own Action and the identity of the revision that actually played.

## Prompt for a fresh session

Copy this block into a new session in the Coward’s Game checkout.

```text
Work through the four core steps in .planning/strategy-authoring.md. Give me a short plan first, then implement, verify and commit each step locally in order. Continue through all four without waiting for approval between steps. Resume from any recorded progress after checking the code and tests.

Read AGENTS.md, its required planning files, the current rules and this roadmap. Check the branch, recent commits, working tree and staged changes. Player-relative perspectives belong to a separate thread. Use its landed behavior and tests as the baseline. If it is still in progress, follow the coordination section and do independent work first. Preserve other work and commit only your own paths or hunks.

Keep this local and unranked. Preserve the tactical choices, sandbox, privacy, historical revisions and replays. Cover human and model authoring, including Workshop, MCP and restricted league clients within their existing permissions. WAIT is in scope. Observable movement classifications are deferred and require a separate request. Do not build them, even behind a flag.

Use the acceptance checks in the roadmap. Keep guides and handoff current. Report what changed, checks actually run, gaps, local commits and the next unfinished step if any. Stop after the core work. No tournament, push, deployment, promotion or release.
```

## Coordination with player perspectives

The other thread owns the change that lets both players write from the bottom of the board. Check [project state](STATE.md), `.planning/player-perspectives.md` if present, and Git history. Confirm that the relevant implementation and tests are committed before building on them. A handoff paragraph alone is insufficient.

- Use the existing per-revision coordinate conversion once. Present bounds, directions and grid offsets in the program’s frame. Preserve physical seats, Soldier IDs, opaque JSON, canonical Chronicles and the global frame for unmarked records. Changing a replay camera grants no private access.
- If that work is still open, start with independent fixtures for geometry or candidate identity in untouched files. Leave shared schemas, runtime paths, planning files and staging alone. Recheck the baseline before integrating. If all remaining work overlaps, record the exact dependency and resume here once it lands.
- This roadmap follows the first three [practice tools sessions](practice-tools.md). Reuse their matched trials, private inspection and diagnostics. The playground and neutral examples remain separate projects. If present, have them use the same callback inputs as a Match.

## Progress

- [x] 1. Clock and schedule in the local author contract. Default switch waits for step 3.
- [ ] 2. Own result and Activation memory.
- [ ] 3. WAIT, geometry and default callbacks.
- [ ] 4. Named candidates and fielding.

## Core sequence

| Step | Author question                                                                            | Deliverable                                           |
| ---- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| 1    | How much time and space do I have, and who acts when?                                      | Soldier clock and Commander selection facts           |
| 2    | What happened on my last Cycle, and what do I need to remember until this Activation ends? | Own Action feedback and temporary memory              |
| 3    | How do I express this maneuver directly?                                                   | WAIT and optional geometry helpers                    |
| 4    | Which version did I test, and can I field it again?                                        | Named private candidates and exact revision selection |

Plan the callback changes in steps 1–3 together. Use one versioned local contract for new Strategies where possible. Keep incomplete changes out of the default path until the contract works end to end. Freeze the contract with each revision, preserve existing callback shapes for older revisions and test mixed Matches. Keep Structured orders, the 0–15 signal, the Awareness Grid, Stone cover and the existing limits on communication. Explicitly document the new information a Soldier receives.

### 1 · Supply the clock and Round order

Today a Commander can spend a scarce signal telling a Soldier that contraction is due. A Soldier selected by automatic fill may receive no objective at all.

- Give SoldierBrain `phaseNumber`, `roundNumber`, inclusive `boardBounds`, `cyclesRemaining` and `contractsAfterRound`. Count the current Cycle, so indices 0 and 11 give 12 and 1. Round 4 signals scheduled contraction. Elimination or Match end can still cut play short.
- Give the Commander `activeSoldiers`, `activeEnemies`, `requiredActivations` and `activationSchedule`. Keep `activationCount` as the Round quota. Derive the required count from the smaller of quota and friendly ACTIVE count. Include pinned Soldiers. Reuse the engine’s snake order with team-relative slot numbers only. Enemy selections and future survival remain unknown.
- For example, in Round 3 with initiative, three friendly and two enemy ACTIVE Soldiers, the opening order is **you 1 → enemy 1 → enemy 2 → you 2 → you 3**. Later Cycles skip closed slots.

**Pass when** both seats see correct bounds before and after contraction, an automatically filled Soldier sees the same clock without an objective, and predicted slots match engine order under both initiatives, unequal counts and later eliminations. Verify the existing ascending-number fill and violation behavior.

### 2 · Give the Soldier factual feedback and short-lived memory

An unchanged position can hide a successful Advance followed by displacement. A changed position can hide a blocked MOVE followed by a Push.

- Add `input.lastAction` for this Soldier’s previous resolved Action in this Activation. Start at `null`. Capture the attempted Action and its immediate result at resolution, before other slots act. Distinguish a blocked MOVE, an Advance with or without a successful Push, and a turn or explicit WAIT. Expose only the Soldier’s own result. Exclude hidden blockers, identities, intervening enemy Actions and inferred motives.
- Keep `self.lastSuccessfulMoveDirection` and `hasAdvancedThisActivation` authoritative for their existing purposes. Displacement by another Soldier earns no Advance. A successful Push that moves the actor into the square does.
- Add private `activationMemory` per selected Soldier. Start at `null`, persist across interleaved Cycles and discard on every slot closure, including elimination or Match end. Under the proposed convention, omission keeps the value, an explicit JSON value replaces it and `null` clears it. Preserve `false`, `0` and `""`. Keep existing SoldierMemory semantics and its full 2 KiB when temporary memory is unused. Enforce a combined 2 KiB budget when used. Leave StrategyMemory at 32 KiB.

**Pass when** interleaving and displacement cannot falsify feedback, another Soldier or later Activation cannot inherit it or temporary memory, and invalid or oversized returns follow existing violation handling. Test exact size boundaries, skipped slots and early closure. Verify private inspection agrees with the callback, raw memory remains opt-in and old recordings never acquire guessed facts.

### 3 · Make simple intent easy to express

- Accept `{ type: "WAIT" }` as shorthand for TURN to the current facing. Prefer lowering it in trusted code after validation. It consumes a Cycle, preserves facing and move history, earns no Advance and leaves Backstab checks and no-Advance cleanup intact. Retain explicit intent where recorded privately. A historical same-facing TURN provides no evidence of explicit WAIT.
- Offer small, optional, pure helpers for Manhattan `distance`, `opposite`, `step`, `behind`, `distanceToEdge` and relative `cellAt(dx, dy)`. Define signs, origin, edge distances and off-grid behavior. Keep unseen `UNKNOWN`, outside the 5×5 window and known terrain distinct. Use existing safe language facilities or editable snippets. Avoid new host calls or arbitrary imports. Leave pathfinding, safety assessment and target ranking to the author.

**Pass when** equivalent WAIT and TURN programs produce the same game state and timing, including a final Cycle without Advance, a reversal attempt after waiting and a Backstab boundary. Check helpers from both seats on asymmetric positions, at contracted edges and behind cover. Confirm a Strategy can still use the raw interface alone.

### 4 · Keep tested candidates available by name

In [Astra vs Sol](v3.0.5-lens.md#what-the-authors-chose), both authors edited after their last practice on day two. On day three both submitted the versions they had tested. The tools should make that distinction visible before locking an entry.

- Let an owner name accepted immutable revisions, practice a chosen one, revisit an earlier one and select it for fielding by ID without copying or resubmitting source. Labels are private conveniences. Renaming or reusing one cannot rewrite trial history. Distinguish a draft, an accepted candidate, the current selection and a locked entry.
- Show whether the exact selected revision was tested, which starts it played and whether the draft has changed since. Distinguish identical source under another ID from the actual tested revision. Reuse existing comparison rules for the exact opponent revision, arena, physical side, initial initiative, seed, settings and coordinate modes. Offer to repeat those conditions within existing permissions and budgets. Flag mismatches or missing evidence.
- Cover Workshop and Coach trials, general MCP, league status, seat CLI and restricted MCP. Preserve direct submission, explicit owner choice, mirror and self-play identity, deadlines, required reviews, `keepPrevious`, carry-forward and lock behavior. Keep four discretionary starts per league turn. Never auto-field a practice winner or expose a rival’s private revision.

**Pass when** an author names A, practices A, tests B under the same conditions, reconnects, reselects A and fields the exact tested ID without another compilation or practice start. Verify the actual Match uses A. Repeat with an edited draft, a renamed label, an unmatched opponent, a forbidden seat, a missed review, an expired deadline and a locked entry. Verify selection and practice failures preserve the prior valid entry.

## Verification and handoff

- Start from the current local settings and callback schemas in `packages/spec`, input builders and slot lifecycle in `packages/engine`, and the isolated runtimes. Follow each changed field through validation, supported TypeScript, Python, Rust and Zig paths, private inspection, author guides, training material and generated league packets. Preserve each surface’s existing language restrictions.
- Use small deterministic fixtures and isolated local services. Exercise one end-to-end author journey in the browser and its agent equivalent, with access denials. Check changed layouts on desktop and a phone-sized viewport. Inspect public replay, exports and logs for private data. For Match or replay changes verify canonical starts, terrain and bounds, an unclipped opening board and deterministic Chronicle reconstruction.
- Run focused tests per step, then `pnpm check:product`, `pnpm league:test` and relevant runtime, service, Go parity and browser checks. Record actual results and any unavailable paths. Keep live seasons, saved Strategies and existing services untouched.
- Update this checklist and the shared handoff when safe. Commit implementation, tests and current player-facing guidance together. Finish with a short before-and-after example showing what an author can now omit and which tactical decision remains theirs.

## Deferred experiment · Observable movement classifications

**Off by default. Outside all four steps.** Revisit only on a separate request after trying the simpler interface. The question is whether authors still spend time reconstructing movement rules or whether labels would steer their tactics.

If requested, try an opt-in helper on a few fixed positions. Derive descriptions such as `OPEN`, `BLOCKED`, `POSSIBLE_PUSH`, `IMMEDIATE_REVERSAL`, `WOULD_FALL` and `UNKNOWN` solely from the current Soldier-visible input. Walking off the board differs from a blocked MOVE. Preserve risky choices and authoritative engine resolution. Never rank, hide or recommend directions. Identical observations with different hidden boards must produce identical descriptions. Keep the experiment separate from the default callback and stop if it leaks information or prescribes play.
