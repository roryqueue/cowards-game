import { readFileSync, writeFileSync } from "node:fs"
import { names, probes } from "./calibration.mjs"
import { evaluate } from "./calibration-score.mjs"
import { condition, results, repeats, viewer } from "./results.mjs"
import { settings } from "./design.mjs"

const pairName = (p) => p.ids.map((id) => names[id]).join(" + ")
const tally = (s) =>
  s ? `${s.wins}–${s.draws}–${s.losses} · <b>${s.points} pt</b>` : "Excluded"
const link = (r, label, n = 0) =>
  r.view
    ? `<a href="watch.html#${r.view.key}@${n}">${label}</a>`
    : "Unavailable"
const table = (titles, rows) =>
  `<table><thead><tr>${titles.map((t) => "<th>" + t + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((cell, i) => `<td data-title="${titles[i]}">${cell}</td>`).join("") + "</tr>").join("")}</tbody></table>`

function matrix(entry) {
  const cards = probes
    .map((a, i) => {
      const games = entry.starts
        .filter((r) => r.a === a)
        .map((r) => {
          const label = condition(r)
          const button = r.view
            ? `<a class="${r.status === "ok" ? r.result : "invalid"}" aria-label="${names[a]} vs ${names[r.b]} · ${label} · ${r.result}" href="watch.html#${r.view.key}@0">${r.result}</a>`
            : "—"
          return `<div class="game">${button}</div>`
        })
        .join("")
      return `<div><small>${names[a]} · ${tally(entry.scores[i])}</small><div class="starts">${games}</div></div>`
    })
    .join("")
  return `<section class="line"><h3>${names[entry.id]}<small>${entry.points === null ? "Excluded" : entry.points + " / 8"}</small></h3>${cards}</section>`
}

