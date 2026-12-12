# Product status and next steps

No milestone is active. The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## 1. Improve the local Strategy loop

The [Workshop](../README.md#compare-strategy-revisions) now runs single Matches and 20-Match practice series on Smoke. Five opponents each play both sides and both initiative orders. Compare two complete series, inspect a changed position in public replay, edit and repeat. Local practice remains unranked. The production execution path still requires its [runtime proof](../docs/verification.md).

The next useful improvement is a quick rematch of one opponent’s four positions. A full series can take several minutes. Keep partial trials separate from full comparisons. For replay analysis, distinguish the first adverse event from what ultimately decided the Match.

## 2. Measure balance separately

Fixed-roster practice can suggest hypotheses. It cannot establish a ranking or justify a rule change. A controlled study needs independent Strategies, both active arenas, all side and initiative conditions, and explicit treatment of missing observations. Do not resume the closed league.

## 3. Prepare a playable alpha

After the local loop is useful, verify hosted isolation and account ownership before enabling asynchronous challenges. Keep Strategy source private and share only verified public replays.

## Routine verification

[Product CI](../.github/workflows/ci.yml) covers static checks, package tests, PostgreSQL integration, Go practice Matches and browser fixtures. Use a full checkout with tags. [Private research checks](../.github/workflows/research.yml) run separately on demand. See [development checks](../README.md#development-checks).
