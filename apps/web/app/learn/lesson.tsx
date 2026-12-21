"use client"

import { useEffect, useRef, useState } from "react"
import { frames } from "./frames.js"
import styles from "./lesson.module.css"

const plays = [
  {
    question: "Orange moves left. What happens to Blue?",
    choices: ["Blue blocks", "Blue slides left"],
    answer: 1,
    title: "A sideways Push",
    why: "Blue faces down. Orange can Push from the side and Advance into Blue’s square. Only Orange earns credit here. A return would earn none. At Round end, selected Soldiers still ACTIVE without an Advance leave together.",
  },
  {
    question:
      "Same start, but Orange turned right instead. Who’s in danger at Cycle end?",
    choices: ["Orange", "Blue"],
    answer: 0,
    title: "Backstab",
    why: "Blue stands directly behind Orange. Blue’s own facing doesn’t matter. At the Cycle check Orange becomes STONE, blocking the square but unable to act.",
  },
  {
    question: "The striped edge is about to disappear. Can Blue stay there?",
    choices: ["Yes, facing in", "No, Blue falls"],
    answer: 1,
    title: "Contraction",
    why: "The board loses its outer ring. Even facing inward, Blue becomes FALLEN and leaves the board. How soon would you move toward the center?",
  },
]
export function Lesson() {
  const [step, setStep] = useState(0)
  const [choice, setChoice] = useState<number | null>(null)
  const board = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const focusAfterChange = useRef(false)
  useEffect(() => {
    if (focusAfterChange.current) heading.current?.focus()
    focusAfterChange.current = false
  }, [choice, step])
  const play = plays[step]!
  const revealed = choice !== null
  const row = frames[step]![revealed ? 1 : 0]!
  return (
    <main className={styles.scene}>
      <section className={styles.intro}>
        <small>Local play · Unranked</small>
        <h1>Coward’s Game</h1>
        <p>
          Code a Strategy, then watch your Soldiers play on their own. Keep one
          ACTIVE as the board shrinks. Catch the other team facing the wrong
          way.
        </p>
        <a className={styles.watch} href="/matches/vanguard-trained/replay">
          Watch a recorded Match →
        </a>
        <p className={styles.note}>
          Vanguard Pressure vs trained Reckless · Smoke · JSON · Clear
        </p>
        <div className={styles.links}>
          <a href="/workshop?starter=new">Play Scout with Stone cover</a>
          <a href="/workshop">Skip to Workshop</a>
        </div>
        <div className={styles.links}>
          <a href="/auth/sign-up">Create account</a>
          <a href="/auth/sign-in">Sign in</a>
        </div>
      </section>
      <section ref={board} className={styles.table} aria-label="Predict a move">
        <small>Staged lesson &nbsp; / &nbsp; {step + 1} of 3</small>
        <div
          className={styles.grid}
          role="img"
          aria-label={
            "Board row, left to right. " +
            row.map((s) => s || "empty").join(", ")
          }
        >
          {Array.from({ length: 15 }, (_, i) => {
            const piece = i >= 5 && i < 10 ? row[i - 5] : ""
            return (
              <div
                key={i}
                data-rim={
                  step === 2 && i % 5 === 0
                    ? revealed
                      ? "gone"
                      : "edge"
                    : undefined
                }
              >
                {piece && piece !== "gone" && (
                  <b data-team={piece.split(" ")[0]}>
                    {piece === "STONE" ? "◆" : piece.slice(-1)}
                  </b>
                )}
              </div>
            )
          })}
        </div>
        <div className={styles.key}>
          <span>● Blue</span>
          <span>● Orange</span> ↑ Facing &nbsp; ◆ STONE
        </div>
        <div aria-live="polite">
          <h2 ref={heading} tabIndex={-1}>
            {revealed
              ? (choice === play.answer ? "Correct! " : "") + play.title
              : play.question}
          </h2>
          {revealed && <p>{play.why}</p>}
        </div>
        <div
          className={styles.answers}
          onClickCapture={(event) => {
            // Keyboard activation replaces the focused button on every step.
            focusAfterChange.current = event.detail === 0
          }}
        >
          {revealed ? (
            <>
              <button onClick={() => setChoice(null)}>↶ Rewind</button>
              {step === 2 ? (
                <a
                  className={styles.watch}
                  href="/matches/vanguard-trained/replay"
                >
                  Watch the Match →
                </a>
              ) : (
                <button
                  onClick={() => {
                    setStep(step + 1)
                    setChoice(null)
                  }}
                >
                  Next move →
                </button>
              )}
            </>
          ) : (
            play.choices.map((label, i) => (
              <button
                key={label}
                onClick={() => {
                  setChoice(i)
                  if (window.innerWidth <= 760)
                    board.current?.scrollIntoView({ block: "start" })
                }}
              >
                {label}
              </button>
            ))
          )}
        </div>
      </section>
    </main>
  )
}
