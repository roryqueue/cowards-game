import manifest from "./package.json" with { type: "json" }
import { z } from "zod"
import {
  PracticeReport,
  PlaygroundRequest,
  type PracticeSetupQuery,
  type Diagnostics,
  ReplayPage,
  type ReplayFilters,
  PracticeInspection,
  type InspectionRequest,
  StrategyRevisionValidationReportSchema,
} from "@cowards/spec"

export const buildVersion = manifest.version

export class Problem extends Error {
  constructor(
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message)
  }
}

const messages: Record<number, string> = {
  400: "Check the request, ownership and settings. Only JSON / Clear supports fixed series.",
  401: "Session unavailable. Check the configured account and sign in again.",
  403: "The local friends server denied this request.",
  404: `Unavailable here. Check the ID, ownership, recent history and v${buildVersion} server build.`,
  409: "Already taken or incompatible. Check the room, revision or account before retrying.",
  413: "Request too large. Strategy source is limited to 64 KiB.",
  429: "Local limit reached. Check pending Matches and wait before retrying.",
  503: "Workshop unavailable. Check the local services.",
}

// A single process acts for exactly one configured account. Tools can supply
// neither an origin nor credentials. Never follow a redirect or replay a write.
export class Workshop {
  private session: Promise<{ cookie: string; handle: string }> | undefined
  readonly origin: string
  constructor(private env: Record<string, string | undefined> = process.env) {
    const port = env.COWARDS_MCP_PORT ?? "3000"
    if (!/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535)
      throw new Problem("Invalid local port.")
    this.origin = "http://127.0.0.1:" + port
  }

