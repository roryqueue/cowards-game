import type { PracticeChange, PracticeReview } from "./practice-review.js"
import styles from "./practice-review.module.css"

export function PracticeReviewPanel({
  review,
  current,
  onJump,
}: {
  review: PracticeReview
  current: PracticeChange | undefined
  onJump: (change: PracticeChange) => void
}) {
  const { side, changes, remaining, opponentRemaining } = review
  const first = changes[0]
  const last = changes.at(-1)
  const jump = (change: PracticeChange, title: string) => (
    <button
      type="button"
      key={change.index}
      aria-pressed={current === change}
      onClick={() => onJump(change)}
    >
      <span>
        {title} · #{change.sequence}
      </span>
      <strong>{change.cause}</strong>
      <span>
        {change.label} · {change.remaining} ACTIVE left
      </span>
    </button>
  )
  return (
    <section className={styles.panel} aria-label="Practice Soldiers">
      <div className={styles.heading}>
        <strong>Practice Soldiers · {side}</strong>
        <details>
          <summary>ACTIVE at Match end</summary>
          {side} {remaining} · {side === "Blue" ? "Orange" : "Blue"}{" "}
          {opponentRemaining}
        </details>
      </div>
      {first && last ? (
        <>
          <div className={styles.jumps}>
            {first !== last && jump(first, "First change")}
            {jump(last, remaining ? "Latest change" : "Last ACTIVE")}
          </div>
          {changes.length > 2 && (
            <details>
              <summary>
                {changes.length - 2} more{" "}
                {changes.length === 3 ? "event" : "events"}
              </summary>
              <div className={styles.jumps}>
                {changes.slice(1, -1).map((change) => jump(change, side))}
              </div>
            </details>
          )}
        </>
      ) : (
        <span>All {side} Soldiers stayed ACTIVE.</span>
      )}
    </section>
  )
}
