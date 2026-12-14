import { parsePracticeSeriesMatchId, isDuelMatchId } from "@cowards/spec"
import { stats, type Story, type Moment } from "./match-story.js"
import type { ReplayReadyDto } from "../../types.js"
import styles from "./practice-review.module.css"

export function coachHref(id: string, sequence: number) {
  return (
    "/workshop/coach?match=" + encodeURIComponent(id) + "&sequence=" + sequence
  )
}
export function StoryPanel({
  story,
  data,
  jump,
  sample,
}: {
  story: Story
  data: ReplayReadyDto
  jump: (m: Moment, before: boolean) => void
  sample: boolean
}) {
  const end = { index: story.end, side: null, detail: "Outcome" }
  const edit = sample
    ? "/workshop?starter=1"
    : "/workshop?edit=" + encodeURIComponent(data.metadata.matchId)
  return (
    <details className={styles.report}>
      <summary>Final result</summary>
      <h3>{story.result}</h3>
      <p>
        ACTIVE at finish · Blue {story.active.Blue} / Orange{" "}
        {story.active.Orange}
      </p>
      <button onClick={() => jump(end, false)}>Last position</button>{" "}
      <button onClick={() => jump(end, true)}>Before result</button>
      <div className={styles.actions}>
        {sample ? (
          <a href={edit}>Play this Strategy in the Workshop</a>
        ) : isDuelMatchId(data.metadata.matchId) ? (
          <a href="/competitions">Return to competitions</a>
        ) : parsePracticeSeriesMatchId(data.metadata.matchId) !== null ? (
          <a href="/workshop?starter=classic#practice-series">
            Set up a series rematch
          </a>
        ) : (
          <>
            <a href={edit}>Edit Strategy</a>
            <a href={edit + "&rematch=1"}>Rematch</a>
          </>
        )}
      </div>
      <p>Recorded changes · Both teams</p>
      {stats.map((key) => {
        const list = story.events[key]
        return list.length ? (
          <details key={key}>
            <summary>
              {key} · {list.length}
            </summary>
            {list.map((m, i) => (
              <div key={i}>
                <span>
                  {m.side} {m.detail} · #{data.timeline[m.index]?.sequence}
                </span>
                <div>
                  <button onClick={() => jump(m, true)}>Before</button>{" "}
                  <button onClick={() => jump(m, false)}>Event</button>
                  {!sample &&
                    !isDuelMatchId(data.metadata.matchId) &&
                    parsePracticeSeriesMatchId(data.metadata.matchId) ===
                      null && (
                      <a
                        href={coachHref(
                          data.metadata.matchId,
                          data.timeline[m.index]!.sequence,
                        )}
                      >
                        Coach this event
                      </a>
                    )}
                </div>
              </div>
            ))}
          </details>
        ) : (
          <div key={key}>{key} · 0</div>
        )
      })}
      <p>
        <strong>Try next</strong> · {story.suggestion}
      </p>
    </details>
  )
}
