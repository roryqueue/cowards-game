import { points } from "../format.mjs"
import { escape, link, file } from "./pages.mjs"
import { openFixture, regular } from "./highlights.mjs"

const sum = (rows, fn) => rows.reduce((n, r) => n + fn(r), 0)
const title = (t) => t.charAt(0).toUpperCase() + t.slice(1)
const plays = (g, t) => t === g.bottom || t === g.top
const score = (rows, t) => sum(rows, (g) => points(g.winner, t))
const table = (headers, rows) =>
  `<div class="scroll" tabindex="0"><table><thead><tr>${headers.map((h) => "<th>" + h + "</th>").join("")}</tr></thead><tbody>${rows.map((row) => "<tr>" + row.map((v) => "<td>" + v + "</td>").join("") + "</tr>").join("")}</tbody></table></div>`
const watch = (g, text, n = 0) => `<a href="${link(g, n)}">${text}</a>`
const fixture = (g) => title(g.bottom) + " v " + title(g.top)
const result = (g) => (g.winner ? title(g.winner) + " won" : "Draw")
const outcome = (g) => [
  g.stage + " " + g.day,
  watch(g, fixture(g)),
  g.arenaName,
  title(g.first),
  result(g),
]
const headers = ["Stage", "Blue v Orange", "Arena", "First", "Result"]
const event = (g, n) => watch(g, "#" + n, n)
const share = (rows, t) =>
  rows.length ? score(rows, t) + " / " + 3 * rows.length : "—"

export function profile(games, team) {
  const matches = games.filter((g) => regular(g) && plays(g, team))
  const count = (g) => g.highlights.pushCounts[g.bottom === team ? 0 : 1]
  const mean = sum(matches, count) / matches.length
  const sample = matches.toSorted(
    (a, b) => Math.abs(count(a) - mean) - Math.abs(count(b) - mean),
  )[0]
  return {
    id: team,
    description: `${sum(matches, count)} opposing Pushes over ${matches.length} Matches. ${sum(matches, (g) => Number(count(g) > 0))} with at least one.`,
    example: sample.key,
  }
}

