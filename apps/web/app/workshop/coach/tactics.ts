import { memoryGuide, revisionLabel } from "../local-draft.js"
import type { Note } from "./team.js"

export type Example = { id: string; label: string; source: string }
export const rival = (id: string) =>
  id.endsWith("personal")
    ? "My revision"
    : id.endsWith("reckless")
      ? "Reckless"
      : "Cautious"

const options = [
  {
    style: "reckless",
    title: "Give contact more space",
    key: "pressure",
    from: 6,
    to: -5,
    benefit: "Avoid crowding enemies and leave room to regroup.",
    cost: "A reachable Push may slip away.",
  },
  {
    style: "reckless",
    title: "Leave the rim sooner",
    key: "edge",
    from: 2,
    to: 10,
    benefit: "Get clear before the board shrinks.",
    cost: "Give up chances to push opponents over the edge.",
  },
  {
    style: "cautious",
    title: "Keep moving after an Advance",
    key: "wait",
    from: 0,
    to: -9,
    benefit: "Spend fewer Cycles holding position.",
    cost: "A move can expose a safe rear.",
  },
  {
    style: "cautious",
    title: "Contest the flank",
    key: "pressure",
    from: -5,
    to: 3,
    benefit: "Stay near opponents to threaten their sides.",
    cost: "Less space to escape a counterattack.",
  },
]
export function tactics(language: string, source: string, examples: Example[]) {
  if (language !== "typescript") return []
  const example = examples.find((t) => t.source === source)
  return options.flatMap((o) => {
    const token = '"' + o.key + '": ' + o.from
    if (
      example?.id !== "template:" + o.style ||
      source.split(token).length !== 2
    )
      return []
    return [{ ...o, source: source.replace(token, '"' + o.key + '": ' + o.to) }]
  })
}
export function brief(note: Note, language: string, source?: string) {
  const { opening: o, moment: m } = note
  return [
    "Propose one change to my Coward’s Game Strategy. Return the complete " +
      language +
      " source for me to review.",
    "My instruction — " + note.instruction,
    "Watch for — " + note.measure + ". Explain the tradeoff.",
    "Public event #" + m.sequence + " — " + m.fact,
    o.arena +
      " vs " +
      rival(o.opponent) +
      " (" +
      o.opponentRevision.slice(-8) +
      (o.side === "top"
        ? "). I play Orange in Position B and act "
        : "). I play Blue in Position A and act ") +
      (o.initialInitiative ?? "first") +
      ". " +
      revisionLabel(o.revision) +
      ".",
    "The Commander sees the board at Round selection. Each Soldier chooses one Action per Cycle from its refreshed 5×5 view. UNKNOWN is not necessarily empty.",
    "An enemy directly behind a Soldier can cause a Backstab at either Cycle boundary. A return earns no new credit. At Round end selected ACTIVE Soldiers without credit become FALLEN together. The rim contracts after Round 4.",
    memoryGuide,
    "Keep the language, interface, coordinate mode, order format, visibility and unrelated decisions unchanged. Stay deterministic. No external calls or live instructions.",
    ...(source === undefined
      ? ["Source omitted. Ask me for the code if needed."]
      : ["My saved source", source]),
  ].join("\n\n")
}
