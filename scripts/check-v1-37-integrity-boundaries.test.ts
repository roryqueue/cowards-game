import { readFileSync } from "node:fs"
import path from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import {
  analyzeV137CoreRulesAuditBaseline,
  analyzeV137IntegrityBoundaries,
  analyzeV137IntegritySources,
  analyzeV137Phase257CoreRulesResult,
  assertV137IntegrityPublicPayload,
  buildV137Phase257CoreRulesResult,
  checkV137CoreRulesAuditBaseline,
  renderV137Phase257CoreRulesResultMarkdown,
} from "./check-v1-37-integrity-boundaries.js"

const expectBypass = (
  repoPath: string,
  source: string,
  expectedCode: string,
): void => {
  const result = analyzeV137IntegritySources({ [repoPath]: source })
  expect(result.findings.map((finding) => finding.code)).toContain(expectedCode)
}

const repositoryContractPaths = [
  "packages/persistence/src/runtime-evidence-import.ts",
  "packages/persistence/src/runtime-evidence-authority-publisher.ts",
  "packages/spec/src/runtime-evidence-authority-bundle.ts",
  "packages/spec/src/runtime-evidence-authority-bundle.test.ts",
  "apps/runtime-service/src/runtime-evidence-authority.ts",
  "apps/runtime-service/src/execute-match.test.ts",
  "apps/runtime-service/src/counted-safety.test.ts",
  "apps/runtime-service/src/four-language-parity.test.ts",
  "apps/go-backend/runtime_evidence_authority.go",
  "apps/go-backend/integrity_creation.go",
] as const

const repositoryContractSources = (): Record<string, string> =>
  Object.fromEntries(
    repositoryContractPaths.map((repoPath) => [
      repoPath,
      readFileSync(path.resolve(process.cwd(), repoPath), "utf8"),
    ]),
  )

const expectRepositoryContractFinding = (
  sources: Readonly<Record<string, string>>,
  repoPath: string,
  code: string,
): void => {
  expect(
    analyzeV137IntegritySources(sources, {
      enforceRepositoryContracts: true,
    }).findings,
  ).toEqual(
    expect.arrayContaining([expect.objectContaining({ path: repoPath, code })]),
  )
}