function why(g) {
  const {
    reversals,
    close,
    comeback,
    deficit,
    collapse,
    star,
    pushes,
    contractions,
    hook,
  } = g.highlights
  const facts = [
    hook.text + " at " + event(g, hook.sequence),
    pushes + " opposing Pushes",
    contractions + " contractions",
  ]
  if (hook.reply) facts.push("Return Push at " + event(g, hook.reply))
  if (reversals.length)
    facts.push(
      "Lead changes at " + reversals.map((n) => event(g, n)).join(", "),
    )
  if (comeback)
    facts.push(
      (collapse ? "Collapse from " : "Comeback from ") +
        deficit.blue +
        "–" +
        deficit.orange +
        " at " +
        event(g, deficit.sequence),
    )
  if (close) facts.push("At most one ACTIVE survivor")
  if (star)
    facts.push(
      star.name +
        " pushed opponents at " +
        star.sequences.map((n) => event(g, n)).join(", "),
    )
  if (g.upset)
    facts.push(
      "Upset · prior points per start " +
        g.expectation.map((p) => p.toFixed(2)).join(" / "),
    )
  if (g.consequential)
    facts.push("Changing this result changes first place or the cutoff group")
  return facts.join(" · ")
}
export function fixtures(data) {
  const { games, edition, teams, picks, rounds, rivals } = data
  return {
    edition,
    ...(data.championship
      ? {
          championship: data.championship,
          rehearsal: data.rehearsal,
          knockout: file(
            games.find((g) => g.stage === "semi" || g.stage === "quarter"),
          ),
        }
      : {}),
    teams,
    picks,
    rounds,
    rivals: rivals.map((r) => r.examples),
    games: games
      .filter(openFixture)
      .map(
        ({ key, stage, bottom, top, day, first, arenaName, highlights }) => ({
          key,
          stage,
          bottom,
          top,
          day,
          first,
          arenaName,
          hook: highlights.hook,
          pushes: highlights.pushes,
          contractions: highlights.contractions,
        }),
      ),
  }
}
export function scoreSheet(games) {
  return [
    [
      "matchId",
      "stage",
      "day",
      "arena",
      "ordinal",
      "bottom",
      "top",
      "first",
      "winner",
      "bluePoints",
      "orangePoints",
      "bottomRevision",
      "topRevision",
      "replay",
    ],
    ...games.map((g) => [
      g.matchId,
      g.stage,
      g.day,
      g.arena,
      g.ordinal,
      g.bottom,
      g.top,
      g.first,
      g.winner ?? "DRAW",
      points(g.winner, g.bottom),
      points(g.winner, g.top),
      ...g.programs.map((p) => p.id),
      file(g),
    ]),
  ]
    .map((r) => r.join(",") + "\n")
    .join("")
}
function changes(data, session) {
  const { team, day, revision } = session
  const prior = data.sessions.find((s) => s.team === team && s.day === day - 1)
  if (!prior) return "Opening entry"
  if (prior.revision === revision) return "Retained"
  if (session.stage) return "Changed"
  const stable = data.sessions.filter(
    (s) =>
      s.day === day &&
      s.team !== team &&
      data.sessions.some(
        (p) =>
          p.day === day - 1 && p.team === s.team && p.revision === s.revision,
      ),
  )
  const comparisons = stable.map(({ team: other }) => {
    const examples = [day - 1, day].map((d) => {
      const group = data.games.filter(
        (g) => regular(g) && g.day === d && plays(g, other) && plays(g, team),
      )
      const falls = (g) => g.highlights.falls[g.bottom === team ? 0 : 1]
      const example = group.find((g) => falls(g).length)
      const n = sum(group, (g) => falls(g).length)
      const count = n === 1 ? "1 fall" : n + " falls"
      return (
        watch(group[0], share(group, team) + " on " + group[0].arenaName) +
        " (" +
        (example ? watch(example, count, falls(example)[0]) : count) +
        ")"
      )
    })
    return "against unchanged " + title(other) + " · " + examples.join(" → ")
  })
  return ["Changed", ...comparisons].join("<br>")
}

function stageName(stage) {
  return (
    {
      quarter: "Quarterfinal",
      semi: "Semifinal",
      "final-a": "Final · first three",
      "final-b": "Final · last four",
    }[stage] ?? stage
  )
}

