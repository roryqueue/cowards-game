import {
  isPracticeMatch,
  readPracticeChronicle,
} from "../../../../lib/local-workshop.js"
import {
  buildReadyReplayFromStoredChronicle,
  parsePracticeChronicle,
} from "../../../matches/replay-ready.js"
import { replayWindow } from "../../../workshop/replay-window.js"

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
    return result
      ? Response.json(result, { headers: { "cache-control": "no-store" } })
      : missing()
  } catch {
    return Response.json(
      { error: "Replay could not be verified." },
      { status: 503 },
    )
  }
}
