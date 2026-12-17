import { soloSeat } from "./solo-seats.js"
import { getCurrentAccountReadUser } from "./account-service-boundary.js"
import { getAccountSessionId } from "./account-service-adapter.js"
import { localWorkshopEnabled } from "./workshop-read-service-adapter.js"
import {
  SERVICE_API_VERSION,
  isLocalRevision,
  PERSONAL_OPPONENT,
  soloInitiative,
  matchOrders,
  isPracticeSeriesId,
  isDuelMatchId,
  practiceSeriesSlot,
  practiceSeriesScope,
  parsePracticeSeriesMatchId,
  WorkshopTestSummarySchema,
  type MatchSetId,
  type WorkshopTestSummaryServiceDto,
} from "@cowards/spec"

import type {
  SoloSummary,
  PracticeSeries,
  SeriesRef,
  PracticeReview,
} from "../app/workshop/types.js"

type Environment = Record<string, string | undefined>

// Resolve ownership from the HttpOnly session, never JSON, URL or forwarded
// browser headers. A stale session must not write to the shared guest account.
export async function workshopOwner(env: Environment = process.env) {
  const guest = { id: "user:local", handle: null }
  if (!localWorkshopEnabled(env)) return guest
  if (env.COWARDS_GO_AUTH_SESSION === "1" && (await getAccountSessionId())) {
    const user = await getCurrentAccountReadUser()
    return user ? { id: user.id, handle: user.handle } : null
  }
  return env.COWARDS_REQUIRE_ACCOUNT === "1" ? null : guest
}

export const workshopSignInRequired = () =>
  Response.json(
    { error: "Sign in to use this Workshop." },
    { status: 401, headers: { "cache-control": "private, no-store" } },
  )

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

// Local writes can queue Docker work. Accept JSON from loopback only, with
// an exact origin match for browser clients (including the port).
export function allowLocalWorkshopWrite(request: Request): boolean {
  if (process.env.COWARDS_LOCAL_WORKSHOP !== "1") return true
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
    "application/json"
  )
    return false
  const origin = request.headers.get("origin")
  const host = request.headers.get("host") ?? new URL(request.url).host
  try {
    const expected = loopbackOrigin("http://" + host)
    return (
      (origin === null || origin === expected) &&
      request.headers.get("sec-fetch-site") !== "cross-site"
    )
  } catch {
    return false
  }
}

export const workshopRuntimeEndpoint = (env: Environment = process.env) =>
  localWorkshopEnabled(env)
    ? loopbackOrigin(env.COWARDS_RUNTIME_SERVICE_URL)
    : env.COWARDS_RUNTIME_SERVICE_URL?.replace(/\/$/, "")

