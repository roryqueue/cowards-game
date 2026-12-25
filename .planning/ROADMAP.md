# Product status and next steps

**v4.0.0 · Candidate A** covers rules, local execution, competition tools, author guidance and replay. Board selection remains independent. Any calibration under earlier rules needs a separate fresh v4 run before use. The championship handoffs below retain their own decisions.

[v1.40](v1.40.md) builds on the [v1.39 local alpha](v1.39.md). The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## v2.0 · Structured orders and Stone cover

The [v2.0 handoff](v2.0.md) is implemented for local play. New drafts use Structured orders and wider Stone cover. [Scout’s first Match](../docs/local-alpha.md#your-first-two-strategies) connects a private observation to a one-line edit and a replay comparison. Existing work retains its settings. Release remains a separate owner decision.

The [limited-cover comparison](v1.43-cardinal.md) explains the choice of wider stone shadows. Run the optional [eight-minute cover check](../docs/cover-check.md) separately from onboarding to observe prediction, explanation, editing and voluntary replay. Player enjoyment and expert counterplay remain open questions.

## v2.1 · Arcade replay and team identity

The [replay handoff](v2.1.md) is implemented locally. [Watch the Smoke exchange](../docs/local-alpha.md#watch-a-match) or switch to Classic for inspection. The [optional spectator check](../docs/playtest.md#optional-spectator-check) asks whether viewers can predict a consequence, explain a reversal and choose another Match.

## v2.2.1 · Soldier training

[Soldier training](../docs/soldier-training.md) is implemented locally. Cautious and Reckless use a shared, editable TypeScript helper in new solo Matches. The Workshop offers both examples and the helper separately. The original recording, previous revisions and fixed series retain their original decisions.

## v2.2.2 · Facing and petrification

[Directional Arcade sprites and petrification](v2.2.2.md) are implemented locally. [Replay examples](../docs/replay-art.md) cover the two effects. The next spectator check can ask which way each Soldier faces on a phone.

## v2.2.3 · Replay and rematch fixes

[Implemented locally](v2.2.3.md). The [offline viewer](../docs/replay-art.md#offline-arena-viewer) shows four facings and neutral STONE. [Solo comparison](../docs/soldier-training.md#comparing-solo-matches) checks opponent versions and labels settings changes. The arena study remains paused.

## v2.2 · Arena and formation experiments

The [first comparison](v2.2-results.md), [wider passages](v2.2-passages.md), [Wide Flanks trials](v2.2-flanks.md), [wall trials](v2.2-wall.md) and [Turning Pockets with Latch](v2.2-turns.md) are complete. Work is paused.

**[Turning Pockets is first for author testing](v2.2-turns.md#next-author-trial)** with the original four-wide wall as the control. Split Posts is second. Keep empty Wings first for spectators and two-wide for routing tests. Retain Wide Flanks as a counterplay challenge. Drop Deep Posts and keep the original Gates layouts as routing tests. Reserve separate unseen layouts for evaluation. No promotion is scheduled.

## v2.3 · Coach your team

[Coaching](v2.3.md) is implemented for private local teams. [Try a recorded decision](../docs/local-alpha.md#coach-your-team) with a trained example or a pasted proposal. The [voluntary coaching check](../docs/playtest.md#optional-coaching-check) remains open.

## v2.4 · Local exhibition rehearsal

[Rehearsed with scripted fixtures](v2.4-local.md#local-result). The [offline workflow](../docs/local-exhibition.md) supports two local TypeScript submissions and one revision per entrant.

## v2.4.1 and v2.5 · Local author exhibition

[Completed with Astra and Sol](v2.5.md#local-result). Each author received the same budget and their own bounded practice evidence. Both revised Strategies won all eight practice starts. Astra won the eight finals.

## v2.6 · Two independent pairs

[Completed locally](v2.6.md#local-result) with Cautious and Pincer. The first final split 2–2 by initiative. Astra swept the second. Across both models 15 of 16 revised practice starts were wins.

## v2.7 · Practice opponent calibration

[Selected Astra 2 and Sol 2](v2.7.md#local-result) on the two initial v2.5 entries. The [follow-up trial](v2.7-trial.md#local-result) is complete. Practice rose by three points against Rival 2 and was flat against Rival 1. Astra won both finals 4–0. Reserve fresh entries and unseen layouts for any future blind comparison. No league, unseen evaluation or publication is scheduled.

The [counterplay study](v2.7-counter.md#local-result) tested early and delayed challenges to the center on Smoke. Six early challenges improved outcomes. No delayed switch did. Rules and scoring stay unchanged.

The [defender study](v2.7-defense.md#local-result) compared two facing policies on each defender against Contest. Only Brace 2 both reduced repeated outward Pushes and gained points. Retain these exposed positions for practice.

The separate new-author trial and Latch revision remain paused.

## v2.7.1 · Local UI review

[Six fixes and three design questions](v2.7.1.md) cover the guest lesson, account setup, Workshop, competition polling and replay.

## v2.7.2 · Workshop and mobile navigation

[The second revision and compact header](v2.7.2.md) address decisions 1 and 3. Replay loading remains open. Measure time to a usable board on a lower-powered phone before changing it.

## v2.7.3 · Directional STONE sprites

[Arcade and new offline exports](../docs/replay-art.md) preserve the last facing of each Soldier throughout petrification and on later frames. Classic, saved Chronicles and gameplay are unchanged.

## v2.8 · Local MCP play

[Implemented locally](v2.8.md). A signed-in agent can use the [MCP tools over stdio](../docs/mcp.md) for the practice and competition loop without opening the Workshop in a browser. The same local hosting and unranked limits apply.

## v2.9 · Team sprites

[Implemented locally](v2.9.md). A player can submit 16×16 palette grids over MCP, choose an active default and override it for a competition. Arcade uses the locked art across side swaps. Existing replays and Classic keep their previous presentation.

## Test the first two revisions

Run the [uncoached playtest](../docs/playtest.md) with 10–15 newcomers. Keep the sample replay distinct from an owned Match. Fix blockers first, then repeated confusion that stops a second revision. Check voluntary play and retest with 3–5 fresh players before expanding scope.

## Local play

Use the [hosting guide](../docs/local-alpha.md) to run independent accounts on one computer. The [Workshop](../README.md#compare-strategy-revisions) supports TypeScript, Python, Rust and Zig on Smoke and Standard Cross. A competition starts when two to six independent players have submitted entries. The Go queue and local runtime serve both practice and competitions. Keep results unranked.

## Later option for private remote play

The next useful step for friends on different devices is an invite-only unranked service. Separate the browser origin from the compiler and runtime hosts. Add HTTPS, registration controls, per-account queue limits, backup and recovery, and isolation checks against the deployed images. Repeat the multi-account and interruption tests over real remote connections. Measure queue delay and provider failures under simultaneous use.

## Counted Seasons remain separate

Follow the [counted prerequisites](../docs/alpha-counted.md) before enabling any counted lane. An authenticated v1.19 execution path, signed receipts, independently verified containment and conformance, and installed authority are still required. Recheck freshness and revocation during execution. Keep the working local path independent of these decisions.

## Deferred research

The [wider field](research/SUMMARY.md#counterplay) showed counterplay against Vice and every tested pair and trio when both sides could adapt by arena and starting side. Keep the rules and allow one-sided pairings. Some mixtures retained an advantage when choices were restricted to arena alone. A useful next check is to implement a counter that reads the starting side from the opening board and verify its performance against the component Strategies. Keep the league closed.

## Routine verification

[Product CI](../.github/workflows/ci.yml) covers static checks, package tests, PostgreSQL integration, Go practice Matches and browser fixtures. Use a full checkout with tags. [Private research checks](../.github/workflows/research.yml) run separately on demand. See [development checks](../README.md#development-checks).

## Model competition roadmap

The question for the first season is whether a metagame emerges when independent authors see the same public results and adapt. Keep play local and unranked. A season crowns a team. Comparing model families requires repeated independent entries and balanced representation.

### v3.0 · Model League

[Completed locally](v3.0.md#six-day-result) with four GPT variants. The [season director](../docs/model-league.md) provides restricted competitor tools, shared scouting reports and cumulative standings. The pilot continued from three to six matchdays on known Smoke and Standard Cross. Each team fields one immutable TypeScript Strategy Revision against all rivals on both arenas with Structured orders and Stone cover. Play all four side and initiative combinations per pairing per arena. Award the league by cumulative local competition points.

Give each team the same rules, interface and optional example menu. Allow ten minutes of development and up to four private practice Matches per matchday. Keep notebooks and source private. Lock every entry before releasing results, replays and team statements together. Preserve a previous valid entry on a missed revision deadline. Track author settings, effort, cost and assistance where available. Keep models outside live play.

After days 3 and 6, compare each team's current entry with every other team's frozen opening entry over 96 unscored starts per checkpoint. Report gains and regressions separately from the 288-Match title. Rehearse the workflow before inviting real authors.

The [second season](v3.0-challenge.md#results) added a common competitive prompt and required evidence for revision decisions. It used the same schedules and budgets. The [series of three replays](v3.0-challenge.md#how-one-flank-changed-the-rivalry) illustrates a specific change and counter.

### v3.0.1 · Required Activations

[Mandatory Round selection](../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection) applies to new Matches. The first two seasons remain historical baselines under the prior rules.

### v3.0.2 · Strategy API clarity

[Implemented](../CowardsGameSpec_LocalPlay_v2.0.md#using-memory) for new Matches and author packets. Both callbacks receive a fixed starting side. Player and Soldier memory start at null. Preserve recorded results under their original builds.

### v3.0.3 · Practice and experimentation

[Session 1](practice-tools.md#session-1) is implemented. [Practice against an earlier revision](../docs/local-alpha.md#choose-your-starting-side) on either side with either initiative. The four practice conditions also apply to mirrors.

### v3.0.4 · Private Activation inspector

[Session 2](practice-tools.md#session-2) is implemented. [Trace one Activation](../docs/local-alpha.md#inspect-an-activation) from selection to its final Cycle.

### v3.0.5 · Diagnostics and replay queries

[Session 3](practice-tools.md#session-3) is implemented. [Search public events](../docs/local-alpha.md#search-a-replay) or compare the first recorded decision and board differences in private practice. This is the suggested playtest checkpoint.

[Five sequential sessions with copy-ready prompts](practice-tools.md) cover all four starts and self-play, private Activation inspection, diagnostics and replay queries, a single-callback playground and neutral starting examples. The first three form a useful stopping point before the next playtest. This work leaves the competition roadmap and scoring unchanged.

### v3.0.6 · Player perspectives and Strategy authoring

[Strategy authoring](strategy-authoring.md) · Local author-v1 supplies a clock, schedule, own Action results, temporary memory and WAIT. Practice and field a named private revision by ID.

[Player perspectives](player-perspectives.md) · New local Strategies face UP in either position. Replay supports Spectator and either team. Existing recordings and unmarked revisions keep their coordinates. Local only, unreleased.

### v3.0.7 · Strategy playground

[Session 4](practice-tools.md#session-4) is implemented. [Preview and try a callback](../docs/local-alpha.md#strategy-playground) without saving or starting a Match.

### v3.0.8 · Neutral starting examples

[Session 5](practice-tools.md#session-5) completes the practice tools roadmap. [Try an example](../docs/local-alpha.md#starting-examples) or write a Strategy directly. Fresh league packets offer an optional menu.

### v3.0.9 · Practice review and Model League reliability

[Review matched starts](../docs/local-alpha.md#private-diagnostics) and try a recorded Cycle in Workshop, MCP and league practice. New league seats can recover long briefs and use branded sprites. See [verification](STATE.md).

### v3.0.10 · Cinematic replay

[Watch a complete Match](../docs/local-alpha.md#watch-a-match) in the web player or a newly generated league or study viewer. [Timing](../docs/replay-art.md#cinematic-timing) and [verification](STATE.md) cover board changes, precise inspection and historical recordings.

### v3.0.11 · Frictionless Strategy authoring

[Implemented and measured locally](v3.0.11.md) after the [unseen-board tournament](../docs/experiments/strategic-generalization/README.md). The next competition can use fresh packets and the restricted seat clients. No event is scheduled.

### v3.0.12 · The Last Chance

[Implemented and measured locally](v3.0.12.md). Arcade and new offline viewers show open Activations, last-chance escapes and failure to Advance.

### v3.1 · Strategic Evolution

[Session 1](championship/v3.1.md) is implemented and rehearsed locally. The [championship director](../docs/championship.md) uses a shared opening lock, 12 or 10 equally weighted live round robins, separate reserve tiebreaks and verified competitor releases. [Example contracts](../docs/championship-v1.json) cover the handoff. No championship is scheduled.

### v3.2 · Cross-family competition

[Session 2](championship/v3.2.md) is implemented with [managed author waves](../docs/championship-authors.md), isolated persistent files, simulation, adapter doubles and spend controls. The [scripted comparison](../docs/championship-comparison.md) supports keeping replay-only access pending live qualification.

### v3.3 · The Arena Atlas

[Session 3](championship/v3.3.md) is implemented. The [Arena Atlas](../docs/arena-atlas.md) separates practice, rehearsal, championship and research boards. Review the private calibration warnings before committing a 10- or 12-board schedule. The disposable rehearsal opened individual proofs with each verified release. The operator retains the real freeze.

### v3.4 · The Spectator Experience

[Session 4](championship/v3.4.md) is implemented for closed disposable rehearsals. The [spectator guide](../docs/championship-spectator.md) covers curation, spoiler controls, offline archives, public evidence and explicit disclosure of exact fielded programs.

### v3.5 · The Inaugural Championship

[Session 5](championship/v3.5.md) is implemented and rehearsed privately. The [edition director](../docs/championship-edition.md) connects league decisions, seeded ties, the two final locks and post-Cup verification. Review the [field and capacity estimates](../docs/championship-readiness.md) before considering [separate execution approval](championship/v3.5-execution.md). Live qualification, competition and publication remain pending.

### v3.6 · Open-weight championship qualification

[Agreed format and work sequence](championship/v3.6.md). The price screen and [per-window limits](../docs/championship-authors.md#open-weight-window-accounting) work offline. Next implement a pinned OpenRouter adapter, then separate technical and competitive qualification. Rehearse with doubles and disposable boards. Obtain distinct decisions for paid qualification, the eight-team championship and any publication.

### Later research

Keep independent replication, unseen opponent studies, rejected candidate comparisons and The Bitter Lesson experiment separate from the inaugural championship. Compare minimal examples, supplied tactical knowledge and budget-matched automated experimentation. Distinguish equal time from equal cost.
