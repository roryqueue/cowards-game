import { revisionLabel } from "../local-draft.js"
import { matched, type Evidence } from "./evidence.js"

export type Note = {
  opening: Evidence["opening"]
  moment: Evidence["moments"][number]
  instruction: string
  measure: string
}
type Decision = {
  choice: "Keep current" | "Field candidate" | "Revise again" | "Restore"
  current: string
  candidate: string
  reason: string
  note: Note | null
  trial: string | null
}
export type Notebook = {
  name: string
  philosophy: string
  current: string
  candidate: string | null
  note: Note | null
  history: Decision[]
}
export type Team = { version: number; notebook: Notebook | null }

export function ownedBook(book: Notebook, ids: Set<string>) {
  const valid = (id: string | null) => id === null || ids.has(id)
  return (
    ids.has(book.current) &&
    valid(book.candidate) &&
    valid(book.note?.opening.revision ?? null) &&
    book.history.every(
      (d) =>
        ids.has(d.current) &&
        ids.has(d.candidate) &&
        valid(d.note?.opening.revision ?? null),
    )
  )
}

function limited(value: unknown, max: number) {
  return typeof value === "string" &&
    !value.includes("\0") &&
    value.trim().length <= max
    ? value.trim()
    : null
}

// Only explicit decisions may change the current revision after setup.
export function applyCommand(
  book: Notebook | null,
  command: Record<string, unknown>,
  ids: Set<string>,
  run: Evidence | null,
): Notebook | null {
  const { action, revision, choice } = command
  const selected =
    typeof revision === "string" && ids.has(revision) ? revision : null
  if (action === "profile") {
    const name = limited(command.name, 40),
      philosophy = limited(command.philosophy, 160)
    if (!name || !philosophy) return null
    if (book) return { ...book, name, philosophy }
    return selected
      ? {
          name,
          philosophy,
          current: selected,
          candidate: null,
          note: null,
          history: [],
        }
      : null
  }
  if (!book) return null
  if (action === "pin") {
    const instruction = limited(command.instruction, 280)
    const moment = run?.moments.find((m) => m.sequence === command.sequence)
    const measure = run?.measures.find((m) => m.name === command.measure)
    if (
      !instruction ||
      !moment ||
      !measure ||
      !run ||
      run.opening.revision !== book.current ||
      book.candidate
    )
      return null
    return {
      ...book,
      note: {
        opening: run.opening,
        moment,
        instruction,
        measure: measure.name,
      },
    }
  }
  if (action === "candidate") {
    if (
      !book.note ||
      book.candidate ||
      !selected ||
      selected === book.current ||
      revisionLabel(selected) !== revisionLabel(book.current)
    )
      return null
    return { ...book, candidate: selected }
  }
  if (action !== "decide") return null
  const reason = limited(command.reason, 240)
  if (reason === null) return null
  const restore = choice === "Restore"
  if (
    !restore &&
    choice !== "Keep current" &&
    choice !== "Field candidate" &&
    choice !== "Revise again"
  )
    return null
  const candidate = restore ? selected : book.candidate
  if (!candidate || candidate === book.current || (restore && book.candidate))
    return null
  if (
    run &&
    (!book.note ||
      candidate !== run.opening.revision ||
      !matched(book.note.opening, run.opening))
  )
    return null
  const entry: Decision = {
    current: book.current,
    candidate,
    choice,
    reason,
    note: restore ? null : book.note,
    trial: run?.opening.id ?? null,
  }
  const change = restore || choice === "Field candidate"
  return {
    ...book,
    current: change ? candidate : book.current,
    candidate: null,
    note: change ? null : book.note,
    history: [entry, ...book.history].slice(0, 12),
  }
}
