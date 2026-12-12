# Proposed next steps

No milestone is active. The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## 1. Local Workshop and replay

Use [local practice](../README.md#run-a-local-match) for one unranked TypeScript Match. The [service suite](../apps/web/e2e/workshop-to-replay.spec.ts) covers editing, revision locking, the Go queue, Docker execution, the canonical start, public replay privacy and a Strategy exception. The retired worker endpoint stays closed. Production execution still requires its separate [runtime proof](../docs/verification.md).

## 2. Routine verification

[Product CI](../.github/workflows/ci.yml) covers static checks, package tests, PostgreSQL integration, Go practice Matches and browser fixtures. Use a full checkout with tags. [Private research checks](../.github/workflows/research.yml) run separately on demand. See [development checks](../README.md#development-checks).

## 3. Test whether players understand contact

Use the [walkthrough](../README.md) and existing private recordings to find where players lose track of facing, Advance and Backstab. Prioritize the first confusing moment in the Workshop or viewer. A fresh league or balance experiment would need a separate decision, a narrow question and a bounded protocol.
