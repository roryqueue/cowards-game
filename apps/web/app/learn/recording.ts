import original from "./vanguard.json" with { type: "json" }
import trained from "./trained.json" with { type: "json" }
import type { ReplayFocusRequest, ReplayReadyDto } from "../matches/types.js"
import {
  buildReadyReplayFromPublicEvidence,
  replayBoardRealismError,
} from "../matches/replay-ready.js"

// A public projection and the changes of position from the same validated
// replay iterator. Reuse each unchanged board until the next recorded change.
export function firstRecording(
  focus?: ReplayFocusRequest,
  version: "original" | "trained" = "original",
) {
  const sample = version === "original" ? original : trained
  const { metadata, projection, frames } = sample as unknown as Pick<
    ReplayReadyDto,
    "metadata" | "projection"
  > & { frames: ReplayReadyDto["states"] }
  const data = buildReadyReplayFromPublicEvidence({
    metadata,
    projection,
    options: { focus },
  })
  if (data.status !== "ready") return data
  let frame = 0
  const states = data.timeline.map(({ sequence }) => {
    if (frames[frame + 1]?.sequence === sequence) frame++
    return { ...frames[frame]!, sequence }
  })
  if (replayBoardRealismError(states, metadata.arenaVariantId))
    throw new Error("Invalid sample positions")
  return { ...data, states }
}
