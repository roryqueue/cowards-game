"use client"

import { DiagnosticsPanel } from "./diagnostics.js"

import { ActivationPanel } from "./activation-panel.js"
import styles from "./practice.module.css"
import { Challenges } from "./challenges.js"
import { useEffect, useRef, useState } from "react"
import type {
  MatchSetPresetId,
  PracticeSeries,
  SeriesRef,
  WorkshopRevisionSummary,
} from "./types.js"
import {
  canCompareRuns,
  comparePracticeSeries,
  practiceEvents,
  seriesStats,
  seriesReviewTarget,
} from "./practice-results.js"
import { getReplayHref, isTerminalTestStatus } from "./workshop-client-state.js"

function useSeries(id: string) {
  const [result, setResult] = useState<PracticeSeries | null>(null)
  const [error, setError] = useState("")
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    let timer: number
    async function read() {
      try {
        const response = await fetch(
          "/api/workshop/tests/" + encodeURIComponent(id),
          { cache: "no-store", signal: controller.signal },
        )
        if (!response.ok) throw new Error()
        const data = (await response.json()) as PracticeSeries
        if (controller.signal.aborted) return
        if (data.matchSetId !== id || !data.conditions) throw new Error()
        setResult(data)
        setError("")
        if (isTerminalTestStatus(data.status)) return
      } catch {
        if (controller.signal.aborted) return
        setError(id)
      }
      timer = window.setTimeout(read, 3000)
    }
    void read()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [id])
  return {
    series: result?.matchSetId === id ? result : null,
    unavailable: Boolean(id) && error === id,
  }
}