describe("v1.37 creation inventory and caller bypass monitor", () => {
  it("requires atomic activation proof to assert exact selected and excluded lane controls", () => {
    const proof = readFileSync(
      path.resolve(process.cwd(), "scripts/prove-v1-37-atomic-activation.ts"),
      "utf8",
    )
    expect(proof).toContain("selectedLaneControlIds")
    expect(proof).toContain("excludedLaneControlIds")
    expect(proof).toContain("partialLaneControlId")
    expect(proof).toContain("mixedLaneControlId")
    expect(proof).toContain("historicalLaneControlId")
  })

  it("accounts for the repository creation inventory", () => {
    const reviewFindings = new Set([
      "CURRENT_GO_SUCCESS_BINDING_DRIFT",
      "CURRENT_GO_SEMANTIC_ADMISSION_DRIFT",
      "CURRENT_PUBLICATION_LANE_SCOPE_DRIFT",
      "CURRENT_COMPLETION_BINDING_DRIFT",
      "CURRENT_PUBLIC_LIFECYCLE_ROUTE",
      "AUDIT_REPRODUCTION_FAILED",
    ])
    expect(
      analyzeV137IntegrityBoundaries().findings.filter(
        (finding) => !reviewFindings.has(finding.code),
      ),
    ).toEqual([])
  }, 15_000)

  it.each([
    [
      "packages/persistence/src/competition.ts",
      "service.createFromMatrix({ id, matches })",
      "CALLER_EVIDENCE_MISSING",
    ],
    [
      "packages/persistence/src/workshop.ts",
      "service.createFromPreset({ id, presetId })",
      "CALLER_EVIDENCE_MISSING",
    ],
    [
      "packages/persistence/src/dev-smoke.ts",
      "service.createFromPreset({ id, presetId, integrityIdentity })",
      "DEV_FIXTURE_BOUNDARY_MISSING",
    ],
    [
      "packages/persistence/src/new-match-writer.ts",
      "service.createFromMatrix({ id, matches, integrityIdentity })",
      "UNRECOGNIZED_CREATION_CALLER",
    ],
  ])("rejects %s independently", (repoPath, source, expectedCode) => {
    expectBypass(repoPath, source, expectedCode)
  })

  it.each([
    "match_sets",
    "match_set_execution_entrants",
    "competition_entrants",
    "matches",
    "match_jobs",
    "chronicles",
  ])("rejects a direct SQL insert into %s", (table) => {
    expectBypass(
      "packages/persistence/src/alternate-writer.ts",
      `pool.query(\`insert into ${table} (id) values ($1)\`)`,
      "UNRECOGNIZED_SQL_WRITER",
    )
  })

  it("rejects a new legacy worker consumer", () => {
    expectBypass(
      "scripts/alternate-demo.ts",
      'import { runWorkerOnce } from "../apps/worker/src/runner.ts"; runWorkerOnce(pool)',
      "UNRECOGNIZED_LEGACY_WORKER_CONSUMER",
    )
  })

  it("keeps the advanced demo explicitly fixture-only and execution-unavailable", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "scripts/run-v1-5-advanced-demo.ts"),
      "utf8",
    )
    expect(source).not.toContain("runWorkerOnce")
    expect(source).not.toContain("counted_status = 'counted'")
    expect(source).toContain("V15_DEMO_EXECUTION_UNAVAILABLE")
  })

  it.each([
    [
      "packages/spec/src/duplicate-authority.ts",
      "export const CANONICAL_AUTHORITY_REGISTRY = []",
      "DUPLICATE_AUTHORITY_OWNER",
    ],
    [
      "packages/persistence/src/alternate-scheduler.ts",
      "export const scheduleTrialLadderSeason = () => undefined",
      "DUPLICATE_SCHEDULER_AUTHORITY",
    ],
    [
      "apps/web/app/matches/rules.ts",
      'import { resolveAction } from "@cowards/engine"',
      "UI_RULE_AUTHORITY",
    ],
    [
      "packages/runtime-js/src/promote.ts",
      "export const evaluateExecutableLaneEligibility = () => 'counted'",
      "DUPLICATE_ADAPTER_CLASSIFIER",
    ],
    [
      "packages/persistence/src/arena-copy.ts",
      "export const ArenaVariantSchema = {}",
      "DUPLICATE_ARENA_AUTHORITY",
    ],
    [
      "packages/spec/src/static-promotion.ts",
      "export const decision = registry.countedResultsAllowed ? 'counted' : 'disabled'",
      "STATIC_PROMOTION_PATH",
    ],
    [
      "apps/runtime-service/src/partial-tuple.ts",
      "const accepted = input.rules === 'cowards-rules-v1.4'",
      "PARTIAL_TUPLE_ACCEPTANCE",
    ],
    [
      "apps/web/app/api/execute/route.ts",
      "export async function POST() { return executeMatch(request) }",
      "PUBLIC_EXECUTION_ROUTE",
    ],
    [
      "packages/persistence/src/raw-certificate.ts",
      "await client.query('insert into runtime_evidence_certificates values ($1)')",
      "RAW_CERTIFICATE_WRITER",
    ],
    [
      "packages/persistence/src/raw-attestation.ts",
      "await client.query('insert into runtime_evidence_verified_attestations values ($1)')",
      "RAW_CERTIFICATE_WRITER",
    ],
    [
      "packages/persistence/src/fixture-promotion.ts",
      "if (evidence.trustDomain === 'fixture') return 'counted'",
      "FIXTURE_PRODUCTION_PROMOTION",
    ],
    [
      "packages/spec/src/docs-promotion.ts",
      "return gateName.includes('passed') ? 'counted' : 'disabled'",
      "DECLARATION_PROMOTION_PATH",
    ],
    [
      "apps/runtime-service/src/request-body-authority.ts",
      "const authority = request.containmentCertificate",
      "REQUEST_AUTHORITY_BODY",
    ],
  ])(
    "rejects focused integrity bypass in %s",
    (repoPath, source, expectedCode) => {
      expectBypass(repoPath, source, expectedCode)
    },
  )

  it("rejects public payloads containing restricted evidence recursively", () => {
    expect(() =>
      assertV137IntegrityPublicPayload({
        status: "disabled",
        nested: { Source_Bytes: "private" },
      }),
    ).toThrow(/Source_Bytes/)
    expect(() =>
      assertV137IntegrityPublicPayload({
        status: "disabled",
        message: "/Users/operator/runtime-authority.json",
      }),
    ).toThrow(/host path/)
  })

  describe("Phase 257 current structural contracts", () => {
    it("uses exact executable identifiers and ignores near names", () => {
      const clean = analyzeV137IntegritySources(
        {
          "packages/replay/src/near-names.ts": `
            export const buildChronicleFromMatchResult = () => undefined
            export const resolveRoundSummary = () => undefined
            export const resolveContractionPreview = () => undefined
            export const resolveActivationCycle = () => undefined
            for (let index = 0; index < 1; index += 1) stepMatcher(index)
          `,
        },
        { enforcePhase257CurrentContracts: true },
      )
      expect(
        clean.findings.filter((finding) => finding.code.startsWith("CURRENT_")),
      ).toEqual([])

      const synthetic = analyzeV137IntegritySources(
        {
          "packages/replay/src/alternate-build.ts": `
            export { buildChronicleFromMatch as alternate } from "./old.js"
            const round = kernel["resolveRound"]
          `,
          "apps/runtime-service/src/alternate-execute.ts": `
            import * as replay from "@cowards/replay"
            export const execute = (input: unknown) => replay.buildChronicleFromMatch(input)
          `,
          "packages/engine/src/alternate-activation.ts": `
            export const resolveActivation = () => undefined
          `,
        },
        { enforcePhase257CurrentContracts: true },
      )

      expect(synthetic.findings.map((finding) => finding.code)).toEqual(
        expect.arrayContaining(["CURRENT_STALE_SURFACE"]),
      )
    })

    it("rejects variable-agnostic stepMatch loops outside the kernel driver", () => {
      const result = analyzeV137IntegritySources(
        {
          "packages/replay/src/copied-loop.ts": `
            export const copied = (machine: unknown) => {
              for (let index = 0; index < 3; index += 1) {
                stepMatch(machine, { kind: "advance" })
              }
            }
          `,
        },
        { enforcePhase257CurrentContracts: true },
      )
      expect(result.findings).toEqual([
        expect.objectContaining({
          code: "CURRENT_TRANSITION_AUTHORITY_DRIFT",
          path: "packages/replay/src/copied-loop.ts",
        }),
      ])
    })

    it.each([
      [
        "namespace aliases called through a helper loop",
        `
          const advance = kernel.stepMatch
          const tick = (machine: unknown) =>
            advance(
              machine,
              { kind: "advance" },
            )
          while (true) tick({})
        `,
      ],
      [
        "scheduler callbacks passed to an array combinator",
        `
          const advance = (machine: unknown) =>
            kernel["stepMatch"](machine, {})
          machines.forEach(advance)
        `,
      ],
      [
        "recursive scheduler drivers",
        `
          function drive(machine: unknown) {
            stepMatch(machine, { kind: "advance" })
            return drive(machine)
          }
        `,
      ],
    ])("rejects %s", (_label, source) => {
      const result = analyzeV137IntegritySources(
        { "packages/replay/src/copied-scheduler.ts": source },
        { enforcePhase257CurrentContracts: true },
      )

      expect(result.findings).toEqual([
        expect.objectContaining({
          code: "CURRENT_TRANSITION_AUTHORITY_DRIFT",
          path: "packages/replay/src/copied-scheduler.ts",
        }),
      ])
    })

    it("rejects forbidden gameplay authority imports across layers", () => {
      const result = analyzeV137IntegritySources(
        {
          "packages/replay/src/bypass.ts":
            'import { stepCandidateMatch } from "@cowards/engine"',
          "packages/persistence/src/bypass.ts":
            'import { MATCH_KERNEL } from "@cowards/engine"',
        },
        { enforcePhase257CurrentContracts: true },
      )
      expect(
        result.findings.filter(
          (finding) => finding.code === "CURRENT_FORBIDDEN_DEPENDENCY",
        ),
      ).toHaveLength(2)
    })

    it.each([
      [
        "Go success map",
        {
          "apps/go-backend/runtime_service_client.go":
            "type response struct { Result map[string]any }",
        },
        "CURRENT_GO_SUCCESS_BINDING_DRIFT",
      ],
      [
        "Go retired semantic admission",
        {
          "apps/go-backend/semantic_integrity.go":
            'var semanticCompatibilityVersions = map[string]string{"engine": "0.1.4"}\nfunc collectGoTupleIssues() { _ = semanticCompatibilityVersions }',
        },
        "CURRENT_GO_SEMANTIC_ADMISSION_DRIFT",
      ],
      [
        "unscoped lane controls",
        {
          "packages/persistence/src/runtime-evidence-authority-publisher.ts":
            "select * from runtime_evidence_lane_controls where verification_status = 'passed'",
        },
        "CURRENT_PUBLICATION_LANE_SCOPE_DRIFT",
      ],
      [
        "unbound TS completion",
        {
          "apps/runtime-service/src/execute-match.ts":
            "const reconstructed = dependencies.reconstructChronicle(input); return recorded.finalState",
        },
        "CURRENT_COMPLETION_BINDING_DRIFT",
      ],
      [
        "public lifecycle wildcard",
        {
          "packages/engine/src/index.ts": 'export * from "./activation.js"',
        },
        "CURRENT_PUBLIC_LIFECYCLE_ROUTE",
      ],
      [
        "non-fixture lifecycle implementation",
        {
          "packages/engine/src/activation.ts":
            "export const resolveActivationCycle = () => undefined",
        },
        "CURRENT_PUBLIC_LIFECYCLE_ROUTE",
      ],
    ])("guards %s", (_label, sources, expectedCode) => {
      expect(
        analyzeV137IntegritySources(sources, {
          enforcePhase257CurrentContracts: true,
        }).findings.map((finding) => finding.code),
      ).toContain(expectedCode)
    })
  })

  it("pins domain-separated payload-byte authority verification and its negative guards", () => {
    const sources = repositoryContractSources()
    expect(
      analyzeV137IntegritySources(sources, {
        enforceRepositoryContracts: true,
      }).findings,
    ).toEqual([])

    const specPath = "packages/spec/src/runtime-evidence-authority-bundle.ts"
    expectRepositoryContractFinding(
      {
        ...sources,
        [specPath]: sources[specPath]!.replace(
          "textEncoder.encode(RUNTIME_EVIDENCE_AUTHORITY_SIGNATURE_DOMAIN)",
          'textEncoder.encode("removed-signature-domain")',
        ),
      },
      specPath,
      "AUTHORITY_CHAIN_DRIFT",
    )
    expectRepositoryContractFinding(
      {
        ...sources,
        [specPath]: sources[specPath]!.replaceAll(
          "signedMessageBytes: encodeRuntimeEvidenceAuthoritySignatureMessage({",
          "signedMessageBytes: payloadBytes, void ({",
        ),
      },
      specPath,
      "AUTHORITY_CHAIN_DRIFT",
    )

    const runtimePath = "apps/runtime-service/src/runtime-evidence-authority.ts"
    expectRepositoryContractFinding(
      {
        ...sources,
        [runtimePath]: sources[runtimePath]!.replaceAll(
          "publicKeyDescriptor.publicKey,",
          "createPublicKey('removed-pinned-key'),",
        ),
      },
      runtimePath,
      "AUTHORITY_CHAIN_DRIFT",
    )

    const negativePath =
      "packages/spec/src/runtime-evidence-authority-bundle.test.ts"
    expectRepositoryContractFinding(
      {
        ...sources,
        [negativePath]: sources[negativePath]!.replace(
          "relabeledDomain.trustDomain =",
          "removedDomainGuard =",
        ),
      },
      negativePath,
      "AUTHORITY_CHAIN_DRIFT",
    )
  })

  it("pins separate publication-head and installed-publication receipt locks", () => {
    const sources = repositoryContractSources()
    const goPath = "apps/go-backend/integrity_creation.go"

    expectRepositoryContractFinding(
      {
        ...sources,
        [goPath]: sources[goPath]!.replace(
          "where singleton = true\n\t\t for share",
          "where singleton = true",
        ),
      },
      goPath,
      "GO_RECEIPT_AUTHORITY_DRIFT",
    )
    expectRepositoryContractFinding(
      {
        ...sources,
        [goPath]: sources[goPath]!.replace("for share of p", ""),
      },
      goPath,
      "GO_RECEIPT_AUTHORITY_DRIFT",
    )
  })
})

