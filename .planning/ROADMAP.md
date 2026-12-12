# Proposed next steps

No milestone is active. The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## 1. Restore the live Workshop to replay check

The [service test](../apps/web/e2e/workshop-to-replay.spec.ts) expects HTTP 200 from a [retired endpoint](../apps/web/app/api/test-support/run-worker-once/route.ts) that always returns 404. The [CI service job](../.github/workflows/ci.yml) also runs [preflight](../scripts/preflight.ts) without the required Go URL and internal token.

Use a CI image supported by the pinned Playwright version so the browser jobs can start. Start PostgreSQL, Redis, the configured runtime service and the live Go backend before preflight. Route the test through Go-owned execution. Keep the retired endpoint closed. Align local startup, sample environment settings and CI. Verify from a clean checkout that a player can edit, submit a revision, create a MatchSet, execute and replay it with a plausible full board and private fields withheld.

## 2. Make routine verification reliable

Restore the missing historical replay commit and make the fixture owner explicit in the smoke command. Preserve the negative ownership cases. Resolve the [planner cleanup failure and league import checks](STATE.md#verification-on-december-12) before reviewing the slow lab tests and formatting backlog. Keep routine product checks distinct from historical experiments that depend on specific commits or local files.

## 3. Test whether players understand contact

Use the [walkthrough](../README.md) and existing private recordings to find where players lose track of facing, Advance and Backstab. Prioritize the first confusing moment in the Workshop or viewer. A fresh league or balance experiment would need a separate decision, a narrow question and a bounded protocol.