const practiceSet =
  /^match-set:workshop:practice:[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/

export const isPracticeMatch = (matchId: string, env: Environment) =>
  localWorkshopEnabled(env) &&
  (isDuelMatchId(matchId) ||
    parsePracticeSeriesMatchId(matchId) !== null ||
    (matchId.startsWith("match:") &&
      matchId.endsWith(":0") &&
      practiceSet.test(matchId.slice(6, -2))))

const readPractice = async (
  path: string,
  env: Environment,
  fetchImpl: typeof fetch,
): Promise<unknown> => {
  const origin = loopbackOrigin(env.COWARDS_GO_BACKEND_URL)
  const token = env.COWARDS_GO_BACKEND_INTERNAL_TOKEN?.trim()
  if (!token) throw new Error("Missing local Workshop service token.")
  // Match replays are public. Queue status and history are private.
  const headers: Record<string, string> = { "x-cowards-internal-token": token }
  if (!path.startsWith("matches/")) {
    const owner = await workshopOwner(env)
    if (!owner) return null
    if (owner.id !== "user:local")
      headers["x-cowards-workshop-owner"] = owner.id
  }
  const response = await fetchImpl(`${origin}/internal/workshop/${path}`, {
    headers,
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
): Promise<
  | (WorkshopTestSummaryServiceDto & { summary: SoloSummary | PracticeSeries })
  | null
> => {
  if (
    !localWorkshopEnabled(env) ||
    (!practiceSet.test(matchSetId) && !isPracticeSeriesId(matchSetId))
  )
    return null
  const body = await readPractice(
    `tests/${encodeURIComponent(matchSetId)}`,
    env,
    fetchImpl,
  )
  if (body === null) return null
  if (typeof body !== "object" || !("matches" in body))
    throw new Error("Invalid Workshop summary.")
  const matches = WorkshopTestSummarySchema.shape.matches.parse(body.matches)
  if (isPracticeSeriesId(matchSetId)) {
    return {
      apiVersion: SERVICE_API_VERSION,
      kind: "workshopTestSummary",
      matchSetId,
      summary: seriesSummary(matchSetId, body, matches),
    }
  }
  return {
    apiVersion: SERVICE_API_VERSION,
    kind: "workshopTestSummary",
    matchSetId,
    summary: soloSummary(matchSetId, matches, body),
  }
}

function soloSummary(
  matchSetId: MatchSetId,
  matches: WorkshopTestSummaryServiceDto["summary"]["matches"],
  row: object,
): SoloSummary {
  const match = matches[0]
  if (
    !match ||
    matches.length !== 1 ||
    match.matchId !== `match:${matchSetId}:0` ||
    match.hasReplay !== (match.status === "complete")
  ) {
    throw new Error("Mismatched local Workshop Match.")
  }
  const { side, opponent } = soloSeat(match)
  // Older services can omit this field. Keep the Match inspectable, but
  // never substitute today's opponent for an unknown historical revision.
  const id = "opponentRevisionId" in row ? row.opponentRevisionId : null
  const seed =
    "seed" in row && typeof row.seed === "string" ? row.seed : undefined
  const revisionId =
    "revisionId" in row && isLocalRevision(row.revisionId)
      ? row.revisionId
      : undefined
  const personal = opponent === PERSONAL_OPPONENT
  if (personal) {
    if (!isLocalRevision(id) || !revisionId || !seed)
      throw Error("Incomplete self-play identity.")
    matchOrders(revisionId, id)
  }
  return {
    startingSide: side,
    ...(seed !== undefined
      ? { seed, initialInitiative: soloInitiative(side, seed) }
      : {}),
    ...(revisionId && { revisionId }),
    ...("arenaVariantId" in row && { arenaVariantId: readArena(row) }),
    ...(typeof id === "string" &&
    (personal ||
      /^strategy-revision:(?:structured-v1:)?(?:(?:stone|full)-cover-v1:)?[0-9a-f]{64}$/.test(
        id,
      ))
      ? { opponentRevisionId: id }
      : {}),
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
  }
}

export async function readRecentSolo(
  env: Environment = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  if (!localWorkshopEnabled(env)) return []
  const data = await readPractice("tests", env, fetchImpl)
  if (
    !data ||
    typeof data !== "object" ||
    !("runs" in data) ||
    !Array.isArray(data.runs) ||
    data.runs.length > 12
  )
    throw new Error("Invalid solo history")
  return data.runs.map((row: unknown) => {
    if (
      !row ||
      typeof row !== "object" ||
      !("matchSetId" in row) ||
      typeof row.matchSetId !== "string" ||
      !practiceSet.test(row.matchSetId) ||
      !("revisionId" in row) ||
      !isLocalRevision(row.revisionId) ||
      !("match" in row)
    )
      throw new Error("Invalid practice reference")
    const matches = WorkshopTestSummarySchema.shape.matches.parse([row.match])
    return {
      revisionId: row.revisionId,
      arena: readArena(row) === "arena:smoke:v1" ? "Smoke" : "Standard Cross",
      summary: soloSummary(row.matchSetId as MatchSetId, matches, row),
    }
  })
}

function readArena(value: object): SeriesRef["arenaVariantId"] {
  if (
    "arenaVariantId" in value &&
    (value.arenaVariantId === "arena:smoke:v1" ||
      value.arenaVariantId === "arena:standard-cross:v1")
  )
    return value.arenaVariantId
  throw new Error("Invalid practice arena.")
}

export async function readPracticeSeriesHistory(
  env: Environment = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<SeriesRef[] | null> {
  if (!localWorkshopEnabled(env)) return null
  const data = await readPractice("series", env, fetchImpl)
  if (data === null) return null
  if (
    !data ||
    typeof data !== "object" ||
    !("series" in data) ||
    !Array.isArray(data.series) ||
    data.series.length > 12
  )
    throw new Error("Invalid practice history.")
  return data.series.map((item: unknown) => {
    if (
      !item ||
      typeof item !== "object" ||
      !("matchSetId" in item) ||
      typeof item.matchSetId !== "string" ||
      !isPracticeSeriesId(item.matchSetId) ||
      !("revisionId" in item) ||
      !isLocalRevision(item.revisionId)
    )
      throw new Error("Invalid practice series reference.")
    const rematchOpponent = practiceSeriesScope(
      item.matchSetId,
    )?.rematchOpponent
    return {
      matchSetId: item.matchSetId,
      revisionId: item.revisionId,
      arenaVariantId: readArena(item),
      ...(rematchOpponent && { rematchOpponent }),
    }
  })
}

function readReview(input: unknown): PracticeReview {
  if (!input || typeof input !== "object")
    throw new Error("Missing practice review.")
  const count = (key: keyof PracticeReview) => {
    const n = (input as Record<string, unknown>)[key]
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0)
      throw new Error("Invalid practice review.")
    return n
  }
  return {
    backstabs: count("backstabs"),
    falls: count("falls"),
    noAdvance: count("noAdvance"),
    chosenStone: count("chosenStone"),
    violations: count("violations"),
    firstSequence: count("firstSequence"),
  }
}

function seriesSummary(
  matchSetId: string,
  body: object & { matches: unknown },
  matches: PracticeSeries["matches"],
): PracticeSeries {
  const scope = practiceSeriesScope(matchSetId)
  if (
    !scope ||
    matches.length !== scope.size ||
    !Array.isArray(body.matches) ||
    !("revisionId" in body) ||
    !isLocalRevision(body.revisionId) ||
    !("opponentRevisionIds" in body) ||
    !Array.isArray(body.opponentRevisionIds) ||
    body.opponentRevisionIds.length !== matches.length
  )
    throw new Error("Incomplete practice series.")
  const ids: unknown[] = body.opponentRevisionIds
  const raw: unknown[] = body.matches
  const conditions = matches.map(
    (m, index): PracticeSeries["conditions"][number] => {
      const slot = practiceSeriesSlot(scope.offset + index)
      const id = ids[index]
      const complete = m.status === "complete"
      if (
        m.matchId !== `match:${matchSetId}:${index}` ||
        m.bottomPlayerId !== slot.bottomPlayerId ||
        m.topPlayerId !== slot.topPlayerId ||
        typeof id !== "string" ||
        !/^strategy-revision:[0-9a-f]{64}$/.test(id) ||
        id !== ids[index - slot.ordinal] ||
        m.status === "blocked" ||
        m.hasReplay !== complete ||
        Boolean(m.outcome) !== complete ||
        m.outcome?.type === "FAILED" ||
        (m.outcome?.type === "WIN" &&
          ![slot.bottomPlayerId, slot.topPlayerId].includes(
            m.outcome.winnerPlayerId,
          ))
      )
        throw new Error("Mismatched practice series condition.")
      const item = raw[index]
      return {
        opponent: slot.label,
        opponentRevisionId: id,
        side:
          slot.bottomPlayerId === "player:workshop-local" ? "bottom" : "top",
        first: slot.initialInitiativePlayerId === "player:workshop-local",
        review: complete
          ? readReview(
              item && typeof item === "object" && "review" in item
                ? item.review
                : null,
            )
          : null,
      }
    },
  )
  const failed = matches.filter((m) => m.status === "failed_system").length
  const finished = matches.every(
    (m) => m.status === "complete" || m.status === "failed_system",
  )
  const status = finished
    ? failed === matches.length
      ? "failed_system"
      : failed
        ? "degraded"
        : "complete"
    : matches.every((m) => m.status === "pending")
      ? "pending"
      : "running"
  return {
    matchSetId,
    revisionId: body.revisionId,
    arenaVariantId: readArena(body),
    ...(scope.rematchOpponent && { rematchOpponent: scope.rematchOpponent }),
    matchCount: matches.length,
    matchIds: matches.map((m) => m.matchId),
    matches,
    conditions,
    status,
    scoring: {
      complete: status === "complete",
      degraded: failed > 0,
      rankings: [],
    },
  }
}

// Player handles are presentation data, separate from the hashed Chronicle.
export async function readDuelSeats(
  matchId: string,
  env: Environment = process.env,
) {
  if (!isDuelMatchId(matchId) || !localWorkshopEnabled(env)) return null
  const body = await readPractice(
    "matches/" + encodeURIComponent(matchId) + "/seats",
    env,
    fetch,
  )
  const handle = (s: unknown): s is string =>
    typeof s === "string" && /^[a-z0-9][a-z0-9_-]{2,31}$/.test(s)
  if (
    !body ||
    typeof body !== "object" ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(body.id) ||
    !("top" in body) ||
    !("bottom" in body) ||
    !handle(body.top) ||
    !handle(body.bottom) ||
    body.top === body.bottom
  )
    return null
  return { id: body.id, bottom: body.bottom, top: body.top }
}