describe("v1.37 core-rules audit baseline", () => {
  const expectedReproduction = {
    noAdvanceLastSoldier: {
      status: "STONE",
      outcome: null,
      matchEndedEvents: 0,
    },
    cycleEndBackstabActor: {
      status: "STONE",
      slotEnded: false,
      terminalReason: null,
    },
    excessMalformedOrder: {
      validOrdersRetained: 0,
      violationEvents: 1,
    },
    deepValidation: "threw:RangeError",
    overlappingArenaAccepted: true,
    legacyBoundaryAccepted: true,
    successfulPushPusherHistory: "RIGHT",
  } as const

  it("preserves the exact immutable Phase-256 baseline bytes", () => {
    expect(checkV137CoreRulesAuditBaseline().findings).toEqual([])
  })

  it("rejects semantic drift in any probe", () => {
    const baseline = JSON.parse(
      readFileSync(
        path.resolve(
          process.cwd(),
          ".planning/artifacts/v1.37-core-rules-audit-baseline.json",
        ),
        "utf8",
      ),
    ) as unknown
    const markdown = readFileSync(
      path.resolve(
        process.cwd(),
        ".planning/artifacts/v1.37-core-rules-audit-baseline.md",
      ),
      "utf8",
    )
    const drifted = {
      ...expectedReproduction,
      successfulPushPusherHistory: "LEFT",
    }
    expect(
      analyzeV137CoreRulesAuditBaseline({
        baseline,
        markdown,
        reproduced: drifted,
      }).findings.map((finding) => finding.code),
    ).toContain("AUDIT_OBSERVATION_DRIFT")
  })

  it("rejects restricted data in the persisted baseline", () => {
    const unsafe = {
      schemaVersion: 1,
      implementationHead: "c28015b",
      sourceBytes: "private",
      probes: [],
    }
    expect(
      analyzeV137CoreRulesAuditBaseline({
        baseline: unsafe,
        markdown: "# audit baseline\n",
        reproduced: expectedReproduction,
      }).findings.map((finding) => finding.code),
    ).toContain("AUDIT_PRIVACY_VIOLATION")
  })
})

