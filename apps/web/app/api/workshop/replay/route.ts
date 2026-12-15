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
    const raw = await readPracticeChronicle(id, process.env)
    if (!raw) return missing()
    const data = buildReadyReplayFromStoredChronicle(
      parsePracticeChronicle(id, raw),
      { mode: "public" },
    )
    if (data.status !== "ready") return missing()
    const result = replayWindow(data, Number(sequence))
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
