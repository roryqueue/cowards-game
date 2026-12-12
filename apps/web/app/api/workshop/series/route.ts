import { readPracticeSeriesHistory } from "../../../../lib/local-workshop.js"

export async function GET() {
  try {
    const series = await readPracticeSeriesHistory()
    if (!series) return new Response(null, { status: 404 })
    return Response.json(
      { series },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch {
    return Response.json(
      { error: "Practice history is unavailable." },
      { status: 503 },
    )
  }
}
