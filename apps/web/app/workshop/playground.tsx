import type { PracticeCycle } from "./practice-cycle.js"
import { useEffect, useRef, useState } from "react"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  INITIAL_BOUNDS,
} from "@cowards/spec/constants"
import type {
  PlaygroundProgram,
  PlaygroundReply,
  PlaygroundPosition,
  Position,
  BoardBounds,
  Direction,
  SoldierBrainInputV119,
} from "@cowards/spec"
import { ObservationGrid } from "./activation-panel.js"
import {
  exampleMenu,
  exampleSource,
  type ExampleLanguage,
} from "@cowards/spec/examples"
import { newStrategy, settingsForRevision } from "./local-draft.js"
import styles from "./playground.module.css"

type Piece = NonNullable<PlaygroundPosition["soldiers"]>[number]
const arrows = { UP: "↑", RIGHT: "→", DOWN: "↓", LEFT: "←" }
const opening = (): Piece[] =>
  [BOTTOM_STARTING_POSITIONS, TOP_STARTING_POSITIONS].flatMap((row, i) =>
    row.map(
      (position, j): Piece => ({
        side: i ? "top" : "bottom",
        number: j + 1,
        position,
        facing: i ? "DOWN" : "UP",
        status: "ACTIVE",
        lastSuccessfulMoveDirection: null,
      }),
    ),
  )
const same = (p: Position | null, x: number, y: number) =>
  p?.x === x && p.y === y
const label = (s: Piece) => (s.side === "top" ? "Orange " : "Blue ") + s.number
const pretty = (v: unknown) => JSON.stringify(v, null, 2)

