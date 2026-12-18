import { ReplayQuery, replayPerspective } from "@cowards/spec"
import { queryReplay } from "../../../workshop/replay-query.js"
import {
  isPracticeMatch,
  readPracticeChronicle,
} from "../../../../lib/local-workshop.js"
import {
  buildReadyReplayFromStoredChronicle,
  parsePracticeChronicle,
} from "../../../matches/replay-ready.js"
import { spriteName } from "@cowards/spec/local-sprites"
import { readMatchSprites } from "../../../../lib/workshop-read-service-adapter.js"
import { replayWindow, scouting } from "../../../workshop/replay-window.js"

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams
  const id = params.get("match")
  const sequence = params.get("sequence") ?? "0"
  const missing = () =>
    Response.json(
      { error: "Completed local Match or public sequence unavailable." },
      { status: 404 },
    )
  if (!id || !isPracticeMatch(id, process.env) || !/^\d{1,9}$/.test(sequence))
    return missing()
  try {
    const query = params.get("query")
    const filters =
      query && query.length <= 1024
        ? ReplayQuery.safeParse(JSON.parse(query))
        : null
    if (query !== null && (!filters?.success || filters.data.matchId !== id))
      return missing()
    const raw = await readPracticeChronicle(id, process.env)
    if (!raw) return missing()
    const data = buildReadyReplayFromStoredChronicle(
      parsePracticeChronicle(id, raw),
      { mode: "public" },
    )
    if (data.status !== "ready") return missing()
    if (filters?.success)
      return Response.json(queryReplay(data, filters.data), {
        headers: { "cache-control": "no-store" },
      })
    const view = replayPerspective.safeParse(
      params.get("perspective") ?? "spectator",
    )
    if (!view.success) return missing()
    const through = params.get("through")
    if (
      through !== null &&
      (!/^\d{1,9}$/.test(through) || Number(through) < Number(sequence))
    )
      return missing()
    const result = replayWindow(data, Number(sequence), view.data, {
      recover: params.get("recover") === "1",
      ...(through !== null && { through: Number(through) }),
    })
    if (!result) return missing()
    const choices = await readMatchSprites(id).catch(() => null)
    const sprites = choices
      ? {
          bottom: choices.bottom ? spriteName(choices.bottom) : "Automatic",
          top: choices.top ? spriteName(choices.top) : "Automatic",
        }
      : undefined
    return Response.json(
      {
        ...result,
        sprites,
        ...(params.get("scout") === "1" ? { scouting: scouting(data) } : {}),
      },
      { headers: { "cache-control": "no-store" } },
    )
  } catch {
    return Response.json(
      { error: "Replay could not be verified." },
      { status: 503 },
    )
  }
}
