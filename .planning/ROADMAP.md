# Product status and next steps

[v1.40](v1.40.md) builds on the [v1.39 local alpha](v1.39.md). The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## v1.43 comparison

Use the [v1.42 reproduction steps](v1.42.md) to vary visibility independently of orders. Compare choices at matched opportunities and check whether a sidestep actually reveals useful information. Keep human preference separate from automated results.

## v2.0 order format

Plan to make [Structured orders](v1.41.md) the default for new Strategies in v2.0. Preserve JSON for existing revisions, historical replay and comparison. The next competitive test should compare direct orders and deliberate encoding using the same strong tactical policy against opponents that can adapt.

## 1. Test the first two revisions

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
