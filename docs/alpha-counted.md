# Counted Trial Seasons after the local alpha

**v1.39 runs locally and remains unranked.** A local exhibition or round robin can produce a result and a replay. It supplies no evidence for counted standings. The local Go binary has no production evidence route. Local Season mutations return an unavailable response after applicable authorization checks.

## What the scheduling change does

The [web server](../apps/web/app/competitive/server.ts) checks administrator rights and passes a [Go evidence resolver](../packages/persistence/src/ladder-evidence.ts) to the [Season scheduler](../packages/persistence/src/ladder.ts). With sufficient entrants, the scheduler locks the Season and the installed publication head. It checks the production trust domain, receipt, source ledger, hashes and validity interval before making an internal request. Existing runs remain idempotent. The standard preset covers Smoke and Standard Cross, two seeds per arena, and all four side and initiative conditions per pair and seed.

Only the hosted [Go route](../apps/go-backend/ladder_evidence.go) accepts this request. It accepts the Season ID, immutable revision IDs and evaluation instant over an authenticated internal connection. The server resolves the deployed authority, checks the runtime ABI and registry, and uses the existing [Go evidence checks](../apps/go-backend/integrity_creation.go). It reads each active entrant's revision through its owner and verifies the source and provider binding. No caller can supply certificates through this endpoint.

The scheduler validates the returned entrant coverage against the installed publication, including both certificate references, lane identity, revocations, supersessions, disabled lanes and freshness. [MatchSet creation](../packages/persistence/src/matchset-service.ts) additionally requires the active semantic selection, a complete canonical matrix and reviewed per-revision v1.19 admission. Missing evidence rolls back scheduling. There is no fallback to a practice job.

## What still blocks counted activation

These are code and deployment prerequisites. Supplying environment variables alone cannot activate counted play.

1. **Align execution versions.** The [generated selection](../apps/go-backend/current_semantic_authority_generated.go) specifies the v1.19 ABI. The [hosted router](../apps/go-backend/runtime_service_router.go) selects a v1.17 client, and its v1.18 client also uses the v1.17 ABI. Add authenticated v1.19 execution and validation, signed receipts, verification at completion, and an exact tuple in the [Go](../apps/go-backend/versioned_integrity_authority_v1_17.go) and [runtime](../apps/runtime-service/src/deployment-lane-registry.ts) registries. Retain the original historical decoders.
2. **Establish real authority.** The [production producer list](../packages/spec/src/runtime-evidence-attestation.ts) is empty. The [publisher](../packages/persistence/src/runtime-evidence-authority-publisher.ts) imports v1.19 observation certificates as inactive evidence. Both the [TypeScript](../packages/spec/src/runtime-evidence-authority-bundle.ts) and [Go](../apps/go-backend/runtime_evidence_authority.go) generic bundle verifiers reject production conformance. Implement a version-specific publication and verification path for independently reviewed evidence. Keep the old rejection in force for unsupported bundles. The [four v1.37 certificates](../.planning/artifacts/v1.37-strategy-evaluation-foundation.md) are local and non-counted.
3. **Provision a separate deployment.** Use isolated compiler and execution hosts, pinned provider images and toolchains, the same deployment lane registry on Go and runtime, independent signing and import identities, and a protected authority public key and rollback anchor. Install a signed production bundle, minimum generation and hash, durable high-water state, and matching PostgreSQL receipt and semantic head. Restrict the internal Go origin and token to server processes. The web resolver requires HTTPS outside loopback. Keep tokens, signing keys and private artifacts out of Git.
4. **Prove every admitted revision.** Verify actual containment and conformance for each language and deployed artifact, then record real service request, result and receipt roots bound to that exact revision. Exercise a new pod with independent owners, recovery, expiry, late revocation, supersession, and an operator lane disable during scheduling and execution. Verify both arenas, every condition, complete eligible standings, replay reconstruction and private data protection before authorizing counted results.

## Verification boundary

The focused tests exercise refusal, authorization, payload validation and rollback with a disposable PostgreSQL schema. They do not demonstrate a successful production admission. From the repository root with a test database in `DATABASE_URL`, run

```sh
pnpm --filter @cowards/persistence exec vitest run --maxWorkers=1 --testTimeout=30000 --hookTimeout=30000 src/ladder.test.ts src/ladder-evidence.test.ts src/authority-installed-head.test.ts src/integrity-evidence.test.ts
pnpm --filter @cowards/web exec vitest run app/competitive/server.test.ts
(cd apps/go-backend && go test -run 'TestTrialEvidence|Test.*Integrity|Test.*Authority' ./...)
```
