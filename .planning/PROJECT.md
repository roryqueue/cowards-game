# Coward’s Game

[v4.0.1 · Cinematic reactions](../docs/replay-art.md#cinematic-reactions) adds three spectator effects to web playback and new offline viewers. The v4.0.0 rules, engine, recordings and results stay unchanged.

[v4.0.0 · Candidate A](../CowardsGameSpec_CycleInterleaved_v1.4.md) uses straight alternating Cycles, legal returns and simultaneous removal. The [Cinematic sweep](../docs/replay-art.md) shows uncredited selections leaving together.

[v3.0.12 · The Last Chance](../docs/replay-art.md#the-last-chance) shows the Advance requirement in Arcade and newly exported league and study replays.

[v3.0.11 · Frictionless Strategy authoring](../docs/model-league.md#frictionless-strategy-authoring) gives restricted league authors compact session reads, public event ranges, exact practice repeats and paired private callback evaluations.

[v3.0.10 · Cinematic replay](../docs/local-alpha.md#watch-a-match) follows every board change and keeps the full Chronicle timeline available for inspection. [Offline viewers](../docs/model-league.md#offline-replays) run from an HTML file.

[v3.0.9 · Practice review](../docs/local-alpha.md#private-diagnostics) connects matched decisions to replay and recorded Soldier inputs to the playground. [Model League](../docs/model-league.md#team-sprites) uses model-designed sprites for new seasons.

[v3.0.8 · Starting examples](practice-tools.md#session-5) adds an optional skeleton and four runnable examples in each supported language.

[v3.0.7 · Strategy playground](practice-tools.md#session-4) runs one private callback on a hypothetical position.

[v3.0.6 · Strategy authoring](strategy-authoring.md) · Local author-v1 supplies a clock, schedule, own Action results, temporary memory and WAIT. Practice and field a named private revision by ID.

[Player perspectives](player-perspectives.md) · New local Strategies face UP in either position. Replay supports Spectator and either team. Existing recordings and unmarked revisions keep their coordinates. Local only, unreleased.

[v3.0.5](practice-tools.md#session-3) adds public replay search, private practice counts and matched decision and board comparisons.

[v3.0.4](practice-tools.md#session-2) adds an owner-only Activation inspector to local solo and league practice.

[v3.0.3](practice-tools.md#session-1) adds independent side and initiative choices, personal opponents and mirrors to solo practice.

[v3.0.2](../CowardsGameSpec_CycleInterleaved_v1.4.md#match-memory) gives both callbacks a fixed `startingSide` and starts each Match with independent null memory for each player and Soldier.

Two players field immutable Strategy Revisions and watch their Soldiers compete on a shrinking board. [Coaches](../docs/local-alpha.md#coach-your-team) can tune a trained example, review a pasted proposal or program directly. The core loop is to edit, submit, run a MatchSet, inspect the Chronicle and improve the next revision. A Match accepts no human commands or live model inference.

[v3.0.1](../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection) requires the full Round quota or all remaining ACTIVE Soldiers. New local Strategies start with [Structured orders and Stone cover](../CowardsGameSpec_LocalPlay_v2.0.md). The [local alpha](../docs/local-alpha.md) runs single Matches, practice series, exhibitions and round robins. A competition holds two to six accounts. Each pair plays four Matches on the chosen arena. This development stack has no counted authority.

The local [Model League](../docs/model-league.md) coordinates three matchdays with an optional continuation to six through the same unranked competition service. Separate author sessions can revise after each released day. [Pilot results](v3.0.md#six-day-result) distinguish league points from play against opening-day rivals.

## Where to work

- `packages/spec` owns shared contracts, versions, schemas and fixtures. Other packages may import the spec. The spec must remain independent of them.
- `packages/engine` resolves the rules. `packages/replay` reconstructs and projects the Chronicle.
- [`apps/mcp`](../docs/mcp.md) connects local stdio clients to the signed-in friends server. It uses the same Workshop, queue and privacy rules as browser play. Agents can submit [team sprites](v2.9.md) for Arcade. Players select them in Account or Competitions.
- `apps/web` presents the Workshop, results and replay. `apps/go-backend` owns live Match orchestration. `apps/runtime-service` coordinates isolated Strategy execution. The TypeScript Match worker is retired.
- `packages/strategy-lab` and the Strategy oracle packages are private research tools. Keep them separate from the product.

Start with the [README](../README.md) for local commands, [requirements](REQUIREMENTS.md) for invariants and [state](STATE.md) for the latest handoff. The [roadmap](ROADMAP.md) lists proposed work. Historical instructions in retained test inputs do not authorize new work.
