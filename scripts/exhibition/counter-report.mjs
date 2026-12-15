import { readFileSync, writeFileSync } from "node:fs"
import { studySprites } from "../balance/arenas/sprites.mjs"
import { calibratedBrief, counterLimit } from "./design.mjs"
import { results, repeats, viewer } from "./results.mjs"
import { labels } from "./counter.mjs"
import { comparison, inspectCounter, outcome } from "./counter-score.mjs"

import { defenseLabels } from "./defense.mjs"
import {
  defenseComparison,
  inspectDefense,
  firstDifference,
  pushes,
} from "./defense-score.mjs"

const starts = ["Blue first", "Blue second", "Orange first", "Orange second"]
const matchName = (r, defense) =>
  (r.bottom === (defense ? r.a : r.b) ? "Blue" : "Orange") +
  " " +
  (r.slot.initialInitiativePlayerId ===
  (defense ? "player:duel:a" : "player:duel:b")
    ? "first"
    : "second")
const table = (head, rows) =>
  `<table><thead><tr>${head.map((x) => "<th>" + x + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table>`
const score = (g) =>
  g.tally
    ? `<b>${g.tally.points}/4</b> · ${g.tally.wins}–${g.tally.draws}–${g.tally.losses}`
    : "Excluded"
function link(r, defense) {
  const names = defense ? defenseLabels : labels
  return r.view
    ? `<a href="watch.html#${r.view.key}@0" aria-label="${names[r.b]} vs ${names[r.a]} · ${matchName(r, defense)} · ${r.status}">${r.status === "ok" ? (defense ? r.result : outcome(r)) : "×"}</a>`
    : "—"
}
function comparisonTable(study) {
  return table(
    ["Change", "Against", "Better", "Same", "Worse", "Δ pt"],
    [
      ["Race → Contest", study.contest],
      ["Sol → Late", study.late],
    ].flatMap(([label, groups]) =>
      groups.map((c, i) => [
        label,
        "Astra " + (i + 1),
        ...(c
          ? [c.better, c.same, c.worse, (c.delta > 0 ? "+" : "") + c.delta]
          : ["—", "—", "—", "—"]),
      ]),
    ),
  )
}

function shot(view, i, j = i, highlight = false) {
  const [n, text, , , , inset, pieces, focus] = view.frames[i]
  return {
    n,
    text,
    inset,
    pieces,
    stonePoses: view.stonePoses,
    ...(highlight ? { focus } : {}),
    href: "watch.html#" + view.key + "@" + view.frames[j][0],
  }
}
function evidence(r, defense) {
  if (r.status !== "ok") return null
  const { trace, view } = r
  const side = r.bottom === (defense ? r.a : r.b) ? 0 : 1
  const at = (n) => view.frames.findIndex((f) => f[0] >= n)
  const attack = (h) => {
    if (!h) return null
    const i = at(h.event)
    return shot(view, i, Math.max(0, i - 3))
  }
  const after = (phase) => {
    const cut = trace.cuts.find((c) => c.phase === phase)
    return cut ? shot(view, at(cut.event)) : null
  }
  const cut = trace.cuts.find((c) => c.phase === 2)
  const last = view.frames.length - 1
  const attacks = defense ? pushes(r) : []
  const linkToAttack = (h) => ({
    phase: h.phase,
    kind: h.kind,
    event: h.event,
    href:
      "watch.html#" +
      view.key +
      "@" +
      view.frames[Math.max(0, at(h.event) - 3)][0],
  })
  return {
    blue: side === 0,
    name: defense ? defenseLabels[r.a] : labels[r.b],
    defender: labels[r.a],
    start: matchName(r, defense),
    outcome: defense ? r.result : outcome(r),
    first: after(1),
    phase: after(2),
    center: cut ? [cut.center[side], cut.center[1 - side]] : null,
    ...(defense
      ? {
          push1: attack(attacks[0]),
          push2: attack(attacks[1]),
          internal: trace.internal.map(linkToAttack),
        }
      : {
          third: after(3),
          hit: attack(trace.hits[0]),
          lost: r.rival.losses.contraction,
        }),
    ending: shot(view, last, Math.max(0, last - 14)),
    attacks: trace.hits.map(linkToAttack),
  }
}
function addChanges(sets, data) {
  for (const [variant, pair] of sets.entries()) {
    if (!variant) continue
    for (const [i, g] of pair.entries()) {
      for (const [j, r] of g.starts.entries()) {
        const base = sets[0][i].starts[j]
        if (base.status !== "ok" || r.status !== "ok") continue
        const n = firstDifference(base, r)
        for (const index of [0, variant]) {
          const row = sets[index][i].starts[j]
          data[index][i][j]["change" + variant] =
            n === null
              ? { ...data[index][i][j].ending, identical: true }
              : shot(row.view, n, n, true)
        }
      }
    }
  }
}

