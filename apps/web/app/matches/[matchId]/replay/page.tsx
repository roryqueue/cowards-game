import {
  isPracticeMatch,
  readDuelSeats,
} from "../../../../lib/local-workshop.js"
import { readMatchSprites } from "../../../../lib/workshop-read-service-adapter.js"
import { buildPracticeReview } from "./practice-review.js"
import { getMatchReplay } from "../../server.js"
import { resolveOwnerDebugReplayOptions } from "./owner-debug.js"
import { programFrame } from "../../perspective.js"
import { ReplayClient } from "./replay-client.js"
import { ReplayUnavailable } from "./replay-unavailable.js"
import type { AnalyticsReplayMomentType } from "@cowards/spec"
import type { ReplayFocusRequest } from "../../types.js"
import type { JSX } from "react"

export const dynamic = "force-dynamic"

interface ReplayPageProps {
  params: Promise<{ matchId: string }> | { matchId: string }
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>
}

const replayMoments = new Set<AnalyticsReplayMomentType>([
  "BACKSTAB",
  "CONTRACTION",
  "NO_ADVANCE_CLEANUP",
  "FALL",
  "DECISIVE_PUSH",
  "LATE_CYCLE_STABILIZATION",
])

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

const resolveReplayFocus = (
  searchParams: Record<string, string | string[] | undefined> | undefined,
): ReplayFocusRequest | undefined => {
  const moment = single(searchParams?.moment)
  const sequence = single(searchParams?.sequence)
  const parsedSequence =
    sequence === undefined || !/^\d+$/.test(sequence)
      ? undefined
      : Number.parseInt(sequence, 10)
  const focus: ReplayFocusRequest = {
    ...(moment && replayMoments.has(moment as AnalyticsReplayMomentType)
      ? { moment: moment as AnalyticsReplayMomentType }
      : {}),
    ...(parsedSequence !== undefined &&
    Number.isInteger(parsedSequence) &&
    parsedSequence >= 0
      ? { sequence: parsedSequence }
      : {}),
  }
  return focus.moment || focus.sequence !== undefined ? focus : undefined
}

export default async function ReplayPage({
  params,
  searchParams,
}: ReplayPageProps): Promise<JSX.Element> {
  const resolvedParams = await Promise.resolve(params)
  const resolvedSearchParams =
    searchParams === undefined ? undefined : await Promise.resolve(searchParams)
  const sample =
    process.env.COWARDS_LOCAL_WORKSHOP !== "1"
      ? false
      : resolvedParams.matchId === "vanguard"
        ? "original"
        : resolvedParams.matchId === "vanguard-trained"
          ? "trained"
          : false
  const view = single(resolvedSearchParams?.view)
  const data = sample
    ? (await import("../../../learn/recording.js")).firstRecording(
        resolveReplayFocus(resolvedSearchParams),
        sample,
      )
    : await getMatchReplay(resolvedParams.matchId, {
        ...resolveOwnerDebugReplayOptions(resolvedSearchParams),
        focus: resolveReplayFocus(resolvedSearchParams),
      })

  if (data.status === "unavailable") {
    return <ReplayUnavailable data={data} />
  }

  const localMatch = isPracticeMatch(data.metadata.matchId, process.env)
  const practiceReview = localMatch ? buildPracticeReview(data) : null
  const [seats, sprites] = await Promise.all([
    readDuelSeats(data.metadata.matchId).catch(() => null),
    localMatch
      ? readMatchSprites(data.metadata.matchId).catch(() => null)
      : null,
  ])
  const local = "player:workshop-local"
  const own = data.ownerPlayerId ?? local
  const initialView =
    view === "top" || view === "bottom" || view === "spectator"
      ? view
      : view === "program" || data.mode === "owner"
        ? programFrame(data, own).perspective
        : view === "player" &&
            [data.metadata.topPlayerId, data.metadata.bottomPlayerId].includes(
              local,
            )
          ? data.metadata.topPlayerId === local
            ? "top"
            : "bottom"
          : "spectator"
  // Never serialize owner debug data into a rival camera link.
  const rival =
    data.mode === "owner" &&
    initialView !== "spectator" &&
    own !==
      data.metadata[initialView === "top" ? "topPlayerId" : "bottomPlayerId"]
  const playback = rival
    ? await getMatchReplay(resolvedParams.matchId, {
        focus: resolveReplayFocus(resolvedSearchParams),
      })
    : data
  if (playback.status === "unavailable")
    return <ReplayUnavailable data={playback} />
  return (
    <ReplayClient
      initialView={initialView}
      initialSoldier={single(resolvedSearchParams?.soldier)}
      sample={sample}
      data={playback}
      localMatch={localMatch}
      practiceReview={
        rival && localMatch ? buildPracticeReview(playback) : practiceReview
      }
      seats={seats}
      sprites={sprites}
    />
  )
}
