import { createCandidateMatchSetIntegrityIdentityV119 } from "./integrity-evidence.js"
import type { MatchSetExecutionEvidenceResolver } from "./matchset-service.js"

export class TrialEvidenceUnavailable extends Error {
  constructor() {
    super(
      "Counted scheduling requires a current installed authority publication and verified runtime evidence for every entrant.",
    )
  }
}

// This is a server-to-server read. PostgreSQL still owns the installed authority
// head and the Season transaction, including the final revision admission check.
export const createGoTrialEvidenceResolver = (
  seasonId: string,
  env: Record<string, string | undefined> = process.env,
  request: typeof globalThis.fetch = globalThis.fetch,
): MatchSetExecutionEvidenceResolver => ({
  trustDomain: "production",
  async resolve({ purpose, evaluationInstant, entrants }) {
    try {
      const token = env.COWARDS_GO_BACKEND_INTERNAL_TOKEN?.trim()
      const origin = new URL(env.COWARDS_GO_BACKEND_URL ?? "")
      if (
        purpose !== "counted" ||
        env.COWARDS_LOCAL_WORKSHOP === "1" ||
        !token ||
        origin.username ||
        origin.password ||
        (origin.protocol !== "https:" &&
          !(
            origin.protocol === "http:" &&
            ["127.0.0.1", "[::1]", "localhost"].includes(origin.hostname)
          )) ||
        entrants.some(
          ({ entrantKey, strategyRevisionId }) =>
            entrantKey !== strategyRevisionId,
        )
      )
        throw new TrialEvidenceUnavailable()

      const response = await request(
        new URL("/internal/integrity/trial-evidence", origin),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Cowards-Internal-Token": token,
          },
          body: JSON.stringify({
            seasonId,
            evaluationInstant,
            revisionIds: entrants.map(
              ({ strategyRevisionId }) => strategyRevisionId,
            ),
          }),
          signal: AbortSignal.timeout(6500),
          redirect: "error",
          cache: "no-store",
        },
      )
      if (!response.ok) throw new TrialEvidenceUnavailable()
      const body: unknown = await response.json()
      if (
        !body ||
        typeof body !== "object" ||
        Object.hasOwn(body, "expectedEntrants")
      )
        throw new TrialEvidenceUnavailable()
      const identity = createCandidateMatchSetIntegrityIdentityV119({
        ...body,
        expectedEntrants: entrants,
      })
      if (
        !/^[1-9][0-9]{0,15}$/u.test(identity.registryGeneration) ||
        identity.normalizedEntrants.some(
          (entrant) =>
            entrant.schedulingDecision.status !== "counted" ||
            entrant.schedulingDecision.reasonCode !== "EVIDENCE_CURRENT" ||
            entrant.schedulingDecision.evaluatedAt !== evaluationInstant ||
            entrant.conformanceCertificateRef?.certificateVersion !==
              "runtime-conformance-certificate-v1.19",
        )
      )
        throw new TrialEvidenceUnavailable()
      return {
        compatibility: identity.compatibility,
        authorityBundleHash: identity.authorityBundleHash,
        registryGeneration: identity.registryGeneration,
        executionEntrants: identity.entrantsByKey,
      }
    } catch {
      // Never reflect an upstream body, URL, token or private validation error.
      throw new TrialEvidenceUnavailable()
    }
  },
})
