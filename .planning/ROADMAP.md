# Proposed next steps

No milestone is active. The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## 1. Local Workshop and replay

Use [local practice](../README.md#run-a-local-match) for one unranked TypeScript Match. The [service suite](../apps/web/e2e/workshop-to-replay.spec.ts) covers editing, revision locking, the Go queue, Docker execution, the canonical start, public replay privacy and a Strategy exception. The retired worker endpoint stays closed. Production execution still requires its separate [runtime proof](../docs/verification.md).

## 2. Make routine verification reliable

Restore the missing historical replay commit and make the fixture owner explicit in the smoke command. Preserve the negative ownership cases. Resolve the [planner cleanup failure and league import checks](STATE.md#verification-on-december-12) before reviewing the slow lab tests and formatting backlog. Keep routine product checks distinct from historical experiments that depend on specific commits or local files.

## 3. Test whether players understand contact

Use the [walkthrough](../README.md) and existing private recordings to find where players lose track of facing, Advance and Backstab. Prioritize the first confusing moment in the Workshop or viewer. A fresh league or balance experiment would need a separate decision, a narrow question and a bounded protocol.
