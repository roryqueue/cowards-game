import { localWorkshopEnabled } from "./workshop-read-service-adapter.js"
import {
  SERVICE_API_VERSION,
  WorkshopTestSummarySchema,
  type MatchSetId,
  type WorkshopTestSummaryServiceDto,
} from "@cowards/spec"

type Environment = Record<string, string | undefined>

const loopbackOrigin = (value: string | undefined): string => {
  const url = new URL(value ?? "")
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Local Workshop services must use loopback HTTP origins.")
  }
  return url.origin
}

export const workshopRuntimeEndpoint = (env: Environment = process.env) =>
  localWorkshopEnabled(env)
    ? loopbackOrigin(env.COWARDS_RUNTIME_SERVICE_URL)
    : env.COWARDS_RUNTIME_SERVICE_URL?.replace(/\/$/, "")

const practiceSet =
  /^match-set:workshop:practice:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/

export const isPracticeMatch = (matchId: string, env: Environment) =>
  localWorkshopEnabled(env) &&
  matchId.startsWith("match:") &&
  matchId.endsWith(":0") &&
  practiceSet.test(matchId.slice(6, -2))

const readPractice = async (
  path: string,
  env: Environment,
  fetchImpl: typeof fetch,
): Promise<unknown> => {
  const origin = loopbackOrigin(env.COWARDS_GO_BACKEND_URL)
  const token = env.COWARDS_GO_BACKEND_INTERNAL_TOKEN?.trim()
  if (!token) throw new Error("Missing local Workshop service token.")
  const response = await fetchImpl(`${origin}/internal/workshop/${path}`, {
    headers: { "x-cowards-internal-token": token },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error("Local Workshop read failed.")
  return response.json()
}

export const readPracticeChronicle = async (
  matchId: string,
  env: Environment,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> => {
  if (!isPracticeMatch(matchId, env)) return null
  const body = await readPractice(
    `matches/${encodeURIComponent(matchId)}/chronicle`,
    env,
    fetchImpl,
  )
  if (body === null) return null
  if (typeof body !== "object" || !("chronicle" in body))
    throw new Error("Invalid Workshop replay.")
  return body.chronicle
}

export const readPracticeTestSummary = async (
  matchSetId: MatchSetId,
  env: Environment = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<WorkshopTestSummaryServiceDto | null> => {
  if (!localWorkshopEnabled(env) || !practiceSet.test(matchSetId)) return null
  const body = await readPractice(
    `tests/${encodeURIComponent(matchSetId)}`,
    env,
    fetchImpl,
  )
  if (body === null) return null
  if (typeof body !== "object" || !("matches" in body))
    throw new Error("Invalid Workshop summary.")
  const matches = WorkshopTestSummarySchema.shape.matches.parse(body.matches)
  const match = matches[0]
  if (
    !match ||
    matches.length !== 1 ||
    match.matchId !== `match:${matchSetId}:0` ||
    match.bottomPlayerId !== "player:workshop-local" ||
    !["player:opponent:cautious", "player:opponent:reckless"].includes(
      match.topPlayerId,
    ) ||
    match.hasReplay !== (match.status === "complete")
  ) {
    throw new Error("Mismatched local Workshop Match.")
  }
  return {
    apiVersion: SERVICE_API_VERSION,
    kind: "workshopTestSummary",
    matchSetId,
    summary: {
      matchSetId,
      matchCount: 1,
      matchIds: [match.matchId],
      matches,
      status: match.status,
      scoring: {
        complete: match.status === "complete",
        degraded: false,
        rankings: [],
      },
    },
  }
}