  private async request(
    path: string,
    headers: Record<string, string>,
    body?: unknown,
  ) {
    let response: Response
    try {
      response = await globalThis.fetch(this.origin + "/api/" + path, {
        method: body === undefined ? "GET" : "POST",
        redirect: "manual",
        signal: AbortSignal.timeout(55000),
        headers: { "content-type": "application/json", ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
    } catch {
      throw new Problem(
        "Cannot reach the local friends server. Check pnpm serve:friends. Check history before repeating a write.",
        { code: "infrastructure" },
      )
    }
    if (!response.ok) {
      const { status } = response
      if (
        status === 404 &&
        path.startsWith("workshop/replay?") &&
        path.includes("&sequence=")
      )
        throw new Problem(
          "Match or public sequence unavailable. Use sequence 0, nextSequence or a query_replay hit. Sequence numbers may skip private events. Clear range limits and exact mode if set.",
          { status },
        )
      if (status === 404 && path.startsWith("local-competitions?id="))
        throw new Problem(
          "Competition unavailable. Check the ID with list_competitions. For earlier rules, start a fresh v4 room with create_competition.",
          { status },
        )
      if (status === 401) this.session = undefined
      if (status === 422 && path === "workshop/revisions") {
        const { validation } = z
          .object({ validation: StrategyRevisionValidationReportSchema })
          .parse(await response.json())
        throw new Problem("Invalid Strategy. No revision saved.", {
          status,
          validation,
        })
      }
      if (path === "workshop/sprites" && (status === 400 || status === 409))
        throw new Problem(
          status === 409
            ? "You already have a sprite set with that name. Use list_sprite_sets or choose a new name."
            : "Choose a set from your own library or check the sprite template.",
          { status },
        )
      const retryAfter = response.headers.get("retry-after")
      throw new Problem(
        messages[status] ??
          "Unexpected server response. Check history before repeating a write.",
        { status, ...(retryAfter ? { retryAfter } : {}) },
      )
    }
    return response
  }

  private async login(registration?: { handle: string; displayName: string }) {
    const { COWARDS_MCP_USERNAME: username, COWARDS_MCP_PASSWORD: password } =
      this.env
    if (!username || !password)
      throw new Problem(
        "Configure COWARDS_MCP_USERNAME and COWARDS_MCP_PASSWORD in the MCP server environment.",
      )
    const response = await this.request(
      registration ? "auth/sign-up" : "auth/sign-in",
      {},
      { username, password, ...registration },
    )
    const cookie = response.headers.get("set-cookie")?.split(";")[0]
    const { user } = z
      .object({ user: z.object({ handle: z.string().min(1) }) })
      .parse(await response.json())
    if (
      !cookie?.startsWith("cowards_session=") ||
      cookie === "cowards_session="
    )
      throw new Problem("Missing account session.")
    return { cookie, handle: user.handle }
  }

  private async authenticate(registration?: {
    handle: string
    displayName: string
  }) {
    if (registration && this.session)
      throw new Problem("Already signed in or connecting.")
    const session = (this.session ??= this.login(registration))
    try {
      return await session
    } catch (error) {
      if (this.session === session) this.session = undefined
      throw error
    }
  }

  async connect(registration: { handle: string; displayName: string }) {
    const { handle } = await this.authenticate(registration)
    return { handle, ranked: false }
  }

  async requestData<T>(
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ): Promise<T> {
    const { cookie, handle } = await this.authenticate()
    const response = await this.request(
      path,
      { cookie, "x-workshop-account": handle },
      body,
    )
    if (
      path.startsWith("account/revisions/") &&
      response.headers.get("content-type")?.startsWith("text/plain")
    )
      return schema.parse(await response.text())
    return schema.parse(await response.json())
  }
}

// Keep a mismatched response or an unsolicited disclosure out of tool output.
export async function readActivation(api: Workshop, query: InspectionRequest) {
  const trace = await api.requestData(
    "workshop/inspect",
    PracticeInspection,
    query,
  )
  if (
    trace.matchId !== query.matchId ||
    (["phase", "round", "activation", "soldier"] as const).some(
      (key) => query[key] !== undefined && query[key] !== trace.selected[key],
    ) ||
    (query.cycle !== undefined &&
      (trace.cycles.length !== 1 || trace.cycles[0]?.cycle !== query.cycle)) ||
    (!query.includeObjective && trace.objectivePayload !== undefined) ||
    (!query.includeMemory &&
      (trace.selection.strategyMemory ||
        trace.cycles.some((c) => c.observation?.soldierMemory)))
  )
    throw new Problem("Unexpected inspection response.")
  return trace
}

export async function readQuery(api: Workshop, filters: ReplayFilters) {
  const page = await api.requestData(
    "workshop/replay?match=" +
      encodeURIComponent(filters.matchId) +
      "&query=" +
      encodeURIComponent(JSON.stringify(filters)),
    ReplayPage,
  )
  if (
    page.perspective !== (filters.perspective ?? "spectator") ||
    page.matchId !== filters.matchId ||
    page.offset !== filters.offset ||
    page.events.length > filters.limit
  )
    throw new Problem("Unexpected replay page.")
  return page
}
export async function readDiagnostics(
  api: Workshop,
  args: { matchId: string; before?: string | undefined },
) {
  const report = await api.requestData("workshop/inspect", PracticeReport, {
    ...args,
    report: "diagnostics",
  })
  if (
    report.current.matchId !== args.matchId ||
    report.earlier?.matchId !== args.before ||
    !!args.before !== !!report.comparison
  )
    throw new Problem("Unexpected practice report.")
  return report
}

export async function readSetup(api: Workshop, args: PracticeSetupQuery) {
  const result = await api.requestData("workshop/inspect", PlaygroundRequest, {
    ...args,
    report: "playground",
  })
  if (
    !result.preview ||
    !result.revisionId ||
    result.draft ||
    result.setup.method !== "soldierBrain"
  )
    throw new Problem("Unexpected practice setup.")
  return { setup: result.setup, revisionId: result.revisionId, preview: true }
}

// Only decision kinds, coverage and public event anchors leave the full
// diagnostic report. Keep both sequences even when the numbers differ.
export function compactComparison(report: Diagnostics) {
  const { current, earlier, comparison } = report
  if (!earlier || !comparison) throw new Problem("Missing matched report.")
  const point = comparison.decision ?? comparison.board
  return {
    before: earlier.matchId,
    matchId: current.matchId,
    ...comparison,
    ...(point && {
      replays: [
        {
          matchId: earlier.matchId,
          sequence: point.before,
          perspective: earlier.perspective,
        },
        {
          matchId: current.matchId,
          sequence: point.after,
          perspective: current.perspective,
        },
      ],
    }),
  }
}
