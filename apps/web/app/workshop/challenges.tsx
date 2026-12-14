import { challenges } from "./practice-tools.js"
import styles from "./practice.module.css"

export function Challenges({
  select,
  disabled,
}: {
  select: (slug: string) => void
  disabled: boolean
}) {
  return (
    <details className={styles.help}>
      <summary>Challenge trail · 6 goals</summary>
      <p>
        Pick a goal to set up practice. Check your side in the results. Each
        opponent plays four starts.
      </p>
      <ol>
        {challenges.map(([slug, skill, goal]) => (
          <li key={skill}>
            <strong>{skill}</strong> · {goal}{" "}
            <button disabled={disabled} onClick={() => select(slug)}>
              Choose {skill.toLowerCase()}
            </button>
          </li>
        ))}
      </ol>
    </details>
  )
}
