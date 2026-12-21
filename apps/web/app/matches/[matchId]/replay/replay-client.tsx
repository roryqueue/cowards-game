"use client"

import { practiceFirstTeam } from "../../../workshop/replay-window.js"
import { revisionLabel } from "../../../workshop/local-draft.js"
import {
  memo,
  useCallback,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { advanceTrack, chanceCaption } from "./last-chance.js"
import { cinematicStops } from "./cinematic.js"
import { replayView } from "../../perspective.js"
import { revisionCoordinates } from "@cowards/spec/local-settings"
import type { Perspective } from "@cowards/spec/perspective"
import { buildPracticeReview } from "./practice-review.js"
import type { ReplayReadyDto } from "../../types.js"
import { buildReplayIntelligenceViewModel } from "../../../match-intelligence.js"
import { replayEvidenceRows } from "../../../matchsets/evidence-copy.js"
import {
  canShowOwnerDebug,
  formatTimelinePosition,
  getCurrentPositionSummary,
  getEventInspector,
  getInitialReplaySequence,
  getOwnerAwarenessGridInspection,
  getSoldierInactivityExplanation,
  getSoldierInspector,
  getTimelineEntryAt,
  groupTimelineEntries,
  stepReplayIndex,
} from "./replay-state.js"
import {
  firstReplayMoments,
  replayMomentSoldier,
  describeReplayMoment,
} from "./replay-board-model.js"
import practiceStyles from "./practice-review.module.css"
import { matchStory, type Moment } from "./match-story.js"
import { Scenery } from "./scenery.js"
import { presentation } from "./presentation.js"
import { usePresentation, Scoreboard } from "./presentation-controls.js"
import { activeCounts, caption, label, type Exchange } from "./exchanges.js"
import { EventSearch } from "./event-search.js"
import { StoryPanel, coachHref } from "./story-panel.js"
import { PracticeReviewPanel } from "./practice-review-panel.js"
import type { PracticeReview } from "./practice-review.js"
import { ReplayBoard } from "./replay-board.js"
import {
  defaultReplaySpeed,
  getPlaybackIntervalMs,
  replaySpeedOptions,
  type ReplaySpeedValue,
} from "./replay-playback.js"

import type { MatchSprites } from "@cowards/spec/local-sprites"
export interface ReplayClientProps {
  sprites?: MatchSprites | null
  sample?: "original" | "trained" | false
  data: ReplayReadyDto
  initialView?: Perspective
  initialSoldier?: string | undefined
  localMatch?: boolean
  practiceReview?: PracticeReview | null
  seats?: { id: string; bottom: string; top: string } | null
}

const shortId = (id: string): string =>
  id.length <= 18 ? id : `${id.slice(0, 10)}...${id.slice(-6)}`

const firstSoldierId = (data: ReplayReadyDto): string | null =>
  data.states[0]?.board.soldiers[0]?.id ?? null

type AnnotationFilter = "all" | string

export function ReplayClient({
  data: canonical,
  initialView = "spectator",
  initialSoldier,
  sample: recording = false,
  localMatch = false,
  practiceReview: originalReview,
  seats,
  sprites,
}: ReplayClientProps) {
  const [view, setView] = useState<Perspective>(initialView)
  const data = useMemo(() => replayView(canonical, view), [canonical, view])
  const practiceReview = useMemo(
    () =>
      originalReview && view === "top"
        ? buildPracticeReview(data)
        : originalReview,
    [data, view, originalReview],
  )
  const rivalView =
    data.mode === "owner" &&
    view !== "spectator" &&
    data.ownerPlayerId !==
      data.metadata[view === "top" ? "topPlayerId" : "bottomPlayerId"]
  const ids = data.projection.reproducibility.strategyRevisionIds
  const globalTop = revisionCoordinates(ids[1] ?? "") === "global-v1"
  const sample = Boolean(recording)
  const look = useMemo(
    () => presentation(data.metadata, sample, seats, sprites),
    [data.metadata, sample, seats, sprites],
  )
  const { preset, motion, controls } = usePresentation(localMatch, look)
  const [search, setSearch] = useState(false)
  const boardRef = useRef<HTMLDivElement>(null)
  const changeAt = (index: number) =>
    practiceReview?.changes.find(
      (change) =>
        change.index === index || change.confirmations.includes(index),
    )
  const initialIndex = data.timeline.findIndex(
    (entry) => entry.sequence === getInitialReplaySequence(data),
  )
  const [selectedIndex, setSelectedIndex] = useState(
    initialIndex >= 0 ? initialIndex : 0,
  )
  const moments = useMemo(() => firstReplayMoments(data), [data])
  const [preview, setPreview] = useState<number | null>(null)
  const comparing =
    preview !== null &&
    (changeAt(preview)?.index ?? preview) === selectedIndex + 1
  const story = useMemo(
    () => (localMatch ? matchStory(data) : null),
    [localMatch, data],
  )
  const [skip, setSkip] = useState(sample)
  const [cinematic, setCinematic] = useState(false)
  // Keep one canonical cursor for links, scrubbing, camera changes and tours.
  // Historical snapshot-only evidence may not have an event-by-event board.
  const playback = useMemo(() => {
    const { states, timeline } = canonical
    if (
      states.length < 2 ||
      states.length !== timeline.length ||
      states.some((state, i) => state.sequence !== timeline[i]?.sequence)
    )
      return null
    const track = advanceTrack(states, canonical.projection.events)
    const holds = new Map(
      cinematicStops(states, timeline, track).map((s) => [s.index, s.ms]),
    )
    return { track, holds }
  }, [canonical])
  const holds = playback?.holds
  const chance = playback?.track[selectedIndex]
  const [tour, setTour] = useState<{
    clips: Exchange[]
    clip: number
    beat: number
  } | null>(null)
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const update = () => setHidden(window.document.hidden)
    update()
    window.document.addEventListener("visibilitychange", update)
    return () => window.document.removeEventListener("visibilitychange", update)
  }, [])
  const [playing, setPlayback] = useState(false)
  const setPlaying = (value: boolean) => {
    setTour(null)
    setPlayback(value)
  }
  const jump = (m: Moment, before = false) => {
    setPlaying(false)
    setSelectedSoldierId(
      m.soldierId ?? replayMomentSoldier(data.timeline[m.index]!),
    )
    setPreview(before ? m.index : null)
    setSelectedIndex(before ? m.index - 1 : m.index)
    boardRef.current?.scrollIntoView({ block: "start" })
  }
  const startTour = (clips: Exchange[]) => {
    setCinematic(false)
    setPlayback(false)
    setTour({ clips, clip: 0, beat: 0 })
    boardRef.current?.scrollIntoView({ block: "start" })
  }
  const clip = tour?.clips[tour.clip]
  const beat = tour && clip?.beats[tour.beat]
  useEffect(() => {
    if (!tour || !clip || !beat || hidden) return
    setSelectedSoldierId(beat.focus)
    setPreview(beat.prompt ?? null)
    setSelectedIndex(beat.index)
    const timer = window.setTimeout(() => {
      if (tour.beat + 1 < clip.beats.length)
        setTour({ ...tour, beat: tour.beat + 1 })
      else if (tour.clip + 1 < tour.clips.length)
        setTour({ ...tour, clip: tour.clip + 1, beat: 0 })
      else setTour(null)
    }, beat.ms)
    return () => window.clearTimeout(timer)
  }, [tour, clip, beat, hidden])
  const rewind =
    story &&
    (clip && clip.end !== story.end
      ? clip
      : [...story.exchanges]
          .reverse()
          .find((c) => c.start <= (preview ?? selectedIndex)))
  const [selectedSoldierId, setSelectedSoldierId] = useState<string | null>(
    initialSoldier &&
      data.states[0]?.board.soldiers.some((s) => s.id === initialSoldier)
      ? initialSoldier
      : (changeAt(initialIndex)?.soldierId ??
          data.timeline[initialIndex]?.context.soldierId ??
          firstSoldierId(data)),
  )
  const [scrubbing, setScrubbing] = useState(false)
  const [ownerDebugVisible, setOwnerDebugVisible] = useState(false)
  const [playbackSpeed, setPlaybackSpeed] =
    useState<ReplaySpeedValue>(defaultReplaySpeed)
  const [annotationFilter, setAnnotationFilter] =
    useState<AnnotationFilter>("all")

  const selectedMark = chance?.marks.get(selectedSoldierId ?? "")
  const selectedEntry = getTimelineEntryAt(data, selectedIndex)
  const highlighted = comparing ? data.timeline[preview]! : selectedEntry
  const change = changeAt(comparing ? preview : selectedIndex)
  const activeChange =
    change?.soldierId === selectedSoldierId ? change : undefined
  const explanation = activeChange
    ? comparing
      ? activeChange.before
      : activeChange.after
    : describeReplayMoment(data, highlighted, comparing).replace(
        "A diamond marks STONE.",
        preset === "Arcade"
          ? "A grey statue marks STONE."
          : "A diamond marks STONE.",
      )
  const canCompare =
    comparing ||
    (story !== null && selectedIndex > 0) ||
    activeChange !== undefined ||
    moments.some(
      ({ index }) =>
        index > 0 && index === (comparing ? preview : selectedIndex),
    )
  const intelligence = useMemo(
    () => buildReplayIntelligenceViewModel(data),
    [data],
  )
  const summary = getCurrentPositionSummary(data, selectedEntry)
  const eventInspector = getEventInspector(selectedEntry)
  const soldierInspector = getSoldierInspector(
    data,
    selectedSoldierId,
    selectedEntry.sequence,
  )
  const soldierInactivityExplanation = getSoldierInactivityExplanation(
    data,
    selectedSoldierId,
    selectedEntry.sequence,
  )
  const awarenessGrid = getOwnerAwarenessGridInspection(data, selectedEntry)
  const groups = useMemo(
    () => groupTimelineEntries(data.timeline),
    [data.timeline],
  )
  const timelineEntryBySequence = useMemo(
    () => new Map(data.timeline.map((entry) => [entry.sequence, entry])),
    [data.timeline],
  )
  const playbackIntervalMs = cinematic
    ? (holds?.get(selectedIndex) ?? 380) / Number(playbackSpeed)
    : getPlaybackIntervalMs(playbackSpeed)
  const atEnd = selectedIndex === data.timeline.length - 1
  const togglePlayback = (watch: boolean) => {
    const start = !playing || watch !== cinematic
    setCinematic(watch)
    setPlaying(start)
    if (start) {
      setPreview(null)
      if (atEnd) setSelectedIndex(0)
    }
  }
  const ownerDebugAvailable = !rivalView && canShowOwnerDebug(data)
  const statusLabel =
    !rivalView && data.mode === "owner" ? "Owner debug" : "Public view"
  const countedState = data.competition?.countedState
  const evidenceRows = localMatch
    ? [
        { label: "status", value: "Local · Unranked" },
        {
          label: "Initial initiative",
          value: practiceFirstTeam(data) ?? "Unavailable",
        },
        {
          label: "arena",
          value: look.arena,
        },
        {
          label: "recording",
          value:
            "Playback reconstructs the public Chronicle. Private source, memory and objectives stay hidden.",
        },
        { label: "Chronicle hash", value: data.metadata.hash },
      ]
    : replayEvidenceRows(data)
  const displaySeats = (text: string) =>
    seats
      ? text
          .replaceAll(data.metadata.bottomPlayerId, "@" + seats.bottom)
          .replaceAll(data.metadata.topPlayerId, "@" + seats.top)
      : localMatch
        ? text
            .replaceAll(data.metadata.bottomPlayerId, "Blue")
            .replaceAll(data.metadata.topPlayerId, "Orange")
        : text
  const finalOutcome = localMatch
    ? displaySeats(
        getCurrentPositionSummary(data, data.timeline.at(-1)!).outcome,
      )
    : null
  const annotationCategories = useMemo(
    () => [
      "all",
      ...Array.from(
        new Set(
          intelligence.annotations.map((annotation) => annotation.category),
        ),
      ),
    ],
    [intelligence.annotations],
  )
  const filteredAnnotations =
    annotationFilter === "all"
      ? intelligence.annotations
      : intelligence.annotations.filter(
          (annotation) => annotation.category === annotationFilter,
        )

  useEffect(() => {
    if (!playing || hidden) {
      return
    }
    // Schedule once per committed position so a busy renderer cannot batch
    // several visible changes into a single update.
    const timer = window.setTimeout(() => {
      if (atEnd) {
        setPlayback(false)
        return
      }
      let next = selectedIndex + 1
      if (cinematic && holds) {
        while (next < data.timeline.length - 1 && !holds.has(next)) next++
      } else if (story && skip) {
        while (next < story.end && !story.visible.has(next)) next++
      }
      setSelectedIndex(next)
    }, playbackIntervalMs)
    return () => window.clearTimeout(timer)
  }, [
    data.timeline.length,
    playbackIntervalMs,
    playing,
    story,
    skip,
    hidden,
    selectedIndex,
    atEnd,
    cinematic,
    holds,
  ])

  const step = (direction: -1 | 1) => {
    setPlaying(false)
    setPreview(null)
    setSelectedIndex((current) =>
      stepReplayIndex(current, direction, data.timeline.length),
    )
  }

  const selectSequence = useCallback(
    (sequence: number) => {
      const index = data.timeline.findIndex(
        (entry) => entry.sequence === sequence,
      )
      if (index >= 0) {
        setTour(null)
        setPlayback(false)
        setPreview(null)
        setSelectedIndex(index)
      }
    },
    [data.timeline],
  )

  const tours = story && (
    <div className={practiceStyles.tour}>
      <button
        onClick={() => {
          setPlayback(false)
          if (tour !== null) setTour(null)
          else startTour(story.clips)
        }}
      >
        {tour !== null ? "Stop highlights" : "Play highlights"}
      </button>
      <button disabled={!rewind} onClick={() => rewind && startTour([rewind])}>
        Rewind exchange
      </button>
      <label>
        <input
          type="checkbox"
          checked={!cinematic && skip}
          disabled={cinematic}
          onChange={(e) => setSkip(e.target.checked)}
        />
        Skip idle events
      </label>
      <a
        href={
          "?sequence=" +
          selectedEntry.sequence +
          "&view=" +
          view +
          (selectedSoldierId
            ? "&soldier=" + encodeURIComponent(selectedSoldierId)
            : "")
        }
      >
        Link to #{selectedEntry.sequence}
      </a>
      {!sample &&
        data.metadata.matchId.startsWith(
          "match:match-set:workshop:practice:",
        ) &&
        data.metadata.matchId.split(":").length === 6 &&
        story.visible.has(selectedIndex) &&
        selectedEntry.privacy === "public" && (
          <a href={coachHref(data.metadata.matchId, selectedEntry.sequence)}>
            Coach this moment
          </a>
        )}
    </div>
  )
  const cinemaBar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (cinematic && playing)
      cinemaBar.current?.scrollIntoView({ block: "start" })
  }, [cinematic, playing])

  return (
    <main
      className="replay-page"
      data-local={localMatch || undefined}
      data-preset={preset}
      data-cinematic={cinematic || undefined}
    >
      <header className="replay-header">
        <div>
          <p className="replay-product-label">Coward&apos;s Game</p>
          <h1>Replay</h1>
          {localMatch && (
            <p className="replay-muted">
              {revisionLabel(
                ids[view === "top" ? 1 : 0] ?? "",
                view === "spectator",
              )}
            </p>
          )}
          {seats && (
            <p>
              Blue · @{seats.bottom} (A) / Orange · @{seats.top} (B)
            </p>
          )}
          {!localMatch && (
            <p className="replay-mono" title={data.metadata.matchId}>
              {shortId(data.metadata.matchId)}
            </p>
          )}
        </div>
        {localMatch && controls}
        <div className="replay-header-status">
          <span className="replay-status-chip">{statusLabel}</span>
          {countedState ? (
            <span className="replay-status-chip">
              {countedState.publicLabel}
            </span>
          ) : null}
          {!localMatch && (
            <span className="replay-muted">Public-safe projection</span>
          )}
          <div className="app-actions">
            {seats ? (
              <a href={"/competitions?id=" + seats.id}>Back to competition</a>
            ) : localMatch ? (
              <a href="/workshop">Workshop</a>
            ) : (
              <a href="/watch">Watch</a>
            )}
            <a href="/learn#trust">Trust</a>
          </div>
        </div>
      </header>

      <section className="replay-shell" aria-label="Match replay">
        <aside className="replay-rail" aria-label="Match metadata">
          {story && (
            <div className="replay-guide">
              <p className="replay-label">{look.arena} · Local · Unranked</p>
              <h2>Read the board</h2>
              <p>
                {preset === "Arcade"
                  ? "Two eyes mean down. If you see a back, the Soldier faces up. One eye means left or right."
                  : "Arrows show facing."}{" "}
                An ACTIVE enemy directly behind a Soldier at a Cycle check turns
                it to STONE.
              </p>
              <p>
                {preset === "Arcade"
                  ? "Grey statues are STONE and keep their last facing. A gold ring marks your selection."
                  : "Diamonds are STONE. A dark ring marks your selection."}
              </p>
              <p>
                Each activated Soldier must Advance once. Returns, turns and
                blocks spend a chance. Being pushed earns no credit.
              </p>
              <p>Select a Soldier to inspect its position and facing.</p>
            </div>
          )}
          {sample && (
            <p>
              <strong>Recorded Match · Smoke · v3 rules</strong> · Blue is
              Vanguard Pressure. Orange is Reckless.{" "}
              {recording === "original" ? (
                <>
                  This is the original opponent. New solo Matches use trained
                  Reckless.{" "}
                  <a href="/matches/vanguard-trained/replay">
                    Watch trained Reckless →
                  </a>{" "}
                </>
              ) : (
                <>
                  This opponent checks the edge before moving.{" "}
                  <a href="/matches/vanguard/replay">
                    Watch the original →
                  </a>{" "}
                </>
              )}
              <a href="/workshop?starter=1">Play this Strategy →</a>{" "}
              <a href="/workshop?starter=new">Start Scout with Stone cover →</a>
            </p>
          )}
          {localMatch && (
            <>
              <p className="replay-label">At this position</p>
              <p>{displaySeats(summary.outcome)}</p>
              {!story && (
                <details>
                  <summary>Final result</summary>
                  <p>{finalOutcome}</p>
                </details>
              )}
            </>
          )}
          <details open={!localMatch && !cinematic}>
            <summary>Match details and evidence</summary>
            <p className="replay-mono" title={data.metadata.matchId}>
              {shortId(data.metadata.matchId)}
            </p>
            <section
              className="replay-evidence-panel"
              aria-label="Replay evidence"
              data-testid="replay-evidence-panel"
            >
              <p className="replay-label">Evidence</p>
              <dl className="replay-details-grid">
                {evidenceRows.map((row) => (
                  <Fragment key={row.label}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </Fragment>
                ))}
              </dl>
            </section>
          </details>
          {!localMatch && (
            <>
              <p className="replay-label">Outcome</p>
              <p>{displaySeats(summary.outcome)}</p>
            </>
          )}
          <p className="replay-label">Events</p>
          <p>{data.metadata.eventCount}</p>
        </aside>

        <section className="replay-center" aria-label="Replay arena">
          {data.focus ? (
            <div
              className={`replay-focus-banner ${data.focus.fallback === "none" ? "" : "warning"}`}
              data-testid="replay-focus-banner"
            >
              <strong>{data.focus.label}</strong>
              <span>
                Sequence {data.focus.resolvedSequence}
                {data.focus.fallback === "none"
                  ? ""
                  : " · opened at Match start"}
              </span>
            </div>
          ) : null}

          {!localMatch && controls}
          <div
            className={practiceStyles.cameras}
            role="group"
            aria-label="Perspective"
          >
            {(["spectator", "bottom", "top"] as const).map((v) => (
              <button
                type="button"
                key={v}
                aria-pressed={view === v}
                onClick={() => {
                  setOwnerDebugVisible(false)
                  setView(v)
                }}
              >
                {v === "spectator"
                  ? "Spectator"
                  : look[v].side + " · " + look[v].name}
              </button>
            ))}
          </div>
          {view === "top" && globalTop && (
            <small>
              Rotated camera · This program used global coordinates. Choose
              Spectator for its recorded directions.
            </small>
          )}
          {holds && (
            <div ref={cinemaBar} className={practiceStyles.cinema}>
              <button
                type="button"
                className="primary"
                aria-pressed={cinematic}
                onClick={() => togglePlayback(true)}
              >
                {cinematic && playing
                  ? "Pause Cinematic"
                  : atEnd
                    ? "Replay Cinematic"
                    : cinematic && selectedIndex
                      ? "Resume Cinematic"
                      : "Play Cinematic"}
              </button>
              {cinematic ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setCinematic(false)
                      setSkip(false)
                      setPlaying(false)
                    }}
                  >
                    Full playback
                  </button>
                  <button
                    type="button"
                    onClick={() => selectSequence(data.timeline[0]!.sequence)}
                  >
                    Start
                  </button>
                </>
              ) : (
                <span>Watch every board change from here</span>
              )}
            </div>
          )}
          {!cinematic && tours}
          <div
            className={`replay-arena-placeholder ${localMatch ? practiceStyles.board : ""}`}
            aria-label="Replay board"
            ref={boardRef}
          >
            {(story || cinematic) && (
              <Scoreboard
                look={look}
                preset={preset}
                counts={activeCounts(data, selectedIndex)}
              />
            )}
            {(story || cinematic) && (
              <div className={practiceStyles.cue} data-caption="">
                <strong>
                  {tour
                    ? tour.clips.length === 1
                      ? "Rewind"
                      : "Highlight " +
                        (tour.clip + 1) +
                        " / " +
                        tour.clips.length
                    : (cinematic ? "Cinematic · " : "") +
                      "#" +
                      selectedEntry.sequence}
                </strong>
                <span>
                  {!comparing && atEnd
                    ? (story?.result ?? displaySeats(summary.outcome))
                    : ((!comparing && chance
                        ? chanceCaption(chance, (id) => label(data, id))
                        : undefined) ??
                      caption(
                        data,
                        comparing ? preview : selectedIndex,
                        comparing,
                      ))}
                </span>
              </div>
            )}
            <div className="replay-stage">
              {preset === "Arcade" && look.environment && (
                <Scenery environment={look.environment} />
              )}
              <ReplayBoard
                cinematic={cinematic}
                chance={chance}
                look={look}
                motion={motion}
                preset={preset}
                index={selectedIndex}
                interval={playing ? playbackIntervalMs : undefined}
                data={data}
                selectedSequence={selectedEntry.sequence}
                selectedSoldierId={selectedSoldierId}
                selectedEvent={selectedEntry}
                preferredVictimId={activeChange?.soldierId}
                scrubbing={scrubbing}
                onSelectSoldier={setSelectedSoldierId}
              />
            </div>
            {playback && preset === "Arcade" && (
              <div className={practiceStyles.chances}>
                <b>12</b> Chances to Advance <strong>✓</strong> Advanced{" "}
                <span>No Advance → {sample ? "STONE" : "FALLEN"}</span>
              </div>
            )}
          </div>

          <div className="replay-timeline" aria-label="Replay timeline panel">
            <label className="replay-label" htmlFor="replay-timeline">
              Replay timeline
            </label>
            <input
              id="replay-timeline"
              aria-label="Replay timeline"
              type="range"
              min={0}
              max={Math.max(data.timeline.length - 1, 0)}
              value={selectedIndex}
              onPointerDown={() => {
                setPlaying(false)
                setScrubbing(true)
              }}
              onPointerCancel={() => setScrubbing(false)}
              onPointerUp={() => setScrubbing(false)}
              onBlur={() => setScrubbing(false)}
              onChange={(event) => {
                setPlaying(false)
                setPreview(null)
                setSelectedIndex(Number(event.currentTarget.value))
              }}
            />
            <div className="replay-playback-controls">
              <button
                type="button"
                aria-label="Step back"
                onClick={() => step(-1)}
              >
                Step back
              </button>
              <button
                type="button"
                aria-label={playing ? "Pause replay" : "Play replay"}
                onClick={() => togglePlayback(cinematic)}
              >
                {playing ? "Pause replay" : "Play replay"}
              </button>
              <button
                type="button"
                aria-label="Step forward"
                onClick={() => step(1)}
              >
                Step forward
              </button>
              <label
                className="replay-speed-control"
                htmlFor="replay-playback-speed"
              >
                <span className="replay-label">Speed</span>
                <select
                  id="replay-playback-speed"
                  aria-label="Replay speed"
                  value={playbackSpeed}
                  onChange={(event) =>
                    setPlaybackSpeed(
                      event.currentTarget.value as ReplaySpeedValue,
                    )
                  }
                >
                  {replaySpeedOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {cinematic && tours}
          {localMatch && data.mode === "public" && (
            <details
              className={practiceStyles.panel}
              onToggle={(e) => setSearch(e.currentTarget.open)}
            >
              <summary>Search replay events</summary>
              {search && (
                <EventSearch
                  view={view}
                  data={canonical}
                  onJump={(sequence) => {
                    selectSequence(sequence)
                    boardRef.current?.scrollIntoView({ block: "start" })
                  }}
                />
              )}
            </details>
          )}
          {story && (
            <StoryPanel story={story} sample={sample} data={data} jump={jump} />
          )}
          <section className="replay-moments" aria-label="Read the board">
            <div className="replay-jumps">
              {moments.map(({ label, index }) => (
                <button
                  key={label}
                  type="button"
                  disabled={index < 0}
                  aria-pressed={
                    index >= 0 &&
                    index === (comparing ? preview : selectedIndex)
                  }
                  title={
                    index < 0
                      ? `No ${label} in this Match`
                      : `Jump to the first ${label}`
                  }
                  onClick={() => {
                    const event = data.timeline[index]!
                    setSelectedSoldierId(replayMomentSoldier(event))
                    selectSequence(event.sequence)
                    if (story)
                      boardRef.current?.scrollIntoView({ block: "start" })
                  }}
                >
                  First {label}
                </button>
              ))}
            </div>
            <div className="replay-reading">
              <p>
                {comparing && story
                  ? caption(data, preview, true)
                  : explanation}
              </p>
              {canCompare && (
                <button
                  type="button"
                  onClick={() => {
                    setPlaying(false)
                    const resultIndex = activeChange?.index ?? selectedIndex
                    setSelectedSoldierId(
                      activeChange?.soldierId ??
                        replayMomentSoldier(highlighted),
                    )
                    setPreview(comparing ? null : selectedIndex)
                    setSelectedIndex(comparing ? preview : resultIndex - 1)
                    if (story)
                      boardRef.current?.scrollIntoView({ block: "start" })
                  }}
                >
                  {comparing ? "Show result" : "See before"}
                </button>
              )}
            </div>
          </section>

          {practiceReview && (
            <details open={!story && !cinematic}>
              <summary>Practice changes</summary>
              <PracticeReviewPanel
                review={practiceReview}
                current={activeChange}
                onJump={(target) => {
                  setSelectedSoldierId(target.soldierId)
                  selectSequence(target.sequence)
                  boardRef.current?.scrollIntoView({ block: "start" })
                }}
              />
            </details>
          )}

          <div className="replay-position-panel">
            <p className="replay-label">Current position</p>
            <p className="replay-position">
              {formatTimelinePosition(selectedEntry)}
            </p>
            <p className="replay-muted">
              Sequence {selectedEntry.sequence} · {selectedEntry.type}
            </p>
          </div>

          {!localMatch && !cinematic && (
            <section
              className="replay-intelligence-panel"
              aria-label="Replay intelligence annotations"
              data-testid="replay-intelligence-panel"
            >
              <div className="app-section-header compact">
                <div>
                  <p className="replay-label">
                    {intelligence.availability} evidence ·{" "}
                    {intelligence.confidence} confidence
                  </p>
                  <h2>Timeline Intelligence</h2>
                </div>
              </div>
              <p>{intelligence.headline}</p>
              <p className="replay-muted">{intelligence.summary}</p>
              <div
                className="replay-annotation-filters"
                aria-label="Annotation filters"
              >
                {annotationCategories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={annotationFilter === category}
                    onClick={() => setAnnotationFilter(category)}
                  >
                    {category}
                  </button>
                ))}
              </div>
              <div className="replay-annotation-list">
                {filteredAnnotations.length ? (
                  filteredAnnotations.map((annotation) => (
                    <article
                      key={`${annotation.category}:${annotation.sequence}`}
                      className="replay-annotation-row"
                    >
                      <button
                        type="button"
                        onClick={() => selectSequence(annotation.sequence)}
                      >
                        <strong>{annotation.label}</strong>
                        <span>
                          #{annotation.sequence} · {annotation.round} ·{" "}
                          {annotation.activation} · {annotation.cycle}
                        </span>
                      </button>
                      <a href={annotation.href}>Open focus</a>
                    </article>
                  ))
                ) : (
                  <p className="replay-muted">
                    No public annotations match this filter.
                  </p>
                )}
              </div>
            </section>
          )}

          <div className="replay-event-list" aria-label="Timeline events">
            {groups.map((round) => (
              <div key={round.label} className="replay-event-group">
                <p className="replay-label">{round.label}</p>
                {round.activations.map((activation) => (
                  <ActivationEvents
                    key={`${round.label}:${activation.label}`}
                    activation={activation}
                    timelineEntryBySequence={timelineEntryBySequence}
                    current={
                      activation.events.some(
                        (e) => e.sequence === selectedEntry.sequence,
                      )
                        ? selectedEntry.sequence
                        : null
                    }
                    selectSequence={selectSequence}
                  />
                ))}
              </div>
            ))}
          </div>
        </section>

        <aside className="replay-rail" aria-label="Replay inspector">
          <details open={!localMatch && !cinematic}>
            <summary>Match-end statistics</summary>
            <section
              className="replay-tactical-panels"
              aria-label="Replay tactical panels"
              data-testid="replay-tactical-panels"
            >
              <p className="replay-label">Tactical Panels</p>
              {intelligence.panels.map((panel) => (
                <article className="replay-tactical-panel" key={panel.id}>
                  <strong>
                    {panel.title}
                    {localMatch &&
                      (panel.id === "action-mix"
                        ? " · Full Match"
                        : " · Match end")}
                  </strong>
                  <p className="replay-muted">{panel.summary}</p>
                  <dl className="replay-details-grid">
                    {panel.metrics.map((metric) => (
                      <Fragment key={`${panel.id}:${metric.label}`}>
                        <dt>{metric.label}</dt>
                        <dd
                          className={
                            metric.tone
                              ? `result-tone-${metric.tone}`
                              : undefined
                          }
                        >
                          {typeof metric.value === "string"
                            ? displaySeats(metric.value)
                            : metric.value}
                        </dd>
                      </Fragment>
                    ))}
                  </dl>
                </article>
              ))}
            </section>

            <section
              className="replay-soldier-status-panel"
              aria-label="Soldier status intelligence"
            >
              <p className="replay-label">
                Soldier Status{localMatch && " · Match end"}
              </p>
              <div className="replay-soldier-status-list">
                {intelligence.soldiers.map((soldier) => (
                  <button
                    key={soldier.id}
                    type="button"
                    aria-pressed={soldier.id === selectedSoldierId}
                    onClick={() => setSelectedSoldierId(soldier.id)}
                  >
                    <strong>{soldier.label}</strong>
                    <span>
                      {soldier.status} · {soldier.lastVisiblePosition}
                    </span>
                    <small>{soldier.recentPublicEvents}</small>
                  </button>
                ))}
              </div>
            </section>
          </details>
          <section>
            <p className="replay-label">Inspector</p>
            <dl className="replay-details-grid">
              <dt>Round</dt>
              <dd>{summary.round}</dd>
              <dt>Activation</dt>
              <dd>{summary.activation}</dd>
              <dt>Event</dt>
              <dd>{summary.currentEvent}</dd>
              <dt>Side</dt>
              <dd>{displaySeats(summary.activeSide)}</dd>
            </dl>
          </section>

          {soldierInspector ? (
            <section>
              <p className="replay-label">
                Soldier {soldierInspector.shortLabel}
              </p>
              <dl className="replay-details-grid">
                <dt>ID</dt>
                <dd title={soldierInspector.fullId}>
                  {soldierInspector.fullId}
                </dd>
                <dt>Owner</dt>
                <dd>{displaySeats(soldierInspector.owner)}</dd>
                <dt>Status</dt>
                <dd>{soldierInspector.status}</dd>
                {selectedMark !== undefined && (
                  <>
                    <dt>Activation</dt>
                    <dd>
                      {typeof selectedMark === "number"
                        ? selectedMark +
                          (selectedMark === 1 ? " chance" : " chances") +
                          " to Advance"
                        : selectedMark === "expired"
                          ? "No Advance"
                          : "Advanced"}
                    </dd>
                  </>
                )}
                <dt>Position</dt>
                <dd>{soldierInspector.position}</dd>
                <dt>Facing</dt>
                <dd>{soldierInspector.facing}</dd>
              </dl>
            </section>
          ) : null}

          {ownerDebugAvailable ? (
            <section>
              <label className="replay-debug-toggle">
                <input
                  data-testid="replay-owner-debug-toggle"
                  type="checkbox"
                  checked={ownerDebugVisible}
                  onChange={(event) =>
                    setOwnerDebugVisible(event.currentTarget.checked)
                  }
                />
                Owner debug
              </label>
              {ownerDebugVisible && !rivalView ? (
                <>
                  <div
                    className="replay-explanation-panel"
                    data-cause-code={
                      soldierInactivityExplanation?.causeCode ?? "NONE"
                    }
                    data-testid="replay-soldier-inactivity-explanation"
                  >
                    <p className="replay-label">Why this Soldier did nothing</p>
                    {soldierInactivityExplanation ? (
                      <dl className="replay-details-grid">
                        <dt>Cause</dt>
                        <dd>{soldierInactivityExplanation.label}</dd>
                        <dt>Code</dt>
                        <dd>{soldierInactivityExplanation.causeCode}</dd>
                        <dt>Next</dt>
                        <dd>{soldierInactivityExplanation.remediation}</dd>
                        <dt>Source event</dt>
                        <dd>
                          #{soldierInactivityExplanation.sourceEventSequence}
                        </dd>
                      </dl>
                    ) : (
                      <p className="replay-muted">
                        No inactivity explanation for this Soldier at this
                        position.
                      </p>
                    )}
                  </div>
                  {awarenessGrid ? (
                    <div
                      className="replay-awareness-grid"
                      aria-label="Awareness Grid"
                    >
                      <p className="replay-label">Awareness Grid</p>
                      <p className="replay-muted">
                        {awarenessGrid.soldierId} · Cycle{" "}
                        {awarenessGrid.cycle ?? "unknown"}
                      </p>
                      <div className="replay-awareness-cells">
                        {awarenessGrid.cells.map((cell) => (
                          <div
                            key={cell.key}
                            className="replay-awareness-cell"
                            title={`dx ${cell.dx}, dy ${cell.dy}`}
                          >
                            <span>{cell.contents}</span>
                            {cell.facing ? <small>{cell.facing}</small> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  <pre className="replay-debug-panel">
                    {JSON.stringify(data.projection.ownerPrivate, null, 2)}
                  </pre>
                </>
              ) : null}
            </section>
          ) : null}

          <section>
            <p className="replay-label">Selected event</p>
            <dl className="replay-details-grid">
              <dt>Type</dt>
              <dd>{eventInspector.type}</dd>
              <dt>Sequence</dt>
              <dd>{eventInspector.sequence}</dd>
              <dt>Context</dt>
              <dd>{eventInspector.context}</dd>
              {selectedEntry.type === "ACTION_EMITTED" && (
                <>
                  <dt>Action</dt>
                  <dd>{JSON.stringify(selectedEntry.payload)}</dd>
                </>
              )}
              <dt>Privacy</dt>
              <dd>{eventInspector.privacyLabel}</dd>
            </dl>
          </section>

          <div className="replay-soldier-buttons" aria-label="Soldiers">
            {data.states[0]?.board.soldiers.map((soldier) => (
              <button
                key={soldier.id}
                type="button"
                aria-pressed={soldier.id === selectedSoldierId}
                onClick={() => setSelectedSoldierId(soldier.id)}
              >
                {localMatch
                  ? displaySeats(soldier.ownerPlayerId) +
                    " Soldier " +
                    soldier.id.split("-").at(-1)
                  : "Soldier " +
                    soldier.ownerPlayerId +
                    ":" +
                    soldier.id.split(":").at(-1)}
              </button>
            ))}
          </div>
        </aside>
      </section>
    </main>
  )
}

// Long local recordings can have thousands of buttons. Only the old and
// new Activation need a different aria-current on a playback tick.
const ActivationEvents = memo(function ActivationEvents({
  activation,
  timelineEntryBySequence,
  current,
  selectSequence,
}: {
  activation: ReturnType<
    typeof groupTimelineEntries
  >[number]["activations"][number]
  timelineEntryBySequence: Map<number, ReplayReadyDto["timeline"][number]>
  current: number | null
  selectSequence: (sequence: number) => void
}) {
  return (
    <div>
      <p className="replay-muted">{activation.label}</p>
      {activation.events.map((event) => {
        const timelineEntry = timelineEntryBySequence.get(event.sequence)
        return (
          <button
            key={event.sequence}
            type="button"
            aria-label={`Timeline event ${event.sequence}: ${timelineEntry?.type ?? "UNKNOWN"}`}
            aria-current={event.sequence === current ? "step" : undefined}
            className="replay-event-row"
            onClick={() => selectSequence(event.sequence)}
          >
            <span>{event.label}</span>
            <span>#{event.sequence}</span>
          </button>
        )
      })}
    </div>
  )
})