describe("v1.37 Phase-257 current core-rules result", () => {
  // Build the verified historical baseline once. The mutation test changes
  // a copy, so either assertion can run alone or in any order.
  let expected: ReturnType<typeof buildV137Phase257CoreRulesResult>
  beforeAll(() => {
    expected = buildV137Phase257CoreRulesResult()
  }, 15_000)

  it("builds the deterministic current result contract", () => {
    expect(expected).toMatchObject({
      activation: {
        commit: "3642493db803a8f68e3863777cc66dd6609ee93d",
        reviewCorrection: {
          commit: "bd38bf249861f90c43c6eee97e2fcfd428fc5e6d",
        },
        reviewClosureCommit: "aefb289bbf1f868253b197679c1febe235cc642d",
        receiptRereview: {
          correction: {
            commit: "34491b2d632b351ee8ca4802dc574a27eeb68b1c",
          },
          closureCommit: "f5741fb726828a507d4e7e1dd7dfac4a05902ab9",
        },
        tupleId:
          "sha256:922a6857fdbc8354b744d6e766bff216f3fee85b5ed381355cb427f5a616b3ae",
        runtimeExecutionContract: "runtime-execution-service-v1.16",
        semanticReceipt: "runtime-semantic-receipt-v1",
      },
      observations: {
        deepValidation: "threw:RangeError",
        legacyBoundaryAccepted: true,
        successfulPushPusherHistory: "RIGHT",
      },
    })
  })

  it("rejects a rewritten current observation without changing its expected result", () => {
    const observations = expected.observations as Record<string, unknown>
    const result = {
      ...expected,
      observations: { ...observations, legacyBoundaryAccepted: false },
    }
    expect(
      analyzeV137Phase257CoreRulesResult({
        result,
        expected,
        markdown: renderV137Phase257CoreRulesResultMarkdown(expected),
      }).findings.map((finding) => finding.code),
    ).toContain("AUDIT_OBSERVATION_DRIFT")
  })
})
