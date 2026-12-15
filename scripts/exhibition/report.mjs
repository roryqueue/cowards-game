import assert from "node:assert/strict"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { ensure, save, write } from "./session.mjs"
import { authorPacket } from "./feedback.mjs"
import {
  legacyBrief,
  hash,
  seats,
  authors,
  pairsBrief,
  pairs,
} from "./design.mjs"
import {
  results,
  viewer,
  repeats,
  arenas,
  arenaName,
  condition,
  score,
  total,
} from "./results.mjs"

const sheet = readFileSync(new URL("report.css", import.meta.url), "utf8")
const html = (title, body, version = legacyBrief) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Coward’s Game</title><style>${sheet}</style><header>COWARD’S GAME <span>LOCAL / UNRANKED · ${version === legacyBrief ? "2.4" : version === pairsBrief ? "2.6" : "2.5"}</span></header><main><h1>${title}</h1>${body}</main></html>`
const link = (r, label, n = 0) =>
  r.view
    ? `<a href="watch.html#${r.view.key}@${n}">${label}</a>`
    : "Unavailable"
const tally = (s) =>
  s ? `${s.wins}–${s.draws}–${s.losses} <b>${s.points} pt</b>` : "Excluded"
const group = (rows, arena) => rows.filter((r) => r.arena === arena)
const grid = (head, items) =>
  `<table><thead><tr>${head.map((x) => "<th>" + x + "</th>").join("")}</tr></thead><tbody>${items.map((cols) => "<tr>" + cols.map((x) => "<td>" + x + "</td>").join("") + "</tr>").join("")}</tbody></table>`
const status = (r) =>
  r.status === "ok"
    ? r.result
    : `${r.result ?? "–"} · ${r.status} ${[...new Set(r.violations?.map((v) => v.type))].join(", ")}`
export function feedback(dir, state) {
  const all = results(dir, state, "initial")
  assert(
    !state.stop &&
      all.every((r) => r.view) &&
      repeats(dir, state)[0] === "identical",
    "Initial practice incomplete or damaged",
  )
  const receipts = {}
  for (const seat of authors(state)) {
    const rows = all.filter((r) => r.a === seat)
    const entry = state.entries.initial[seat]
    const path = dir + "/feedback/" + seat
    ensure(path)
    const legacy = entry.brief === legacyBrief
    const files = state.paired
      ? { "results.json": authorPacket(rows, true) }
      : {
          "watch.html": viewer(rows, entry.brief),
          "results.json": legacy
            ? rows.map((r) => ({
                arena: r.arena,
                start: condition(r),
                outcome: status(r),
                ...r.summary,
                replay: "watch.html#" + r.view.key + "@0",
              }))
            : authorPacket(rows),
          "index.html": html(
            entry.alias + " · Practice",
            `<p>${entry.track} · Against trained Cautious, Structured orders and Stone cover. Your side and initial initiative are listed first. ${legacy ? "Review your own eight starts and return one complete revision under the original brief." : 'Send the author only <a href="results.json">the JSON packet</a>. The replay links below are for the operator.'}</p><p>P / B / N counts your successful Pushes, Backstabs suffered and no-Advance losses. Scores show W–D–L and points. Any violation excludes its group.</p>` +
              arenas
                .map((arena) => {
                  const set = group(rows, arena)
                  return (
                    `<h2>${arenaName(arena)} · ${tally(score(set))}</h2>` +
                    grid(
                      ["Start", "Result", "P / B / N"],
                      set.map((r) => [
                        link(r, condition(r)),
                        status(r),
                        Object.values(r.summary).join(" / "),
                      ]),
                    )
                  )
                })
                .join(""),
            entry.brief,
          ),
        }
    receipts[seat] = hash(state.paired ? files["results.json"] : files)
    for (const [file, content] of Object.entries(files)) {
      const dest = path + "/" + file
      const text =
        typeof content === "string" ? content : JSON.stringify(content, null, 2)
      if (state.revision) {
        if (file === "results.json")
          assert.equal(
            hash(text),
            hash(
              readFileSync(
                dir + "/private/issued/" + seat + "/" + file,
                "utf8",
              ),
            ),
          )
        writeFileSync(dest, text)
      } else if (existsSync(dest))
        assert.equal(
          hash(readFileSync(dest, "utf8")),
          hash(text),
          "Feedback mismatch",
        )
      else write(dest, text)
    }
    console.log(path + (state.paired ? "/results.json" : "/index.html"))
  }
  if (state.revision) return
  if (state.feedback) assert.deepEqual(state.feedback, receipts)
  else {
    state.feedback = receipts
    save(dir, state)
  }
}

const rate = (value) =>
  value === null ? "—" : Number((value * 100).toFixed(2)) + "%"
const delta = (before, after) =>
  before === null || after === null
    ? "—"
    : (after > before ? "+" : "") + (after - before)
function practice(before, after, seat, alias, version) {
  const sets = (list) =>
    arenas.map((arena) =>
      score(
        group(
          list.filter((r) => r.a === seat),
          arena,
        ),
      ),
    )
  const a = sets(before),
    b = sets(after)
  const first = total(a),
    last = total(b)
  const changes = arenas.flatMap((arena) => {
    const first = group(
      before.filter((r) => r.a === seat),
      arena,
    )
    const last = group(
      after.filter((r) => r.a === seat),
      arena,
    )
    if (!score(first) || !score(last)) return []
    return first.flatMap((r, i) =>
      r.result === last[i].result
        ? []
        : [
            arenaName(arena) +
              " · " +
              condition(r) +
              " · " +
              r.result +
              " → " +
              last[i].result,
          ],
    )
  })
  const active = (row) => row.practice.phases.at(-1).own
  const label = (row) =>
    version === legacyBrief || row.status !== "ok"
      ? status(row)
      : status(row) + " · " + active(row)
  let tradeoff = ""
  const details = before
    .filter((r) => r.a === seat)
    .map((r) => {
      const next = after.find((t) => t.group === r.group)
      const index = arenas.indexOf(r.arena)
      if (
        !tradeoff &&
        version !== legacyBrief &&
        a[index] &&
        b[index] &&
        r.result === "W" &&
        next.result === "W" &&
        active(next) < active(r)
      ) {
        const end = (row) =>
          link(row, String(active(row)), row.view.frames.at(-1)[0])
        tradeoff = `<p>${arenaName(r.arena)} · ${condition(r)} · Both won, with fewer Soldiers still ACTIVE after revision (${end(r)} → ${end(next)}).</p>`
      }
      return [
        arenaName(r.arena),
        condition(r),
        link(r, label(r)),
        link(next, label(next)),
      ]
    })
  return (
    `<h3>${alias}</h3>` +
    grid(
      ["Arena", "Initial", "Revised", "Δ pt"],
      arenas.map((arena, i) => [
        arenaName(arena),
        tally(a[i]),
        tally(b[i]),
        delta(a[i]?.points ?? null, b[i]?.points ?? null),
      ]),
    ) +
    `<p>Share of available points · ${rate(first)} → ${rate(last)}${first !== null && last !== null ? " (" + delta(first * 100, last * 100) + " percentage points)" : ""}</p>` +
    (changes.length
      ? "<p>Changed outcomes<br>" + changes.join("<br>") + "</p>"
      : first !== null && last !== null
        ? "<p>All eight outcomes stayed the same.</p>"
        : "") +
    tradeoff +
    "<details><summary>Compare all eight starts</summary>" +
    (version === legacyBrief
      ? ""
      : "<p>Result · your ACTIVE Soldiers at Match end</p>") +
    grid(["Arena", "Side", "Initial", "Revised"], details) +
    "</details>"
  )
}
function exchange(before, after, seat, alias) {
  const paired = arenas.filter((arena) =>
    [before, after].every((rows) =>
      score(
        group(
          rows.filter((r) => r.a === seat),
          arena,
        ),
      ),
    ),
  )
  const choices = before
    .filter((r) => r.a === seat && paired.includes(r.arena))
    .map((r) => {
      const next = after.find((t) => t.group === r.group)
      if (next?.status !== "ok") return
      const i = r.actions.findIndex(
        (x, j) => next.actions[j] && x.text !== next.actions[j].text,
      )
      if (i === -1) return
      return { r, next, i }
    })
    .filter(Boolean)
  // Prefer the first changed result in schedule order. Otherwise show a
  // different decision with the same result on the terrain board.
  const choice =
    choices.find(({ r, next }) => r.result !== next.result) ??
    choices.find(
      ({ r, next }) => r.arena === "standard-cross" && r.result === next.result,
    ) ??
    choices[0]
  if (!choice) return ""
  const { r, next, i } = choice
  const jump = (row) => {
    const action = row.actions[i]
    const frame = row.view.frames.find((f) => f[0] >= action.sequence)
    return link(row, action.text, frame?.[0] ?? action.sequence)
  }
  return `<article><small>${arenaName(r.arena)} / ${condition(r)}</small><h3>${alias} · choice ${i + 1}</h3>First different Action in this opening against Cautious.<p>${jump(r)} → ${jump(next)}</p>Result · ${r.result === next.result ? "unchanged (" + r.result + ")" : r.result + " → " + next.result}. Backstabs suffered · ${r.summary.backstabsTaken} → ${next.summary.backstabsTaken}.</article>`
}
function highlight(final) {
  const moments = final.flatMap((r) =>
    r.status !== "ok"
      ? []
      : r.view.frames.flatMap(([n, text], i, frames) => {
          if (!text.includes(" pushes ")) return []
          const follow = frames
            .slice(i + 1, i + 6)
            .find((f) => /BACKSTAB|falls/.test(f[1]))
          return [{ r, n, text, follow, start: frames[Math.max(0, i - 3)][0] }]
        }),
  )
  const clip =
    moments.find((m) => m.follow) ??
    moments[0] ??
    final.flatMap((r) => {
      if (r.status !== "ok") return []
      const frames = r.view.frames
      const i = frames.findIndex((f) => f[1].includes("BACKSTAB"))
      return i < 0
        ? []
        : [
            {
              r,
              n: frames[i][0],
              text: frames[i][1],
              start: frames[Math.max(0, i - 3)][0],
            },
          ]
    })[0]
  if (!clip) return ""
  const { r, n, text, follow, start } = clip
  return `<article><small>Final / ${arenaName(r.arena)}</small><h3>${r.view.bottom} vs ${r.view.top}</h3>#${n} · ${text}.${follow ? " #" + follow[0] + " · " + follow[1] + "." : ""}<p>${link(r, "Watch the exchange →", start)}</p></article>`
}
// Among winners who entered the last Phase behind, show the largest
// deficit. Break ties in schedule order. This does not affect scoring.
function comeback(final, a, b) {
  let gap = 0
  let clip = ""
  for (const row of final) {
    if (row.result === "D") continue
    const [winner, phases] =
      row.result === "W" ? [a, row.practice.phases] : [b, row.rival.phases]
    const prior = phases.at(-2)
    if (!prior || prior.opponent - prior.own <= gap) continue
    const end = phases.at(-1)
    const frames = row.view.frames
    const start = frames.find((f) => f[2] === end.phase)
    const finish = frames.at(-11)
    if (!start) continue
    gap = prior.opponent - prior.own
    clip = `<p class="comeback"><strong>${arenaName(row.arena)} · ${winner} came back from ${prior.own}–${prior.opponent} ACTIVE to win ${end.own}–${end.opponent}.</strong><br>${link(row, "Start Phase " + end.phase, start[0])}${finish && finish[0] > start[0] ? " &nbsp; " + link(row, "Watch the finish →", finish[0]) : ""}</p>`
  }
  return clip
}
function finalBreakdown(final, a, b) {
  if (!arenas.every((arena) => score(group(final, arena)))) return ""
  const records = final.map((r) => r.practice),
    opponents = final.map((r) => r.rival)
  const metrics = [
    ["Successful Pushes", (s) => s.pushes.successful],
    ["Blocked Pushes", (s) => s.pushes.blocked],
    ["Lost to Backstab", (s) => s.losses.backstab],
    ["Lost to contraction", (s) => s.losses.contraction],
    ["Lost to no Advance", (s) => s.losses.noAdvance],
    ["Pushed off", (s) => s.losses.pushedOff],
    [
      "Other losses",
      (s) => s.losses.walkedOff + s.losses.voluntaryStone + s.losses.other,
    ],
    ["Still ACTIVE at Match end", (s) => s.phases.at(-1).own],
  ]
  const rows = metrics.map(([label, count]) => [
    label,
    ...[records, opponents].map((list) =>
      list.reduce((n, s) => n + count(s), 0),
    ),
  ])
  return (
    comeback(final, a, b) +
    "<details><summary>Compare Pushes and losses across the eight finals</summary><p>Each finalist started with 64 Soldiers across eight Matches. Each loss counts only the first exit from ACTIVE.</p>" +
    grid(["Public events", a, b], rows) +
    "</details>"
  )
}
function byline(entry) {
  const names = new Map([
    ["gpt-6.3-astra", "GPT-6.3 Astra"],
    ["gpt-6.2-sol", "GPT-6.2 Sol"],
  ])
  return (names.get(entry.model) ?? entry.alias) + " · " + entry.track
}
export function report(dir, state) {
  const before = results(dir, state, "initial"),
    after = results(dir, state, "revision"),
    final = results(dir, state, "final")
  const all = [...before, ...after, ...final]
  const checks = repeats(dir, state)
  const missing = all.filter((r) => r.status !== "ok")
  const entries = seats.map(
    (s) =>
      state.entries.revision[s] ??
      state.entries.initial[s] ?? { alias: s, track: "absent" },
  )
  const [a, b] = entries.map((e) => e.alias)
  const fixtures = entries.every((e) => e.track === "fixture")
  const track = fixtures
    ? "Scripted fixtures · No model entered or learned from feedback."
    : entries.some((e) => e.track === "human-assisted")
      ? "Assisted exhibition · Excluded from model-only comparisons."
      : "Self-reported authorship and usage."
  const warning =
    missing.length || state.stop || checks.some((c) => c !== "identical")
      ? `<section class="warning"><strong>Incomplete or excluded · ${missing.length} of 40 conditions</strong><p>${state.stop ?? "Only complete valid groups score."} No failed run earns a draw.</p><details open><summary>Condition log</summary>${missing.map((r) => `<div>${r.key} · ${status(r)}</div>`).join("")}</details></section>`
      : ""
  const table = entries.map((entry, i) => {
    const groups = arenas.map((arena) => score(group(final, arena), i === 1))
    return [entry.alias, ...groups.map(tally), rate(total(groups))]
  })
  const games = arenas
    .map(
      (arena) =>
        `<section><h3>${arenaName(arena)}</h3>` +
        group(final, arena)
          .map(
            (r) =>
              `<div class="game">${link(r, condition(r) + " ↗")} <strong>${status(r)}</strong></div>`,
          )
          .join("") +
        "</section>",
    )
    .join("")
  const cards =
    highlight(final) +
    seats
      .map((seat, i) => exchange(before, after, seat, entries[i].alias))
      .join("")
  const version = entries.find((e) => e.brief)?.brief ?? "—"
  const body = `<p>${track} Two known development arenas. One pair cannot establish a general ranking.</p>
 <p>${entries.map(byline).join(" &nbsp; / &nbsp; ")}<br>Structured orders · Stone cover · TypeScript · Brief ${version}</p>
 ${warning}
 <h2>Final exhibition</h2>
 ${grid(["Finalist", "Smoke", "Standard Cross", "Share"], table)}
 <p>W–D–L · Win 1, draw ½, loss 0. Each arena supplies half the available points.</p>
 <div class="columns">${games}</div>
 <p>Links give ${a}’s side, initial initiative and result against ${b}. Blue starts at the bottom. Select Play or jump to a Push or loss.</p>
 ${version === legacyBrief ? "" : finalBreakdown(final, a, b)}
 ${cards ? '<h2>Watch the exchanges</h2><div class="cards">' + cards + "</div>" : ""}
 <h2>Paired practice · vs trained Cautious</h2>
 <p>${fixtures ? "Scout switched signal 1 → 2. Reckless changed pressure 6 → −5. " : ""}Each revision repeats the same eight openings. A different Action can change later positions even if the winner stays the same.</p>
 ${seats.map((s, i) => practice(before, after, s, entries[i].alias, version)).join("")}
 <h2>Run record</h2><p>${all.filter((r) => r.view).length}/40 recorded · ${Math.round(state.elapsed / 1000)} s of 2,700 s · Unscored repeats (initial / final) · ${checks.join(" / ")}.</p>
 ${state.incident ? "<p>Opening check paused on Standard Cross. The original recording passed after comparing terrain by coordinates. No replacement Match.</p>" : ""}
 <small>Four conditions per group · Both seats × both initiative orders · v1.4 rules · runtime ABI v1.19</small>`
  const path = dir + "/report/"
  writeFileSync(
    path + "watch.html",
    viewer([...final, ...before, ...after], version),
  )
  writeFileSync(path + "index.html", html(a + " vs " + b, body, version))
  console.table(
    table.map((row) => row.map((cell) => cell.replace(/<\/?b>/g, ""))),
  )
  console.log(path + "index.html")
}