function defenseChanges(study) {
  return (
    table(
      ["Entry", "Better", "Same", "Worse", "Δ pt", "Pass"],
      study.changes.flatMap((pair, k) =>
        pair.map((c, i) => [
          defenseLabels[study.sets[k + 1][i].a],
          c.better,
          c.same,
          c.worse,
          (c.delta > 0 ? "+" : "") + c.delta,
          c.improved ? "<b>Yes</b>" : "No",
        ]),
      ),
    ) +
    table(
      ["Entry", "Second Push avoided", "New second Push"],
      study.changes.flatMap((pair, k) =>
        pair.map((c, i) => [
          defenseLabels[study.sets[k + 1][i].a],
          c.prevented,
          c.added,
        ]),
      ),
    )
  )
}
function defenseTactics(sets) {
  return table(
    ["Entry", "1+", "2+", "Pushes", "Backstabs", "Center"],
    sets.flat().map((g) => {
      const name = defenseLabels[g.a]
      if (!g.tally) return [name, "—", "—", "—", "—", "—"]
      const counts = g.starts.map((r) => pushes(r).length)
      const deaths = g.starts
        .flatMap((r) => r.trace.hits)
        .filter((h) => h.kind === "Backstab")
      const centers = g.starts
        .map(
          (r) =>
            r.trace.cuts.find((c) => c.phase === 2)?.center[
              r.bottom === r.a ? 0 : 1
            ],
        )
        .filter((c) => c !== undefined)
      return [
        name,
        counts.filter((n) => n > 0).length,
        counts.filter((n) => n > 1).length,
        counts.reduce((x, y) => x + y, 0),
        deaths.length,
        centers.filter(Boolean).length + "/" + centers.length,
      ]
    }),
  )
}
export function report(dir, state) {
  const defense = !!state.defense
  const arms = defense
    ? ["Original", "Brace", "Early"]
    : ["Sol control", "Race", "Contest", "Late"]
  const role = defense ? "Defender" : "Challenger"
  const rows = results(
    dir,
    state,
    "counter",
    defense ? inspectDefense : inspectCounter,
  )
  const checks = repeats(dir, state)
  const study = (defense ? defenseComparison : comparison)(
    rows,
    checks,
    !!state.stop || !!state.running,
  )
  const { complete, sets, aligned } = study
  const data = sets.map((pair) =>
    pair.map((g) => g.starts.map((r) => evidence(r, defense))),
  )
  if (defense) addChanges(sets, data)
  const scores = table(
    defense ? [role, "Astra 1", "Astra 2"] : [role, "vs Astra 1", "vs Astra 2"],
    sets.map(([l, r], i) => [arms[i], score(l), score(r)]),
  )
  const tactics = defense
    ? defenseTactics(sets)
    : table(
        ["Entry", "Against", "Center¹", "Backstabs", "Pushes", "Lost²"],
        sets.flatMap((pair, i) =>
          pair.map((g, j) => {
            if (!g.tally) return [arms[i], labels[g.a], "—", "—", "—", "—"]
            const games = data[i][j]
            const totals = (kind) =>
              games.flatMap((m) => m.attacks).filter((e) => e.kind === kind)
                .length
            return [
              arms[i],
              labels[g.a],
              games.filter((m) => m.center?.[0] > 0).length +
                "/" +
                games.filter((m) => m.center).length,
              totals("Backstab"),
              totals("Push"),
              games.reduce((s, m) => s + m.lost, 0),
            ]
          }),
        ),
      )
  const schedule = [0, 1]
    .map(
      (j) =>
        `<h3>${defense ? "Based on" : "Against"} Astra ${j + 1}</h3>` +
        table(
          [role, ...starts],
          sets.map((pair, i) => [
            arms[i],
            ...starts.map(
              (label) =>
                `<div class="game">${link(
                  pair[j].starts.find((r) => matchName(r, defense) === label),
                  defense,
                )}</div>`,
            ),
          ]),
        ),
    )
    .join("")
  const issues = rows
    .filter((r) => r.status !== "ok")
    .map((r) => r.key + " · " + r.status)
  const warning = complete
    ? ""
    : `<section class="warning">Incomplete · Overall comparison withheld. ${state.stop ?? ""}<br>${issues.join("<br>")}</section>`
  const dirURL = new URL("./", import.meta.url)
  const template = readFileSync(new URL("counter.html", dirURL), "utf8")
  const body = readFileSync(
    new URL(defense ? "defense-body.html" : "counter-body.html", dirURL),
    "utf8",
  )
  const css = readFileSync(new URL("report.css", dirURL), "utf8")
  const payload = JSON.stringify({
    data,
    defense,
    arms,
    sprites: studySprites(),
  }).replaceAll("<", "\\u003c")
  const verified = rows.filter((r) => r.view)
  const controls = sets[0].flatMap((g) => g.starts).filter((r) => r.view)
  const record = `${verified.length}/${rows.length} verified recordings including ${controls.length} archived controls · ${aligned}/8 ${defense ? "Brace openings match through the first defender Push out and Advance, or to the end if absent" : "Late openings match their controls through contraction two"} · Repeats ${checks.join(" / ")} · ${(state.elapsed / 1000).toFixed(1)} of ${counterLimit / 1000} worker seconds.`
  const blocks = {
    title: defense ? "Defending the second Push" : "Contesting the center",
    warning,
    scores,
    changes: complete
      ? defense
        ? defenseChanges(study)
        : comparisonTable(study)
      : "<p>Waiting for all matched groups and both identical repeats.</p>",
    tactics,
    schedule,
    record,
  }
  const html = template
    .replace("<!--body-->", () => body)
    .replace("/*CSS*/", () => css)
    .replace(/<!--(\w+)-->/g, (_, k) => blocks[k])
    .replace(/\/\*DATA\*\/\s*null/, () => payload)
  writeFileSync(dir + "/report/watch.html", viewer(rows, calibratedBrief))
  writeFileSync(dir + "/report/index.html", html)
  console.log(record)
  console.table(
    sets.map(([x, y], i) => ({
      arm: arms[i],
      first: x.tally?.points,
      second: y.tally?.points,
    })),
  )
  console.log(dir + "/report/index.html")
  return complete
}
