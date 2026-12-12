# Product status and next steps

No milestone is active. The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## 1. Improve the local Strategy loop

The [Workshop](../README.md#compare-strategy-revisions) runs single Matches, four-position rematches and 20-Match series on Smoke. Compare complete runs under matching conditions. In replay, examine the first change and final loss of ACTIVE Soldiers. Practice remains unranked. Hosted execution still requires its [runtime proof](../docs/verification.md).

## 2. Measure balance separately

The [offline pilot](research/SUMMARY.md#defensive-play) found a disadvantage for always favoring distance. Next, give both variants the same response to adjacent enemies and vary distance preference only before contact. Include an independent defense that protects its rear and avoids the contracting edge. Retain both arenas and all four starts. Keep rules unchanged and the league closed.

## 3. Prepare a playable alpha

After the local loop is useful, verify hosted isolation and account ownership before enabling asynchronous challenges. Keep Strategy source private and share only verified public replays.

## Routine verification

[Product CI](../.github/workflows/ci.yml) covers static checks, package tests, PostgreSQL integration, Go practice Matches and browser fixtures. Use a full checkout with tags. [Private research checks](../.github/workflows/research.yml) run separately on demand. See [development checks](../README.md#development-checks).