function Results({
  signedIn,
  series,
  baseline,
  onRematch,
}: {
  signedIn: boolean
  onRematch: (opponent: string) => void
  series: PracticeSeries
  baseline: PracticeSeries | null
}) {
  const [inspection, setInspection] = useState("")
  const { results, finished, wins, losses, draws, errors } = seriesStats(series)
  const comparison = baseline && comparePracticeSeries(series, baseline)
  const groups = Array.from(new Set(series.conditions.map((c) => c.opponent)))
  const completed = isTerminalTestStatus(series.status)
  const totals =
    series.status === "complete" && practiceEvents(series.conditions)
  const metrics = [
    ["backstabs", "Backstabs suffered"],
    ["falls", "Falls"],
    ["noAdvance", "removed for no Advance"],
    ["chosenStone", "Chose STONE"],
    ["violations", "Runtime violations"],
  ] as const
  const target = seriesReviewTarget(series, comparison?.changes)
  const focus = target?.index ?? -1
  const position = series.conditions[focus]
  const replay = series.matches[focus]
  const sequence = position?.review?.firstSequence

  return (
    <>
      <div className="series-score" role="status">
        <strong>
          {wins} W · {losses} L · {draws} D
        </strong>
        <span>
          {finished} / {series.matchCount} finished
        </span>
        <progress
          aria-label="Matches finished"
          max={series.matchCount}
          value={finished}
        />
      </div>
      {errors > 0 && (
        <p role="alert">
          {errors} system {errors === 1 ? "error" : "errors"} excluded. Every
          Match must finish successfully to compare revisions.
        </p>
      )}
      {comparison && baseline ? (
        <p className="series-delta">
          {series.rematchOpponent && (
            <>
              {groups[0]} · Comparing only these four positions
              <br />
            </>
          )}
          <strong>
            {comparison.winDelta > 0 ? "+" : ""}
            {comparison.winDelta}{" "}
            {Math.abs(comparison.winDelta) === 1 ? "win" : "wins"}
          </strong>{" "}
          vs. {comparison.before.wins} W · {comparison.before.losses} L ·{" "}
          {comparison.before.draws} D
          <br />
          {comparison.improved} improved · {comparison.worse} worsened ·{" "}
          {series.matchCount - comparison.improved - comparison.worse} unchanged
          <br />
          <a
            href={`/workshop?series=${encodeURIComponent(series.matchSetId)}&baseline=${encodeURIComponent(baseline.matchSetId)}#practice-series`}
            target="_blank"
            rel="noopener"
          >
            Open this comparison ↗
          </a>
        </p>
      ) : baseline && !errors ? (
        <p className="workshop-muted">
          {completed && isTerminalTestStatus(baseline.status)
            ? "Comparison unavailable. Both runs need complete results against the same opponent revisions."
            : "The comparison will appear when both runs finish."}
        </p>
      ) : null}
      {totals && (
        <details
          className="series-events"
          open={Boolean(series.rematchOpponent)}
        >
          <summary>Your events across {series.matchCount} Matches</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">Event</th>
                {comparison?.events && <th scope="col">Before</th>}
                <th scope="col">Now</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map(([key, label]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  {comparison?.events && <td>{comparison.events[key]}</td>}
                  <td>{totals[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="workshop-muted">
            A Soldier can appear in multiple events.
          </p>
        </details>
      )}
      {target && position && replay && (
        <div className="series-focus">
          <strong>
            {position.opponent} · {target.count}{" "}
            {target.setbacks
              ? target.count === 1
                ? "worse result"
                : "worse results"
              : target.count === 1
                ? "loss"
                : "losses"}
          </strong>
          <span>
            {position.side === "bottom" ? "Position A" : "Position B"} ·{" "}
            {position.first ? "You first" : "Opponent first"}
          </span>
          <a
            href={
              getReplayHref(replay.matchId) +
              (sequence ? "?view=program&sequence=" + sequence : "?view=player")
            }
            target="_blank"
            rel="noopener"
          >
            {sequence ? "Review the first event" : "Watch from the start"} ↗
          </a>
        </div>
      )}
      <p className="workshop-muted">
        {!series.rematchOpponent &&
          "Expand an opponent for each starting position. "}
        Review jumps to your first STONE, fall or runtime violation.
      </p>
      <div className="series-groups">
        {groups.map((opponent) => {
          const indexes = series.conditions.flatMap((c, index) =>
            c.opponent === opponent ? [index] : [],
          )
          return (
            <details key={opponent} open={Boolean(series.rematchOpponent)}>
              <summary>
                <span>{opponent}</span>
                <span className="series-strip">
                  {indexes.map((index) => {
                    const result = results[index]!
                    return (
                      <span
                        key={index}
                        className={"series-cell " + result}
                        title={result}
                        aria-label={result}
                      >
                        {result === "Queued"
                          ? "·"
                          : result === "Running"
                            ? "…"
                            : result === "Error"
                              ? "!"
                              : result[0]}
                      </span>
                    )
                  })}
                </span>
              </summary>
              {!series.rematchOpponent && (
                <button
                  className="series-choose"
                  type="button"
                  onClick={() => onRematch(opponent)}
                >
                  Set up rematch with {opponent}
                </button>
              )}
              {indexes.map((index) => {
                const c = series.conditions[index]!
                const match = series.matches[index]!
                const review = c.review
                const events = review
                  ? [
                      review.backstabs &&
                        `${review.backstabs} Backstab${review.backstabs === 1 ? "" : "s"} suffered`,
                      review.falls &&
                        `${review.falls} fall${review.falls === 1 ? "" : "s"}`,
                      review.noAdvance &&
                        `${review.noAdvance} removed for no Advance`,
                      review.chosenStone && `${review.chosenStone} chose STONE`,
                      review.violations &&
                        `${review.violations} runtime violation${review.violations === 1 ? "" : "s"}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : ""
                const href = getReplayHref(match.matchId)
                const old = comparison?.matches[index]
                return (
                  <div key={match.matchId} className="series-condition">
                    <div>
                      <span>
                        {c.side === "bottom" ? "Position A" : "Position B"} ·{" "}
                        {c.first ? "You first" : "Opponent first"}
                      </span>
                      <strong>
                        {comparison && (
                          <>{comparison.before.results[index]} → </>
                        )}
                        {results[index]}
                      </strong>
                    </div>
                    {events && <p className="workshop-muted">{events}</p>}
                    {match.hasReplay && (
                      <div className="series-links">
                        {signedIn && (
                          <button
                            type="button"
                            aria-expanded={inspection === match.matchId}
                            onClick={() =>
                              setInspection(
                                inspection === match.matchId
                                  ? ""
                                  : match.matchId,
                              )
                            }
                          >
                            {inspection === match.matchId
                              ? "Close inspection"
                              : "Inspect Activation"}
                          </button>
                        )}
                        <a
                          href={href + "?view=player"}
                          target="_blank"
                          rel="noopener"
                        >
                          Replay
                        </a>
                        {review && review.firstSequence > 0 && (
                          <a
                            href={
                              href +
                              "?view=program&sequence=" +
                              review.firstSequence
                            }
                            target="_blank"
                            rel="noopener"
                          >
                            Review event
                          </a>
                        )}
                        {comparison && old && (
                          <a
                            href={getReplayHref(old.matchId) + "?view=player"}
                            target="_blank"
                            rel="noopener"
                          >
                            Baseline replay
                          </a>
                        )}
                      </div>
                    )}
                    {signedIn && inspection === match.matchId && (
                      <section className={styles.inspect}>
                        <DiagnosticsPanel
                          matchId={match.matchId}
                          before={old?.matchId}
                        />
                        <ActivationPanel
                          review={{
                            id: match.matchId,
                            revision: series.revisionId,
                            team: c.side === "top" ? "Orange" : "Blue",
                          }}
                        />
                      </section>
                    )}
                  </div>
                )
              })}
            </details>
          )
        })}
      </div>
      <p className="workshop-muted">
        At Round end all selected ACTIVE Soldiers without an Advance leave
        together. Returns and being pushed earn no credit. Edit your Strategy
        and submit a new revision to test the same positions again.
      </p>
    </>
  )
}

const arenaLabel = (id: SeriesRef["arenaVariantId"]) =>
  id === "arena:smoke:v1" ? "Smoke" : "Standard Cross"

export function PracticeSeriesPanel({
  signedIn,
  presetId,
  onPresetChange,
  revision,
  enabled,
  message,
  revisions,
  opponents,
}: {
  signedIn: boolean
  presetId: MatchSetPresetId
  onPresetChange: (presetId: MatchSetPresetId) => void
  opponents: { slug: string; label: string }[]
  revision: WorkshopRevisionSummary | undefined
  enabled: boolean
  message: string
  revisions: WorkshopRevisionSummary[]
}) {
  const arenaVariantId: SeriesRef["arenaVariantId"] =
    presetId === "standard-v1" ? "arena:standard-cross:v1" : "arena:smoke:v1"
  const format = useRef<HTMLSelectElement>(null)
  const [history, setHistory] = useState<SeriesRef[]>([])
  const [rematch, setRematch] = useState("")
  const [selection, setSelection] = useState("")
  const [reference, setReference] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [launching, setLaunching] = useState(false)
  const [error, setError] = useState("")
  const [refresh, setRefresh] = useState(0)
  const current = history.find((s) => s.matchSetId === selection) ?? history[0]
  const candidates = history.filter(
    (s) => current && canCompareRuns(current, s),
  )
  const defaultBaseline = candidates.find(
    (s) => s.revisionId !== current?.revisionId,
  )
  const compareId =
    reference === null
      ? (defaultBaseline?.matchSetId ?? "")
      : (candidates.find((item) => item.matchSetId === reference)?.matchSetId ??
        "")
  // Keep polling the queue when reviewing an older run.
  const newestId = history[0]?.matchSetId ?? ""
  const newest = useSeries(newestId)
  const selected = useSeries(
    current?.matchSetId === newestId ? "" : (current?.matchSetId ?? ""),
  )
  const comparison = useSeries(compareId === newestId ? "" : compareId)
  const latest = current?.matchSetId === newestId ? newest : selected
  const previous = compareId === newestId ? newest : comparison
  const running = newest.series && !isTerminalTestStatus(newest.series.status)
  const name = (item: SeriesRef) => {
    const label =
      revisions.find((rev) => rev.id === item.revisionId)?.label ?? "Revision"
    const scope =
      opponents.find(({ slug }) => slug === item.rematchOpponent)?.label ??
      "All five"
    const runs = history.filter(
      (entry) =>
        entry.arenaVariantId === item.arenaVariantId &&
        entry.revisionId === item.revisionId &&
        entry.rematchOpponent === item.rematchOpponent,
    )
    const suffix =
      runs.length > 1 ? " · Run " + (runs.length - runs.indexOf(item)) : ""
    return (
      label +
      " · " +
      arenaLabel(item.arenaVariantId) +
      " · " +
      scope +
      " · " +
      item.revisionId.split(":").pop()?.slice(0, 8) +
      suffix
    )
  }
  useEffect(() => {
    const controller = new AbortController()
    void fetch("/api/workshop/series", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const data = (await res.json()) as { series: SeriesRef[] }
        if (!controller.signal.aborted) {
          setHistory(data.series)
          setError("")
          if (refresh === 0) {
            const params = new URLSearchParams(window.location.search)
            const series = params.get("series")
            const baseline = params.get("baseline")
            if (series && baseline) {
              const found = (id: string) =>
                data.series.find((item) => item.matchSetId === id)
              const run = found(series),
                prior = found(baseline)
              if (run && prior && canCompareRuns(run, prior)) {
                setRematch(run.rematchOpponent ?? "")
                setSelection(series)
                setReference(baseline)
              } else {
                setError(
                  "This comparison is unavailable or outside recent history. Showing the latest run.",
                )
              }
            }
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load recent series.")
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [refresh])
  async function launch() {
    if (!revision || !enabled || launching) return
    setLaunching(true)
    setError("")
    try {
      const response = await fetch("/api/workshop/tests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revisionId: revision.id,
          practiceSeries: true,
          rematchOpponent: rematch || undefined,
          presetId,
          opponentId: "opponent:cautious",
        }),
      })
      const data = await response.json()
      if (!response.ok || !data.matchSetId) {
        setError(data.error ?? "Could not start the series.")
        return
      }
      setHistory((items) =>
        [
          {
            arenaVariantId,
            matchSetId: data.matchSetId,
            revisionId: revision.id,
            ...(rematch && { rematchOpponent: rematch }),
          },
          ...items,
        ].slice(0, 12),
      )
      setSelection(data.matchSetId)
      setReference(null)
    } catch {
      setError(
        "Launch could not be confirmed. Reload history to check the queue.",
      )
    } finally {
      setLaunching(false)
    }
  }
  return (
    <section
      id="practice-series"
      className="workshop-panel workshop-stack series-panel"
      aria-label="Practice series"
    >
      <div>
        <h2 className="workshop-heading">Practice series</h2>
        <p className="workshop-muted">
          JSON · Clear · Unranked on {arenaLabel(arenaVariantId)} · Both sides ·
          Both initiative orders. Series and rematches keep the original
          Cautious and Reckless for consistent comparisons.
        </p>
      </div>
      <Challenges
        disabled={launching}
        select={(slug) => {
          setRematch(slug)
          format.current?.focus()
        }}
      />
      <div className="series-launch">
        <label>
          <span className="workshop-label">Practice format</span>
          <select
            ref={format}
            value={rematch}
            onChange={(e) => setRematch(e.target.value)}
            disabled={launching}
          >
            <option value="">Full series · All five opponents</option>
            <optgroup label="Rematch · Four positions">
              {opponents.map(({ slug, label }) => (
                <option key={slug} value={slug}>
                  Rematch · {label}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <button
          type="button"
          className="primary"
          disabled={
            !enabled ||
            launching ||
            loading ||
            Boolean(running) ||
            Boolean(newestId && !newest.series)
          }
          onClick={() => void launch()}
        >
          {launching
            ? "Queuing…"
            : running
              ? "Series running"
              : rematch
                ? "Run 4 Matches"
                : "Run 20 Matches"}
        </button>
      </div>
      <p className="workshop-muted">
        {rematch
          ? "Same four positions as the full series."
          : "Allow several minutes."}{" "}
        {running
          ? "You can leave the Workshop while the local services run."
          : message}
      </p>
      {error && (
        <div role="alert">
          {error}{" "}
          <button
            type="button"
            onClick={() => {
              setLoading(true)
              setSelection("")
              setReference(null)
              setRefresh((n) => n + 1)
            }}
          >
            Reload history
          </button>
        </div>
      )}
      {current && (
        <div className="series-selectors">
          <label>
            <span className="workshop-label">Recent series</span>
            <select
              value={current.matchSetId}
              onChange={(e) => {
                setSelection(e.target.value)
                setReference(null)
              }}
            >
              {history.map((item) => (
                <option key={item.matchSetId} value={item.matchSetId}>
                  {name(item)}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="workshop-label">Compare with</span>
            <select
              disabled={!candidates.length}
              value={compareId}
              onChange={(e) => setReference(e.target.value)}
            >
              <option value="">No baseline</option>
              {candidates.map((item) => (
                <option key={item.matchSetId} value={item.matchSetId}>
                  {name(item)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {(newest.unavailable || latest.unavailable || previous.unavailable) && (
        <p role="alert">Series status unavailable. Retrying…</p>
      )}
      {latest.series && (
        <Results
          signedIn={signedIn}
          key={latest.series.matchSetId}
          series={latest.series}
          baseline={previous.series}
          onRematch={(label) => {
            const option = opponents.find(
              (opponent) => opponent.label === label,
            )
            if (!option) return
            onPresetChange(
              latest.series?.arenaVariantId === "arena:standard-cross:v1"
                ? "standard-v1"
                : "smoke-v1",
            )
            setRematch(option.slug)
            format.current?.focus({ preventScroll: true })
            format.current
              ?.closest("section")
              ?.scrollIntoView({ block: "start" })
          }}
        />
      )}
    </section>
  )
}
