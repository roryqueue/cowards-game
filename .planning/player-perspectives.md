# Player perspectives · local implementation

December 16, 2026. Local and unranked. [Player guide](../docs/local-alpha.md#choose-your-starting-side) · [Strategy contract](../CowardsGameSpec_LocalPlay_v2.0.md#starting-side) · [MCP](../docs/mcp.md) · [League](../docs/model-league.md)

## Coordinate contract

- New Workshop and Coach starters, MCP starter responses and newly prepared league seasons use `relative-v1`. Both callbacks receive `startingSide: "bottom"`. The physical startingSide on practice requests and results still identifies Position A (bottom, Blue) or Position B (top, Orange). Both positions can act first or second.
- A local revision freezes the mode in its full immutable ID. The optional `relative-v1:` segment precedes the order and cover modifiers. Missing means `global-v1` for old IDs, raw source submissions, recovered drafts and season state. Keep the full revision ID in comparisons and rematches. Changing modes requires a new copy. Review any direction inversions first. The isolated compiler can reuse identical source and language artifacts. Opening validation runs separately for relative submissions. Presets retain their frozen global programs. Both players must agree on order format and visibility.
- The [shared half-turn](../packages/spec/src/perspective.ts) uses opening extents, including after Contraction. The [unranked boundary](../packages/engine/src/unranked-match.ts) selects the frame by the owning player and frozen revision. Position A is identity. Position B turns both axes for a relative program. IDs, selection order, automatic fills, seed and initiative stay fixed. The adapter validates output in program coordinates. Only typed targets and directed Actions cross back to shared coordinates. A typed order returns to the same frame on delivery. JSON objectives and both memories are opaque.
- The kernel emits one canonical Chronicle. Rendering and inspection read projected copies after reconstruction. Public replay defaults to Spectator. Use `?sequence=9&view=top&soldier=top-soldier-1` to focus a player camera. `bottom` and `spectator` share axes. Workshop replay links use `view=player` and evidence links use `view=program`. For global programs Spectator shows recorded directions. Owner evidence is authorized from account history or a league slot. Neither the query string nor a matching revision in a mirror confers access.
- Public replay tools accept `perspective` and return the selected frame. Direction filters cover Advances and turns. Practice diagnostics and private inspection report the program frame and physical start independently. League follow-ups use an available public resolution to focus the same Soldier and event. The offline arena and exhibition viewer accepts `#game-key@sequence@top`.

## Worked trace

Reproduce with TypeScript Scout, Structured orders, Stone cover, Standard Cross, Position B, Act first, Cautious. The same Soldier is selected in all three cameras.

| Event | Shared board and Blue | Orange program and review |
| --- | --- | --- |
| Opening | Orange 1 at (2,0), facing DOWN. Terrain at (3,2). | Orange 1 at (9,11), facing UP. Terrain at (8,9). |
| Cycle start #6 | The observer is `top-soldier-1`. | Awareness Grid cell 12 is (9,11). |
| Action #8 | MOVE DOWN | MOVE UP |
| Advance #9 | (2,1), facing DOWN | (9,10), facing UP |

The same transform sends MOVE RIGHT to LEFT. The reference test sends Structured target (2,7) with signal 0 through (9,4) and back. A coordinate-shaped JSON value remains unchanged. A filled slot receives no objective. No private recordings or account credentials are needed in Git.

## Verification

- `pnpm check:product` passed all 44 tasks with 19 existing report-only imports, zero strict or ownership offenses and zero worker retirement findings. `pnpm league:test` passed 22 tests.
- Vitest passed 662 checks across 71 files for engine, historical integrity, replay, Workshop, API, persistence and MCP. A separate 25-check run covered series, ownership, local Workshop and MCP, with some overlap. Test discovery excluded unrelated checkouts in `.strategy-lab`.
- The [reference tests](../packages/engine/src/perspective.test.ts) compared canonical events, Soldiers and outcomes across the six order and visibility settings. The [isolated matrix](../scripts/local-matrix.test.ts) ran 16 paired Scout Matches covering TypeScript, Python, Rust and Zig from both positions with each initiative on each arena, an exact repeat and six mixed-mode Matches. The separate runtime and isolation run passed 215 tests including mirror and preset openings, hostile output, limits, timeout and infrastructure failures. The Go backend suite and focused localworkshop tests passed on disposable Postgres.
- The general MCP journey completed two solo Matches and a mixed-mode four-Match exhibition. A scripted restricted MCP and seat CLI fixture verified owner and rival access, all three views and four suggested calls. No live model tournament ran.
- Eleven distinct compiled Chromium journeys passed across focused runs, including submission, MatchSet execution, an unmarked personal opponent, rematch, private inspection, series, Coach comparison, search and sharing. Pixel checks covered all 24 combinations of two arenas, two renderers, three views and two viewport sizes. The checks caught stale Arcade terrain on rotation. Its texture key now includes displayed terrain. Desktop and 390 × 844 phone emulation also exercised playback, mid-Match switching and Contraction. An offline viewer was exercised with 316 public frames from an existing recording.
- Validation used disposable accounts and separate loopback services. Phone coverage is emulation. This work contains no user study, arena promotion, release, or separate Strategy playground.