export function Playground({
  recorded,
  clearCycle,
  draft,
  handle,
  revisions,
  loadExample,
  locked,
}: {
  recorded?: PracticeCycle | undefined
  clearCycle: () => void
  loadExample: (program: PlaygroundProgram, label: string) => boolean
  locked: boolean
  draft: PlaygroundProgram
  handle: string
  revisions: { id: string; label?: string | null | undefined }[]
}) {
  const initial = recorded?.setup
  const panel = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (recorded && panel.current) {
      panel.current.open = true
      panel.current.querySelector("summary")?.focus()
      panel.current.scrollIntoView({ block: "start" })
    }
  }, [recorded])
  const [selection, choose] = useState(recorded?.revisionId ?? "")
  const [languageChoice, setLanguage] = useState<ExampleLanguage>()
  const language = languageChoice ?? draft.sourceFormat
  const sample = exampleMenu.find((e) => e.id === selection)
  const sampleDraft = sample
    ? {
        ...newStrategy,
        sourceFormat: language,
        source: exampleSource(sample.id, language),
      }
    : undefined
  const revisionId = sample ? "" : selection
  const [pieces, place] = useState(() => initial?.soldiers ?? opening())
  const [terrain, paint] = useState<Position[]>(initial?.terrainStones ?? [])
  const [bounds, resize] = useState<BoardBounds>(
    initial?.bounds ?? INITIAL_BOUNDS,
  )
  const [index, select] = useState(
    initial
      ? pieces.findIndex(
          (s) => s.side === initial.side && s.number === initial.soldier,
        )
      : 0,
  )
  const [side, setSide] = useState<string>(initial?.side ?? "bottom")
  const [initialInitiative, initiative] = useState<string>(
    initial?.initialInitiative ?? "first",
  )
  const [phaseNumber, phase] = useState(initial?.phaseNumber ?? 1)
  const [roundNumber, round] = useState<number>(initial?.roundNumber ?? 1)
  const [method, callback] = useState("soldierBrain")
  const [soldier, observe] = useState(initial?.soldier ?? 1)
  const [cycleIndex, cycle] = useState(initial?.cycleIndex ?? 0)
  const [advanced, advance] = useState(
    initial?.hasAdvancedThisActivation ?? false,
  )
  const [json, setJson] = useState<Record<string, string>>(() =>
    initial
      ? Object.fromEntries(
          (
            [
              "soldierMemory",
              "activationMemory",
              "lastAction",
              "objective",
            ] as const
          )
            .filter((k) => initial[k] !== undefined)
            .map((k) => [k, JSON.stringify(initial[k])]),
        )
      : {},
  )
  const [synthetic, toggle] = useState(false)
  const [busy, wait] = useState(false)
  const [last, show] = useState<{ key: string; result: PlaygroundReply }>()
  const brain = method === "soldierBrain"
  const settings = revisionId
    ? settingsForRevision(revisionId)
    : (sampleDraft ?? draft)
  const fields = brain
    ? [
        "soldierMemory",
        "objective",
        ...(settings.callbacks === "author-v1"
          ? ["activationMemory", "lastAction"]
          : []),
        ...(synthetic ? ["syntheticCells"] : []),
      ]
    : ["strategyMemory"]
  const selected = pieces[index]
  const patch = (changes: Partial<Piece>) =>
    place(pieces.map((s, i) => (index === i ? { ...s, ...changes } : s)))
  const setup = {
    method,
    side,
    initialInitiative,
    phaseNumber,
    roundNumber,
    bounds,
    soldiers: pieces,
    terrainStones: terrain,
    ...(brain
      ? { soldier, cycleIndex, hasAdvancedThisActivation: advanced }
      : {}),
  }
  const program = revisionId ? { revisionId } : { draft: sampleDraft ?? draft }
  const key = JSON.stringify({ program, setup, json, synthetic })
  const result = last?.key === key ? last.result : undefined
  const input = result?.input
  const view =
    brain && input ? (input as unknown as SoldierBrainInputV119) : undefined
  async function run(preview: boolean) {
    const extra: Record<string, unknown> = {}
    for (const k of fields) {
      try {
        if (json[k]?.trim() || k === "syntheticCells")
          extra[k] = JSON.parse(json[k] ?? "")
      } catch {
        show({
          key,
          result: {
            status: "invalid_setup",
            message: "Enter valid JSON for " + k + ".",
          },
        })
        return
      }
    }
    wait(true)
    show(undefined)
    try {
      const r = await fetch(
        "/api/workshop/playground" + (preview ? "?preview=1" : ""),
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-workshop-account": handle,
          },
          cache: "no-store",
          body: JSON.stringify({
            ...program,
            setup: { ...setup, ...extra },
            preview,
          }),
        },
      )
      const data = await r.json()
      show({
        key,
        result: r.ok
          ? data
          : {
              status: "system_failure",
              message: data.error ?? "Playground unavailable.",
            },
      })
    } catch {
      show({ key, result: { status: "system_failure" } })
    } finally {
      wait(false)
    }
  }
  function number(
    name: string,
    n: number,
    min: number,
    max: number,
    set: (n: number) => void,
  ) {
    return (
      <label key={name}>
        {name}
        <input
          type="number"
          value={n}
          min={min}
          max={max}
          onChange={(e) => set(Number(e.target.value))}
        />
      </label>
    )
  }
  return (
    <details ref={panel} className={styles.lab}>
      <summary>
        <span>Strategy playground</span> · Starting examples
      </summary>
      {recorded && (
        <p>
          Private Cycle loaded from revision {recorded.revisionId.slice(-8)}.
          Edit a copy below.{" "}
          <button type="button" onClick={clearCycle}>
            Clear private setup
          </button>
        </p>
      )}
      <p>
        Try one callback with your draft, a revision or an optional starting
        example. Runs never save or field code. Hypothetical positions may be
        unreachable.
      </p>
      <div className={styles.controls}>
        <label>
          Program
          <select
            value={selection}
            onChange={(e) => {
              choose(e.target.value)
              if (!e.target.value) setLanguage(undefined)
            }}
          >
            <option value="">Current draft</option>
            <optgroup label="Starting examples">
              {exampleMenu.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label}
                </option>
              ))}
            </optgroup>
            {recorded &&
              !revisions.some((r) => r.id === recorded.revisionId) && (
                <option value={recorded.revisionId}>
                  Recorded revision · {recorded.revisionId.slice(-8)}
                </option>
              )}
            {revisions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label} · {r.id.slice(-8)}
              </option>
            ))}
          </select>
        </label>
        {sample && (
          <label>
            Example language
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as ExampleLanguage)}
            >
              {["typescript", "python", "rust", "zig"].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {sample && sampleDraft && (
        <section aria-label="Starting example">
          <h4>{sample.label}</h4>
          <p>{sample.description}</p>
          <p>
            Author v1 · Player coordinates · Structured orders · Stone cover.{" "}
            {sample.runnable
              ? "Run below without replacing the draft."
              : "Load a copy to finish the code."}
          </p>
          <pre>{sampleDraft.source}</pre>
          <button
            type="button"
            disabled={locked || busy}
            onClick={() => {
              if (loadExample(sampleDraft, sample.label)) choose("")
            }}
          >
            Load editable copy
          </button>
        </section>
      )}
      <div className={styles.controls}>
        <label>
          Callback
          <select value={method} onChange={(e) => callback(e.target.value)}>
            <option>soldierBrain</option>
            <option>selectActivations</option>
          </select>
        </label>
        <label>
          My side
          <select value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="bottom">Blue · bottom</option>
            <option value="top">Orange · top</option>
          </select>
        </label>
        <label>
          Initial initiative
          <select
            value={initialInitiative}
            onChange={(e) => initiative(e.target.value)}
          >
            <option>first</option>
            <option>second</option>
          </select>
        </label>
        {number("Phase", phaseNumber, 1, 6, phase)}
        {number("Round", roundNumber, 1, 4, round)}
      </div>
      <h4>Spectator board</h4>
      <p>
        Choose a piece and tap its destination, or toggle terrain. The upper
        left is (0, 0). Move or remove pieces outside edited bounds.
      </p>
      <div className={styles.controls}>
        <label>
          Place
          <select
            value={index}
            onChange={(e) => select(Number(e.target.value))}
          >
            <option value={-1}>Terrain</option>
            {pieces.map((s, i) => (
              <option key={i} value={i}>
                {label(s)} · {s.status}
              </option>
            ))}
          </select>
        </label>
        {selected && (
          <>
            <label>
              Status
              <select
                value={selected.status}
                onChange={(e) => {
                  const status = e.target.value as Piece["status"]
                  patch({
                    status,
                    ...(status === "FALLEN"
                      ? { position: null, facing: null }
                      : {
                          facing:
                            selected.facing ??
                            (selected.side === "top" ? "DOWN" : "UP"),
                        }),
                  })
                }}
              >
                {["ACTIVE", "STONE", "FALLEN"].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Facing
              <select
                disabled={!selected.facing}
                value={selected.facing ?? ""}
                onChange={(e) => patch({ facing: e.target.value as Direction })}
              >
                <option disabled value="">
                  —
                </option>
                {Object.keys(arrows).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Last move
              <select
                value={selected.lastSuccessfulMoveDirection ?? ""}
                onChange={(e) =>
                  patch({
                    lastSuccessfulMoveDirection:
                      (e.target.value as Direction) || null,
                  })
                }
              >
                <option value="">None</option>
                {Object.keys(arrows).map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          </>
        )}
      </div>
      <div className={styles.board} role="group" aria-label="Position editor">
        {Array.from({ length: 144 }, (_, i) => {
          const x = i % 12,
            y = Math.floor(i / 12)
          const s = pieces.find((p) => same(p.position, x, y))
          const stone = terrain.some((p) => same(p, x, y))
          const outside =
            x < bounds.minX ||
            x > bounds.maxX ||
            y < bounds.minY ||
            y > bounds.maxY
          const title =
            "(" +
            x +
            ", " +
            y +
            ") " +
            (s
              ? label(s) + " " + s.status + " " + s.facing
              : stone
                ? "terrain"
                : "empty")
          return (
            <button
              type="button"
              key={i}
              data-out={outside}
              data-side={s?.side}
              aria-pressed={!!s && s === selected}
              title={title}
              aria-label={title}
              onClick={() => {
                if (s) {
                  select(pieces.indexOf(s))
                  return
                }
                if (!selected)
                  paint(
                    stone
                      ? terrain.filter((p) => !same(p, x, y))
                      : [...terrain, { x, y }],
                  )
                else if (!stone)
                  patch({
                    position: { x, y },
                    status:
                      selected.status === "FALLEN" ? "ACTIVE" : selected.status,
                    facing:
                      selected.facing ??
                      (selected.side === "top" ? "DOWN" : "UP"),
                  })
              }}
            >
              {s
                ? s.number + (s.status === "STONE" ? "◆" : arrows[s.facing!])
                : stone
                  ? "#"
                  : ""}
            </button>
          )
        })}
      </div>
      <div className={styles.controls}>
        {(Object.keys(bounds) as (keyof BoardBounds)[]).map((k) =>
          number(k, bounds[k], 0, 11, (n) => resize({ ...bounds, [k]: n })),
        )}
        <button
          type="button"
          onClick={() => {
            place(opening())
            paint([])
            resize(INITIAL_BOUNDS)
          }}
        >
          Reset board
        </button>
      </div>
      {brain && (
        <div className={styles.controls}>
          {number("My Soldier", soldier, 1, 8, observe)}
          {number("Cycle index", cycleIndex, 0, 11, cycle)}
          <label>
            <input
              type="checkbox"
              checked={advanced}
              onChange={(e) => advance(e.target.checked)}
            />{" "}
            Already advanced
          </label>
          <label>
            <input
              type="checkbox"
              checked={synthetic}
              onChange={(e) => toggle(e.target.checked)}
            />{" "}
            Synthetic grid edits
          </label>
        </div>
      )}
      <p>
        JSON in callback coordinates ({settings.coordinateMode}). Blank memory
        starts at null. {brain && "Leave objective blank to omit it."}
      </p>
      {brain && synthetic && (
        <p>
          Synthetic input replaces individual cells after visibility. Use
          indices 0–24 from top left, for example{" "}
          <code>{'[{"index":7,"contents":"EMPTY"}]'}</code>. Include facing for
          Soldier cells.
        </p>
      )}
      {fields.map((k) => (
        <label key={k}>
          {k}
          <textarea
            rows={2}
            spellCheck={false}
            placeholder={k === "objective" ? "Absent" : "null"}
            value={json[k] ?? ""}
            onChange={(e) => setJson({ ...json, [k]: e.target.value })}
          />
        </label>
      ))}
      <div className={styles.controls}>
        <button type="button" disabled={busy} onClick={() => void run(true)}>
          Preview input
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || sample?.runnable === false}
          onClick={() => void run(false)}
        >
          Run one callback
        </button>
      </div>
      <strong role="status">
        {busy ? "Preparing…" : result && result.status.replaceAll("_", " ")}{" "}
        {result?.message}
      </strong>
      {result && "raw" in result && (
        <>
          <h4>Raw return</h4>
          <pre>{pretty(result.raw)}</pre>
        </>
      )}
      {input && (
        <>
          <h4>{result?.synthetic ? "Synthetic" : "Engine-derived"} input</h4>
          {view?.self.position && (
            <ObservationGrid
              label="Callback perception"
              position={view.self.position}
              cells={view.awarenessGrid.cells.map((c, i) => ({
                ...c,
                key: String(i),
              }))}
              team={side === "top" ? "Orange" : "Blue"}
            />
          )}
          <pre>{pretty(input)}</pre>
        </>
      )}
    </details>
  )
}
