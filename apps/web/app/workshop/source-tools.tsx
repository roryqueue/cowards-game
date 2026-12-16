import { changedLines, suggestions } from "./practice-tools.js"
import { useState } from "react"
import styles from "./practice.module.css"

const keywords =
  /^(?:if|for|in|from|def|fn|try|catch|else|while|let|var|mut|const|function|return|true|false|null|None|True|False|pub|use|import|export|default|struct|match)$/
export function paint(line: string, python: boolean) {
  const tokens = python
    ? /(#.*|"[^"]*"|'[^']*'|\b\w+\b)/g
    : /(\/\/.*|"[^"]*"|'[^']*'|\b\w+\b)/g
  return line.split(tokens).map((word, i) => {
    if (!word) return null
    const color =
      word.startsWith("//") || word.startsWith("#")
        ? "#96ada2"
        : keywords.test(word)
          ? "#d2adff"
          : /^['"]/.test(word)
            ? "#a1dead"
            : /^\d/.test(word)
              ? "#ffc989"
              : /^(?:input|self|board|action|soldierBrain|selectActivations|awarenessGrid|soldier_brain|select_activations)$/.test(
                    word,
                  )
                ? "#77cfee"
                : null
    return color ? (
      <span style={{ color }} key={i}>
        {word}
      </span>
    ) : (
      word
    )
  })
}
export function SourceHelp({
  language,
  insert,
}: {
  language: string
  insert: (text: string) => void
}) {
  return (
    <details className={styles.help}>
      <summary>API help &amp; completion · Ctrl + Space</summary>
      <p>
        Choose the Round quota of distinct ACTIVE Soldiers or all who remain if
        fewer. The game fills gaps in Soldier number order with no objective. In
        the brain, return one Action per Cycle.{" "}
        {["rust", "zig"].includes(language)
          ? "Insert a JSON key for the stdin request."
          : "Insert an expression using input as the parameter name."}
      </p>
      {suggestions(language).map((item) => (
        <div key={item.expression}>
          <button type="button" onClick={() => insert(item.expression)}>
            {item.expression}
          </button>{" "}
          {item.help}
        </div>
      ))}
    </details>
  )
}
export function Diff({ before, after }: { before: string; after: string }) {
  const { start, removed, added } = changedLines(before, after)
  return (
    <details className={styles.help}>
      <summary>
        Source diff ·{" "}
        {before === after
          ? "No change"
          : "changed section from line " + (start + 1)}
      </summary>
      <div className={styles.columns}>
        {[removed, added].map((lines, i) => (
          <pre key={i} style={{ background: i ? "#ddf4e5" : "#ffe8e0" }}>
            {lines
              .map((l, j) => (i ? "+ " : "− ") + (start + j + 1) + "  " + l)
              .join("\n")}
          </pre>
        ))}
      </div>
    </details>
  )
}
export function Completion({
  language,
  prefix,
  insert,
  close,
}: {
  language: string
  prefix: string
  insert: (value: string) => void
  close: () => void
}) {
  const [filter, setFilter] = useState(prefix)
  const options = suggestions(language).filter((o) =>
    o.expression.toLowerCase().includes(filter.toLowerCase()),
  )
  return (
    <div
      className={styles.help}
      onKeyDown={(e) => {
        if (e.key === "Escape") close()
      }}
    >
      <input
        autoFocus
        aria-label="Filter API completions"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && options[0]) insert(options[0].expression)
        }}
      />
      {options.map((o) => (
        <button key={o.expression} onClick={() => insert(o.expression)}>
          {o.expression}
        </button>
      ))}
      <button onClick={close}>Cancel</button>
    </div>
  )
}
