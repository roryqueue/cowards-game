import { readFileSync, writeFileSync } from "node:fs"
import { studySprites } from "../balance/arenas/sprites.mjs"
import { calibratedBrief, counterLimit } from "./design.mjs"
import { results, repeats, viewer } from "./results.mjs"
import { labels } from "./counter.mjs"
import { comparison, inspectCounter, outcome } from "./counter-score.mjs"

const arms = ["Sol control", "Race", "Contest", "Late"]
const starts = ["Blue first", "Blue second", "Orange first", "Orange second"]
const matchName = (r) =>
  (r.bottom === r.b ? "Blue" : "Orange") +
  " " +
  (r.slot.initialInitiativePlayerId === "player:duel:b" ? "first" : "second")
const table = (head, rows) =>
  `<table><thead><tr>${head.map((x) => "<th>" + x + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table>`
const score = (g) =>
  g.tally
    ? `<b>${g.tally.points}/4</b> · ${g.tally.wins}–${g.tally.draws}–${g.tally.losses}`
    : "Excluded"
function link(r) {
  return r.view
    ? `<a href="watch.html#${r.view.key}@0" aria-label="${labels[r.b]} vs ${labels[r.a]} · ${matchName(r)} · ${r.status}">${r.status === "ok" ? outcome(r) : "×"}</a>`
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

function evidence(r) {
  if (r.status !== "ok") return null
  const { trace, view } = r
  const b = r.bottom === r.b ? 0 : 1
  const at = (n) => view.frames.findIndex((f) => f[0] >= n)
  const shot = (i, j = i) => {
    const [n, text, , , , inset, pieces] = view.frames[i]
    return {
      n,
      text,
      inset,
      pieces,
      href: "watch.html#" + view.key + "@" + view.frames[j][0],
    }
  }
  const after = (phase) => {
    const cut = trace.cuts.find((c) => c.phase === phase)
    return cut ? shot(at(cut.event)) : null
  }
  const cut = trace.cuts.find((c) => c.phase === 2)
  const hit = trace.hits[0]
  const last = view.frames.length - 1
  const first = hit ? at(hit.event) : -1
  return {
    blue: b === 0,
    name: labels[r.b],
    defender: labels[r.a],
    start: matchName(r),
    outcome: outcome(r),
    first: after(1),
    phase: after(2),
    third: after(3),
    center: cut ? [cut.center[b], cut.center[1 - b]] : null,
    hit: hit ? shot(first, Math.max(0, first - 3)) : null,
    ending: shot(last, Math.max(0, last - 14)),
    lost: r.rival.losses.contraction,
    attacks: trace.hits.map((h) => ({
      phase: h.phase,
      kind: h.kind,
      event: h.event,
      href:
        "watch.html#" +
        view.key +
        "@" +
        view.frames[Math.max(0, at(h.event) - 3)][0],
    })),
  }
}
export function report(dir, state) {
  const rows = results(dir, state, "counter", inspectCounter)
  const checks = repeats(dir, state)
  const study = comparison(rows, checks, !!state.stop || !!state.running)
  const { complete, sets, aligned } = study
  const data = sets.map((pair) => pair.map((g) => g.starts.map(evidence)))
  const scores = table(
    ["Challenger", "vs Astra 1", "vs Astra 2"],
    sets.map(([l, r], i) => [arms[i], score(l), score(r)]),
  )
  const tactics = table(
    ["Entry", "Against", "Center¹", "Backstabs", "Pushes", "Lost²"],
    sets.flatMap((pair, i) =>
      pair.map((g, j) => {
        if (!g.tally) return [arms[i], labels[g.a], "—", "—", "—", "—"]
        const games = data[i][j]
        const totals = (kind) =>
          games.flatMap((m) => m.attacks).filter((e) => e.kind === kind).length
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
        `<h3>Against Astra ${j + 1}</h3>` +
        table(
          ["Challenger", ...starts],
          sets.map((pair, i) => [
            arms[i],
            ...starts.map(
              (label) =>
                `<div class="game">${link(pair[j].starts.find((r) => matchName(r) === label))}</div>`,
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
  const css = readFileSync(new URL("report.css", dirURL), "utf8")
  const payload = JSON.stringify({
    data,
    arms,
    sprites: studySprites(),
  }).replaceAll("<", "\\u003c")
  const verified = rows.filter((r) => r.view)
  const controls = sets[0].flatMap((g) => g.starts).filter((r) => r.view)
  const record = `${verified.length}/32 verified recordings including ${controls.length} archived controls · ${aligned}/8 Late openings match their controls through contraction two · Repeats ${checks.join(" / ")} · ${(state.elapsed / 1000).toFixed(1)} of ${counterLimit / 1000} worker seconds.`
  const blocks = {
    warning,
    scores,
    changes: complete
      ? comparisonTable(study)
      : "<p>Waiting for all matched groups and both identical repeats.</p>",
    tactics,
    schedule,
    record,
  }
  const html = template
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