function compare(pairs, selected) {
  return table(
    ["Roster", "Astra 25", "Sol 25", "Different", "Screen"],
    pairs.map((p) => [
      pairName(p),
      ...(p.points ?? ["—", "—"]),
      p.different?.length ?? "—",
      p === selected
        ? "<b>Selected</b>"
        : p.eligible
          ? "Qualifies"
          : p.reasons.join(" · "),
    ]),
  )
}
function moments(pair) {
  if (!pair?.different?.length) return ""
  const cards = probes
    .map((a) => {
      const match = pair.different.find(([r]) => r.a === a)
      if (!match) return ""
      return `<article><small>${names[a]} · ${condition(match[0])}</small><h3>Same opening, different result</h3>${match
        .map((r) => {
          const frames = r.view.frames
          const loss = r.practice.moments[0] ?? r.practice.moments[1]
          const index = loss
            ? frames.findIndex((f) => f[0] === loss.event)
            : frames.length - 1
          const n = frames[Math.max(0, index - 3)][0]
          const { own, opponent } = r.practice.phases.at(-1)
          return `<p>Against ${names[r.b]} · ${link(r, "Watch exchange", n)}<br>${link(r, "Finish · " + r.result + " " + own + "–" + opponent, frames.at(-1)[0])}</p>`
        })
        .join("")}</article>`
    })
    .join("")
  return `<h2>Watch the contrast</h2><p>First different outcome per entry against ${pairName(pair)}. Jump back three frames before the entry’s first loss, or the opponent’s first loss if the entry lost nobody. Endings show ACTIVE counts.</p><div class="columns">${cards}</div>`
}
function tactics(entries) {
  const rows = entries.map(({ id, starts, points }) => {
    if (points === null) return [names[id], "—", "—", "—", "—", "—"]
    const sum = (fn) => starts.reduce((n, r) => n + fn(r), 0)
    return [
      names[id],
      sum((r) => r.rival.pushes.successful),
      sum((r) => r.practice.losses.backstab),
      sum((r) => r.practice.losses.contraction),
      sum((r) => r.practice.losses.noAdvance),
      sum((r) => r.practice.losses.pushedOff),
    ]
  })
  return table(
    [
      "Opponent",
      "Pushes",
      "Backstab",
      "Contraction",
      "No Advance",
      "Pushed off",
    ],
    rows,
  )
}
export function calibrationReport(dir, state) {
  const rows = results(dir, state, "calibration")
  const checks = repeats(dir, state)
  const study = evaluate(rows, checks, !!state.stop || !!state.running)
  const { selected, complete, byOpponent, reference, pairs } = study
  const invalid = rows.filter((r) => r.status !== "ok")
  const pick = selected
    ? pairName(selected)
    : complete
      ? "No pair qualified"
      : "Selection withheld"
  const info = selected
    ? `Astra 25 scored ${selected.points[0]}/8 and Sol 25 scored ${selected.points[1]}/8. The two opponents produced different results in ${selected.different.length}/8 matched openings.`
    : "Both repeats and all twelve valid groups are required. The screen stays fixed."
  const warning = complete
    ? ""
    : `<section class="warning">Incomplete · ${invalid.length} excluded or missing starts. ${state.stop ?? ""}<details><summary>Inspect conditions</summary>${invalid.map((r) => "<div>" + r.key + " · " + r.status + " " + (r.violations ?? []).map((v) => v.type).join(", ") + "</div>").join("")}</details></section>`
  const css = ["report", "calibration"]
    .map((name) =>
      readFileSync(new URL(name + ".css", import.meta.url), "utf8"),
    )
    .join("\n")
  const chosen = selected ?? pairs.find((p) => p.different?.length)
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
 <title>Practice calibration · Coward’s Game</title><style>${css}</style>
 <header>COWARD’S GAME <span>SMOKE / LOCAL · 2.7</span></header><main>
 <h1>Practice calibration</h1>
 ${warning}
 <section class="choice"><small>DEVELOPMENT ROSTER</small><h2>${pick}</h2><p>${info}</p></section>
 <p>Scores belong to <strong>Astra 25</strong> and <strong>Sol 25</strong>, the initial v2.5 entries. Higher scores mean easier practice. Each entry faced the same four starts per opponent. This comparison covers one known board.</p>
 <h2>Replay all openings</h2><p>Read each row from left to right. Select a result for the full replay. W–D–L awards 1, ½ or 0 points.</p>
 <div class="line legend"><span>Opponent</span>${probes.map(() => "<div class='starts'><span>Blue 1st</span><span>Blue 2nd</span><span>Orange 1st</span><span>Orange 2nd</span></div>").join("")}</div>
 ${byOpponent.map(matrix).join("")}
 <p>Cautious uses eight verified v2.5 recordings. Pincer and the four v2.6 finalists played 40 new Matches. Blue starts at the bottom.</p>
 ${moments(chosen)}
 <h2>Which pairs qualify?</h2>
 <p>Both entries must score 2–6 out of eight. Each opponent must concede 1–7 points. At least two of eight outcomes must differ when only the opponent changes.</p>
 ${compare([reference, ...pairs], selected)}
 <p>Cautious + Pincer is the reference. Among qualifying finalist pairs, prefer more different outcomes, then totals closer to four points per entry, then table order.</p>
 <h2>How did they play?</h2><p>Successful Pushes by the opponent and the development entries’ losses across eight starts. Each Soldier counts once at first exit from ACTIVE. These observations carry no points.</p>
 ${tactics(byOpponent)}
 <h2>Run record</h2><p>${rows.filter((r) => r.b !== "cautious" && r.view).length}/40 new recordings · ${Math.round(state.elapsed / 1000)} of 2,700 seconds · Unscored repeats ${checks.join(" / ")}.</p>
 <small>Structured orders · Stone cover · TypeScript · Development evidence only</small>
 </main></html>`
  const roster = {
    version: "2.7.0",
    complete,
    manifest: state.calibration,
    arena: "smoke",
    settings,
    opponents: (selected?.ids ?? []).map((id) => ({
      id,
      ...state.entries.calibration[id],
      file: id + "/calibration.ts",
    })),
  }
  writeFileSync(dir + "/private/roster.json", JSON.stringify(roster, null, 2), {
    mode: 0o600,
  })
  writeFileSync(dir + "/report/watch.html", viewer(rows, "2.7.0"))
  writeFileSync(dir + "/report/index.html", html)
  console.table(
    [reference, ...pairs].map((p) => ({
      pair: pairName(p),
      points: p.points?.join(" / "),
      different: p.different?.length,
      eligible: p.eligible,
    })),
  )
  console.log(pick, dir + "/report/index.html")
  return study
}
