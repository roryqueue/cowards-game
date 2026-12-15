import assert from "node:assert/strict"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { ensure, save, write } from "./session.mjs"
import { authorPacket } from "./feedback.mjs"
import { contractionPage, inspectContractions } from "./contraction.mjs"
import {
  legacyBrief,
  hash,
  seats,
  authors,
  pairsBrief,
  calibratedBrief,
  opponentNames,
  rivalIds,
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
  practiceScore,
  practiceContrast,
  total,
} from "./results.mjs"

const sheet = readFileSync(new URL("report.css", import.meta.url), "utf8")
const html = (title, body, version = legacyBrief) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} · Coward’s Game</title><style>${sheet}</style><header>COWARD’S GAME <span>LOCAL / UNRANKED · ${version === legacyBrief ? "2.4" : version === pairsBrief ? "2.6" : version === calibratedBrief ? "2.7" : "2.5"}</span></header><main><h1>${title}</h1>${body}</main></html>`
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
    receipts[seat] = hash(
      state.paired ? JSON.stringify(files["results.json"], null, 2) : files,
    )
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
  return firstChange(
    before.filter((r) => r.a === seat && paired.includes(r.arena)),
    after,
    alias,
  )
}
function firstChange(before, after, alias) {
  const choices = before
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
  return `<article><small>${arenaName(r.arena)} / ${condition(r)}</small><h3>${alias} · choice ${i + 1}</h3>First different Action in this opening against ${opponentNames[r.b]}.<p>${jump(r)} → ${jump(next)}</p>Result · ${r.result === next.result ? "unchanged (" + r.result + ")" : r.result + " → " + next.result}. Backstabs suffered · ${r.summary.backstabsTaken} → ${next.summary.backstabsTaken}.</article>`
}
// A contraction can remove many Soldiers in consecutive frames. Start on
// the intact board so viewers can see which positions survive the shrink.
export function finishFrame(frames) {
  const cut = frames.findLastIndex((f) => f[1].startsWith("Contraction ·"))
  return cut > 0 && frames.length - cut >= 11 && frames.length - cut <= 20
    ? frames[cut - 1]
    : (frames.at(-11) ?? frames[0])
}
function highlight(final, preferRecovery = false) {
  const moments = final.flatMap((r) =>
    r.status !== "ok"
      ? []
      : r.view.frames.flatMap(([n, text, phase], i, frames) => {
          if (!text.includes(" pushes ")) return []
          const follow = frames
            .slice(i + 1, i + 6)
            .find((f) => /BACKSTAB|falls/.test(f[1]))
          const prior =
            r.result === "D"
              ? null
              : (r.result === "W" ? r.practice : r.rival).phases[phase - 2]
          const deficit = prior ? prior.opponent - prior.own : 0
          return [
            {
              r,
              n,
              text,
              follow,
              deficit,
              start: frames[Math.max(0, i - 3)][0],
            },
          ]
        }),
  )
  if (preferRecovery) moments.sort((a, b) => b.deficit - a.deficit)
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
  const finish = preferRecovery
    ? `<p>${link(r, "Watch the ending →", finishFrame(r.view.frames)[0])}</p>`
    : ""
  return `<article><small>Final / ${arenaName(r.arena)}</small><h3>${r.view.bottom} vs ${r.view.top}</h3>#${n} · ${text}.${follow ? " #" + follow[0] + " · " + follow[1] + "." : ""}<p>${link(r, "Watch the exchange →", start)}</p>${finish}</article>`
}
// v2.5 sampled only the last Phase. Paired reports consider every Phase.
function comeback(final, a, b, allPhases = false) {
  let gap = 0
  let clip = ""
  for (const row of final) {
    if (row.result === "D") continue
    const [winner, phases] =
      row.result === "W" ? [a, row.practice.phases] : [b, row.rival.phases]
    const prior = allPhases
      ? phases
          .slice(0, -1)
          .sort((x, y) => y.opponent - y.own - (x.opponent - x.own))[0]
      : phases.at(-2)
    if (!prior || prior.opponent - prior.own <= gap) continue
    const end = phases.at(-1)
    const frames = row.view.frames
    const start = frames.find((f) => f[2] === prior.phase + 1)
    const finish = allPhases ? finishFrame(frames) : frames.at(-11)
    if (!start) continue
    gap = prior.opponent - prior.own
    clip = `<p class="comeback"><strong>${arenaName(row.arena)} · ${winner} came back from ${prior.own}–${prior.opponent} ACTIVE to win ${end.own}–${end.opponent}.</strong><br>${link(row, "Start Phase " + start[2], start[0])}${finish && finish[0] > start[0] ? " &nbsp; " + link(row, "Watch the finish →", finish[0]) : ""}</p>`
  }
  return clip
}
function finalBreakdown(final, a, b) {
  if (!arenas.every((arena) => score(group(final, arena)))) return ""
  return comeback(final, a, b) + lossTable(final, a, b)
}
function lossTable(final, a, b) {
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
    "<details><summary>Compare Pushes and losses across the eight finals</summary><p>Each column covers 64 starting Soldiers across eight Matches. Each loss counts only the first exit from ACTIVE.</p>" +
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
  const inspect = state.roster ? inspectContractions : undefined
  const before = results(dir, state, "initial", inspect),
    after = results(dir, state, "revision", inspect),
    final = results(dir, state, "final", inspect)
  const all = [...before, ...after, ...final]
  const checks = repeats(dir, state)
  const missing = all.filter((r) => r.status !== "ok")
  const entries = authors(state).map(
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
  if (state.paired)
    return pairsReport(
      dir,
      state,
      before,
      after,
      final,
      entries,
      warning,
      track,
      checks,
    )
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

// Each column is an independent final. Practice uses complementary starts
// from the two samples, never a two-start group on its own.
function pairsReport(
  dir,
  state,
  before,
  after,
  final,
  entries,
  warning,
  track,
  checks,
) {
  const version = state.roster ? calibratedBrief : pairsBrief
  const labels = Object.fromEntries(
    authors(state).map((s, i) => [s, entries[i].alias]),
  )
  const sideNames = ["a", "b"].map((m) => {
    const aliases = pairs.map((pair) => labels[pair[m === "a" ? 0 : 1]])
    const short = aliases[0].replace(/ 1$/, "")
    return aliases[1] === short + " 2" ? short : aliases.join(" + ")
  })
  const groups = pairs.map(([a]) => final.filter((r) => r.a === a))
  const table = sideNames.map((name, i) => {
    const scores = groups.map((g) => score(g, i === 1))
    const points = scores.every(Boolean)
      ? scores[0].points + scores[1].points
      : null
    return [
      name,
      ...scores.map(tally),
      points === null ? "—" : `<b>${points}/8</b> · ${rate(total(scores))}`,
    ]
  })
  const gameLists = groups
    .map((rows, i) => {
      const [a, b] = pairs[i].map((s) => labels[s])
      const games = rows
        .map(
          (r) =>
            `<div class="game">${link(r, condition(r) + " ↗")} <strong>${status(r)}</strong></div>`,
        )
        .join("")
      const firstWins = rows.filter(
        (r) =>
          r.result !== "D" &&
          (r.result === "W") ===
            (r.slot.initialInitiativePlayerId === "player:duel:a"),
      ).length
      const summary = score(rows)
        ? `<p>First initiative won ${firstWins} of 4.</p>`
        : ""
      return `<section><small>PAIR ${i + 1}</small><h3>${a} vs ${b}</h3>${games}${summary}</section>`
    })
    .join("")
  const practice = []
  const valid = new Set()
  const swings = []
  const ending = (r) => {
    const { own, opponent } = r.practice.phases.at(-1)
    return link(
      r,
      r.result + " " + own + "–" + opponent,
      r.view.frames.at(-1)[0],
    )
  }
  for (const [i, m] of ["a", "b"].entries()) {
    for (const rival of rivalIds(state.roster)) {
      const first = practiceScore(before, "initial", m, rival)
      const last = practiceScore(after, "revision", m, rival)
      if (first && last) {
        valid.add(m + rival)
        for (const r of before.filter((r) => r.a[0] === m && r.b === rival)) {
          const next = after.find((t) => t.group === r.group)
          if (r.result !== next.result)
            swings.push(
              `${labels[r.a]} vs ${opponentNames[rival]} · ${condition(r)} · ${ending(r)} → ${ending(next)}`,
            )
        }
      }
      practice.push([
        sideNames[i],
        opponentNames[rival],
        tally(first),
        tally(last),
        delta(first?.points ?? null, last?.points ?? null),
      ])
    }
  }
  const contrasts = [
    ["Initial", practiceContrast(before, "initial", state.roster)],
    ["Revised", practiceContrast(after, "revision", state.roster)],
  ]
  const [left, right] = rivalIds(state.roster).map((id) => opponentNames[id])
  const comparison = contrasts
    .map(([name, contrast]) => {
      if (!contrast) return `<section><h3>${name}</h3>Excluded</section>`
      const { points, different } = contrast
      const links = different
        .map(
          ([a, b]) =>
            `<p>${labels[a.a]} · ${condition(a)}<br>${left} ${ending(a)} · ${right} ${ending(b)}</p>`,
        )
        .join("")
      return `<section><h3>${name} · ${points}/16 points</h3><b>${different.length}/8</b> openings with different outcomes${links}</section>`
    })
    .join("")
  const result = (row) =>
    link(
      row,
      status(row) +
        (row.status === "ok" ? " · " + row.practice.phases.at(-1).own : ""),
    )
  const comparisons = authors(state)
    .map((seat) => {
      const rows = before.filter((r) => r.a === seat)
      const starts = rows.map((r) => {
        const revised = after.find((t) => t.group === r.group)
        return [opponentNames[r.b], condition(r), result(r), result(revised)]
      })
      const comparable = rows.filter((r) => valid.has(r.a[0] + r.b))
      const same =
        comparable.length === 4 &&
        comparable.every(
          (r) =>
            hash(r.view.frames) ===
            hash(after.find((t) => t.group === r.group).view.frames),
        )
      const example = same
        ? "<p>All four openings have identical public replay frames before and after revision.</p>"
        : firstChange(comparable, after, labels[seat])
      return `<section><h3>${labels[seat]}</h3>${example}
      <details><summary>Compare all four starts</summary>${grid(["Against", "Start", "Initial", "Revised"], starts)}</details></section>`
    })
    .join("")
  const endings = groups
    .map((rows, i) =>
      score(rows)
        ? comeback(rows, ...pairs[i].map((s) => labels[s]), true)
        : "",
    )
    .join("")
  const clips = groups
    .map((rows) => (score(rows) ? highlight(rows, true) : ""))
    .join("")
  const study = state.roster && !warning
  if (study)
    writeFileSync(
      dir + "/report/contraction.html",
      contractionPage(final, before, after, sideNames),
    )
  const body = `<p>Smoke · Two independent pairs · Structured orders · Stone cover</p>
 <p>${entries.slice(0, 2).map(byline).join(" &nbsp; / &nbsp; ")}<br>${track} Two samples on one known board cannot establish a model ranking.</p>
 ${warning}
 <h2>Final exhibition</h2>
 ${grid(["Entries", "Pair 1", "Pair 2", "Combined"], table)}
 ${study ? '<p><a href="contraction.html">Watch the race for the center →</a></p>' : ""}
 <p>W–D–L · Win 1, draw ½, loss 0. Both pairs count equally. Each link gives the first entrant’s side, initial initiative and result.</p>
 <div class="columns">${gameLists}</div>
 ${groups.every((g) => score(g)) ? lossTable(final, ...sideNames) : ""}
 ${endings}
 ${clips ? '<h2>Watch the finals</h2><div class="columns">' + clips + "</div>" : ""}
 <h2>Did practice results improve?</h2>
 <p>Each row combines four matched starts. Pair 1 practiced as Blue first and Orange second. Pair 2 took the complementary starts. Each entrant faced both opponents under the same conditions before and after revision.</p>
 ${grid(["Entries", "Opponent", "Initial", "Revised", "Δ pt"], practice)}
 ${swings.length ? '<h3>Changed outcomes</h3><p class="swings">Select an ending to compare ACTIVE counts, initial → revised.<br>' + swings.join("<br>") + "</p>" : ""}
 <h2>What changed with the opponent?</h2>
 <p>Each opening keeps the same submission, side and initiative. Compare the endings where a win, draw or loss changed between ${left} and ${right}. Scores count points earned by all four entrants. The links show remaining ACTIVE Soldiers.</p>
 <div class="columns contrasts">${comparison}</div>
 <h2>Compare the decisions</h2>
 <p>Follow a linked Action to see the first different choice in a Match, initial on the left and revised on the right. Expand a comparison for every outcome and the number of ACTIVE Soldiers at the end. Each sample had different practice starts.</p>
 <div class="columns">${comparisons}</div>
 <h2>Run record</h2>
 <p>${[...before, ...after, ...final].filter((r) => r.view).length}/40 recorded · ${Math.round(state.elapsed / 1000)} s of 2,700 s · Unscored repeats (initial / final) · ${checks.join(" / ")}.</p>
 <small>Brief ${version} · TypeScript · v1.4 rules · runtime ABI v1.19</small>`
  const path = dir + "/report/"
  writeFileSync(
    path + "watch.html",
    viewer([...final, ...before, ...after], version),
  )
  writeFileSync(
    path + "index.html",
    html(sideNames.join(" vs "), body, version),
  )
  console.table(
    table.map((row) => row.map((cell) => cell.replace(/<\/?b>/g, ""))),
  )
  console.log(path + "index.html")
}
