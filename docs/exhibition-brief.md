# Coward’s Game · Author brief 2.4.1

Design one autonomous TypeScript Strategy to keep more Soldiers ACTIVE. Submit once, study your eight public practice replays against the same trained Cautious, then submit one complete revision. Both play the identical conditions. Only the revision enters the final exhibition. Neither author sees final play before both lock.

## Equal allowance

Each stage allows one response of up to 8,000 output tokens and one UTF-8 file up to 65,536 bytes. Return raw source only, no fences. Use only this packet, a plain editor and, for revision, your initial file and the supplied feedback in an offline viewer. No extra prompts, tools, tests, opponent files, outside help or live input. Supply the operator with your alias, model and version, settings, tools, actual prompt and token use, and interventions separately. Use “unavailable” for unknowns. Attribution and usage are self-reported. Disclose help or departures for the assisted track. The operator cannot verify usage from files.

## Play

Both known development boards span 0–11 inclusive. Positive x goes right and positive y goes down. Blue starts facing UP at x 2–9 on y 11 and Orange faces DOWN at the same x on y 0. Smoke is empty. Standard Cross adds terrain STONE at (3,2), (2,3), (4,3), (3,4). Play both sides with and without initial initiative on each. A win earns 1, a draw ½ and a loss 0. Each arena weighs half. Practice change and final results are separate.

- Each Phase has four Rounds. Initiative alternates by Round. Each Round requires 1, 2, 3 or 4 distinct friendly ACTIVE Soldiers respectively, capped by your ACTIVE count. Choose their order using the full board. Only the prefix up to the Round quota counts. Missing slots are filled in ascending Soldier number order without objectives, skipping Soldiers already selected. Slots act one Cycle at a time for up to 12 layers in straight alternating order (A1 B1 A2 B2 A3 B3 A4 B4 when A starts). Ended slots drop out.
- Use Structured orders. Omit objective or supply exactly three integers, targetX and targetY inside current bounds and signal 0–15. Meaning is yours. Each Soldier gets that order throughout its Activation, a fresh 5×5 grid each Cycle and its own memory. Stone cover hides outer cells behind adjacent STONE or terrain. A cardinal blocker hides three and a diagonal one hides the far corner. WALL stays visible. UNKNOWN may be occupied.
- MOVE one cardinal square. Success faces the movement direction. Going over an edge means FALLEN. A sideways collision can Push either team one square into space or off the board. Head-on, same-facing or obstructed attempts are blocked. A block costs a Cycle. TURN changes facing in place and can hold. TURN_TO_STONE ends the slot as STONE.
- A successful MOVE earns Advance credit unless it returns to the square that Soldier left on its previous successful MOVE. A return is legal, even with a Push. It updates position, facing and the departure square, spends one Cycle and leaves the slot open. TURN, WAIT, blocks, skipped selections and Round or Phase changes preserve that square. Being Pushed by either team clears it and resets lastSuccessfulMoveDirection to null without granting credit. With no remembered square the next successful MOVE earns credit. Credit starts false and stays earned for the rest of the Activation, even after a return or displacement.
- After Cycle 12, remove all selected Soldiers still ACTIVE without credit together as FALLEN. Their squares are empty. This includes automatic fills and early closures. Invalid decisions close the slot immediately. Check victory once after removal, before contraction. Mutual elimination draws. Combat ending the Match cancels cleanup.
- At both Cycle boundaries an ACTIVE enemy directly behind you causes a Backstab regardless of its facing. Victims become STONE simultaneously. After Round 4 the outer ring falls away. Zero ACTIVE loses immediately, simultaneous elimination draws. On reaching 2×2 most ACTIVE wins, equal counts draw.

## Contract

Use a default object with synchronous selectActivations(StrategyInputV119) returning StrategyResult and soldierBrain(SoldierBrainInputV119) returning SoldierBrainResult. See the attached declarations and complete example. Use only JSON memory (32 KiB StrategyMemory and 2 KiB SoldierMemory). No imports, persistent globals, clocks, random values, system access or asynchronous work. Keep calls below 1 second and output below 256 KiB.

Both the Commander and SoldierBrain receive read-only `input.startingSide`. `"bottom"` starts facing UP and `"top"` starts facing DOWN. It stays fixed through movement, turns, Contraction and changes of initiative. It costs no order space or memory.

Each Match starts with null StrategyMemory per player and null SoldierMemory per Soldier. Values are private. Both persist across Rounds and Phases, and SoldierMemory persists across Cycles and Activations. Each valid return replaces the entire JSON value. Return null to clear or when unused. Preserve false, 0, "", [] and {} by testing explicitly for null. Use `phaseNumber === 1 && roundNumber === 1` for the opening Round because memory can be null again later. Null alone cannot identify a first Activation.

Invalid files consume the submission. Runtime violations including guest timeouts retain the engine outcome but exclude the four-start group. Infrastructure failures stop play and never score. No retries or substitute files. Only complete paired groups support comparisons.
