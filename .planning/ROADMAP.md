# Product status and next steps

No milestone is active. The [v1.38 closeout](STATE.md) supersedes old continuation plans.

## 1. Local Workshop and replay

Use [local practice](../README.md#run-a-local-match) for one unranked TypeScript Match. The [service suite](../apps/web/e2e/workshop-to-replay.spec.ts) covers editing, revision locking, the Go queue, Docker execution, the canonical start, public replay privacy and a Strategy exception. The retired worker endpoint stays closed. Production execution still requires its separate [runtime proof](../docs/verification.md).

## 2. Routine verification

[Product CI](../.github/workflows/ci.yml) covers static checks, package tests, PostgreSQL integration, Go practice Matches and browser fixtures. Use a full checkout with tags. [Private research checks](../.github/workflows/research.yml) run separately on demand. See [development checks](../README.md#development-checks).

## 3. Test contact comprehension with players

The browser playtest exposed two issues. The editor showed a bundled validation result before checking the draft, and a Backstab replaced the victim’s facing arrow with STONE before the viewer could inspect it. Local practice now offers a contact example and clears the selected revision after edits. Replay can show the previous position for the first Advance, Push and Backstab.

Next, give a new player [Vanguard Pressure against Reckless](../README.md#run-a-local-match). Before showing each result, ask which Soldier gets the Advance and which rear square is exposed. Check whether the player can explain the result on a second position without help. The browser run verified the controls. Human comprehension and balance remain open questions.