function bracket(data) {
  if (!data.cup?.length) return ""
  const { champion, seeds } = data.cup.at(-1)
  const seeded = (t) => "#" + (seeds.indexOf(t) + 1) + " " + title(t)
  const rows = []
  for (const batch of data.cup) {
    for (const tie of batch.ties) {
      const games = data.games.filter(
        (g) => batch.arenas.includes(g.arena) && plays(g, tie.teams[0]),
      )
      if (!games.length) continue
      const stage =
        stageName(batch.stage) +
        (batch.reserve ? " · reserve " + batch.reserve : "")
      const pair = tie.teams.map((t) => {
        const code = games[0].programs.find((p) => p.team === t)
        const prior = data.sessions.find(
          (s) => s.team === t && s.day === batch.day - 1,
        )
        const changed = !batch.reserve && prior.revision !== code.id
        return (
          '<a href="' +
          code.file +
          '">' +
          seeded(t) +
          "</a>" +
          (changed ? " · changed" : "")
        )
      })
      rows.push([
        watch(games[0], stage),
        pair[0],
        pair[1],
        tie.teams.map((t) => score(games, t)).join("–"),
        tie.score.join("–"),
        tie.winner
          ? title(tie.winner) + (tie.bySeed ? " by seed" : "")
          : "Pending",
      ])
    }
  }
  return `<h2 id="bracket">Coward’s Cup · ${title(champion)}</h2>
 <p>Scores follow the teams in the order shown, even when they swap colors. Open a stage to watch its first Match or a team to inspect its locked program. Each board has four starts. A win earns three points and a draw earns one. The final carries the first three boards’ points through one revision window. A level tie gets up to two fresh boards, then the higher league seed advances. Cup points never change the Model League title.</p>
 <div class="ties">${table(["Watch", "Team A", "Team B", "Segment", "Running total", "Advances"], rows)}</div>`
}
export function report(data) {
  const { games, sessions, teams, picks, ordinary, ranking, decision, cutoff } =
    data
  const byKey = new Map(games.map((g) => [g.key, g]))
  const selected = (keys) => keys.map((k) => byKey.get(k))
  const total = games.filter(regular)
  const splits = teams.map(({ id }) => {
    const rows = total.filter((g) => plays(g, id))
    return [
      title(id),
      ...[
        games.filter((g) => g.stage === "exhibition" && plays(g, id)),
        rows.filter((g) => g.day === 1),
        rows.filter((g) => g.day > 1),
        rows.filter((g) => g.bottom === id),
        rows.filter((g) => g.top === id),
        rows.filter((g) => g.first === id),
        rows.filter((g) => g.first !== id),
      ].map((group) => share(group, id)),
    ]
  })
  const revisions = sessions.filter(
    (s) =>
      !s.stage &&
      s.day > 1 &&
      sessions.some(
        (p) =>
          p.team === s.team && p.day === s.day - 1 && p.revision !== s.revision,
      ),
  )
  const observations = revisions.map(({ team, day }) => {
    const summary = (d) => {
      const rows = total.filter((g) => g.day === d && plays(g, team))
      return (
        score(rows, team) +
        " points and " +
        sum(rows, (g) => g.highlights.falls[g.bottom === team ? 0 : 1].length) +
        " falls in " +
        rows.length +
        " Matches"
      )
    }
    return `<p><strong>${title(team)} changed its entry on matchday ${day}.</strong> It recorded ${summary(day - 1)} before the change and ${summary(day)} afterward. The arena also changed.</p>`
  })
  const usage = [
    "elapsedMs",
    "practices",
    "inputTokens",
    "outputTokens",
    "costUsd",
  ]
  const comparison = (label, keys) => {
    const rows = selected(keys)
    const average = (f) =>
      rows.length
        ? (sum(rows, (g) => f(g.highlights)) / rows.length).toFixed(2)
        : "—"
    return [
      label,
      rows.length,
      average((h) => h.reversals.length),
      average((h) => h.pushes),
      average((h) => Number(h.close)),
      rows.map((g, i) => watch(g, "M" + (i + 1))).join(" "),
    ]
  }
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Championship · Research report</title><link rel="stylesheet" href="site.css">
 <main class="document"><a href="index.html">← Spoiler-free fixtures</a>
 <p class="eyebrow">Coward’s Game Championship ${data.championship ? data.championship.year + " · Edition " + data.championship.number : ""} ${data.rehearsal ? "· Disposable rehearsal" : ""}</p>
 <h1>${data.championship ? "Championship" : "Model League"} report</h1>
 <p>${teams.length} ${data.rehearsal ? "scripted" : "autonomous"} teams · ${total.length} league Matches. Local and unranked. ${data.championship ? "Two separate titles." : "No Coward’s Cup played."}</p>
 <button id="reveal" onclick="document.getElementById('results').hidden=false;this.hidden=true;document.getElementById('standings').focus()">Reveal standings, replays and dataset</button>
 <section hidden id="results">
 <p><a href="dataset.json" download>Public dataset (JSON)</a> · <a href="scores.csv" download>Score sheet (CSV)</a></p>
 <h2 id="standings" tabindex="-1">League standings</h2>
 <p>${decision.groups[0].teams.map(title).join(", ")} finished first. Each pair played four starts per board, swapping physical sides and initial initiative. Sum league rows only. Wins earn 3, draws 1, losses 0. Break points ties by points inside the original tied group, then total wins. Share remaining places. A separate reserve series resolves title or cutoff ties (top ${cutoff}), without changing points.</p>
 ${table(
   ["Place", "Team", "Points", "Head-to-head", "W", "D", "L"],
   data.table.map((r) => [
     decision.groups.find((g) => g.teams.includes(r.team)).place,
     title(r.team),
     r.points,
     r.head,
     r.wins,
     r.draws,
     r.losses,
   ]),
 )}
 ${bracket(data)}
 <h2>What changed</h2>
 ${observations.join("") || "<p>Every team kept its opening entry.</p>"}
 <p>Points earned / available. The same opening lock played familiar Smoke and the first unseen board. Every later matchday uses fresh terrain. Each split overlaps other columns.</p>
 ${table(["Team", "Smoke", "Opening", "Later", "Blue", "Orange", "First", "Second"], splits)}
 <p>Compare each changed entry against rivals that kept the same revision. Points links open the first of four paired starts. Fall counts sum recorded SOLDIER_FELL events for the revised team across those four starts and link to the first example. Conditions include a different board. A gain cannot isolate the effect of editing, experience or generalization.</p>
 ${table(
   [
     "Day",
     "Team",
     "Observed entry and points",
     "Author statement at lock · untested claim",
   ],
   sessions.map((s) => [
     s.stage ? stageName(s.stage) : s.day,
     title(s.team),
     changes(data, s),
     escape(s.statement) || "—",
   ]),
 )}
 <h2>Resource use</h2>
 <p>Elapsed author time includes local validation. Unknown measurements are marked —. ${data.rehearsal ? "Scripted rehearsal used no model inference. Token counts from doubles are character estimates. Local compute costs were not metered." : "API fees exclude local compute."} Token subsets in the dataset overlap totals.</p>
 ${table(
   ["Day", "Team", "Elapsed ms", "Practices", "Tokens in", "Tokens out", "USD"],
   sessions.map((s) => [
     s.stage ? stageName(s.stage) : s.day,
     title(s.team),
     ...usage.map((k) => s.resources[k] ?? "—"),
   ]),
 )}
 <h2>Finding a Match</h2>
 <p>We counted changes in the ACTIVE lead, skipping ties and repeated confirmations. A reversal earns 3 (up to three). Each Soldier of the winner’s largest deficit adds 2 (up to three), plus 1 for a lost lead of three or more. Finishing with at most one ACTIVE Soldier adds 3. Each opposing Push adds ⅓ (up to 3 points). A Soldier with at least three opposing Pushes adds 2.</p>
 <p>A win from at least 0.75 points per Match behind at the end of the previous league day adds 3. A result adds 2 if changing it alone to a different winner alters the league leaders or cutoff group before reserves. These retrospective flags depend on the field. They can miss positional battles or overrate repeated Pushes. ACTIVE counts say little about board control.</p>
 <p>Round picks use the highest priority league start per matchday. Season picks vary pairing and board unless pinned. Rivalries favor the closest aggregate points across repeated pairings. Compare averages with evenly spaced chronological fixtures outside the picks. The selection uses these same measures, so this comparison cannot establish enjoyment.</p>
 ${table(["Sample", "N", "Lead changes", "Opposing Pushes", "Close share", "Watch"], [comparison("Selected", picks), comparison("Ordinary", ordinary)])}
 <h3>Selected evidence</h3>
 ${selected(picks)
   .map(
     (g) =>
       `<p><strong>${watch(g, fixture(g))} · ${result(g)}</strong><br>${why(g)}</p>`,
   )
   .join("")}
 <h2>All ${games.length} verified Matches</h2>
 <p>Ranked by the published heuristic. Open a Match for both exact programs. The JSON and CSV follow schedule order. This single edition establishes no model-family ranking. Independent replication and spectator testing remain open.</p>
 ${table(
   [...headers, "Rating", "Evidence"],
   selected(ranking).map((g) => [
     ...outcome(g),
     g.rating.toFixed(1),
     `<details><summary>Why</summary>${why(g)}</details>`,
   ]),
 )}
 </section></main></html>`
}
