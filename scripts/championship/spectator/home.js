// The front page receives open fixtures only, with no winners, standings,
// later-round identities, ratings or result-dependent labels.
const el = (id) => document.getElementById(id)
const { games, teams, edition, picks, rounds, rivals } = fixtures
const byKey = new Map(games.map((g) => [g.key, g]))
const name = (t) => t[0].toUpperCase() + t.slice(1)
const pair = (g) => name(g.bottom) + " v " + name(g.top)
const url = (g) => "match-" + g.key + ".html"
const label = (g) =>
  g.stage === "league" ? "Matchday " + g.day : name(g.stage)
const round = (g) =>
  rounds.includes(g.key) ? "Match of the Round · " + g.day : label(g)
const hook = (g) =>
  g.hook.text +
  " at #" +
  g.hook.sequence +
  (g.hook.reply ? " and #" + g.hook.reply : "") +
  "."
const pace = (g) =>
  g.contractions > 1
    ? g.contractions + " contractions"
    : g.pushes === 1
      ? "1 opposing Push"
      : g.pushes + " opposing Pushes"
const make = (type, text, cls) => {
  const node = document.createElement(type)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}
function anchor(g, text, cls) {
  const a = make("a", text, cls)
  a.href = url(g)
  return a
}
function paint(ctx, t, side, x, y, k, pose) {
  for (const p of costumes[side + t][pose]) {
    ctx.fillStyle = p.fill
    ctx.fillRect(x + k * p.x, y + k * p.y, k, k)
  }
}
function portrait(t, side) {
  const canvas = make("canvas")
  canvas.width = canvas.height = 16
  canvas.setAttribute("aria-hidden", "true")
  paint(canvas.getContext("2d"), t, side, 0, 0, 1, 2)
  return canvas
}

// A pixel grandstand and floodlights frame the entrants in their side poses.
// This is a title card. The Match itself always opens on the full board.
function stadium(g) {
  const ctx = document.querySelector(".hero canvas").getContext("2d")
  const rect = (c, ...args) => {
    ctx.fillStyle = c
    ctx.fillRect(...args)
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 143)
  ;["#182354", "#543798", "#dc578a", "#ffab70"].forEach((c, i) =>
    sky.addColorStop(i / 3, c),
  )
  rect(sky, 0, 0, 360, 152)
  for (let i = 0; i < 97; i++)
    rect(
      i % 5 ? "#9895df" : "#ffe8bc",
      (i * 37) % 360,
      (11 + i * i * 17) % 69,
      1,
      1,
    )
  for (let i = -11; i < 12; i++)
    rect(
      "#ffd783",
      244 - Math.round(Math.sqrt(144 - i * i)),
      64 + i,
      2 * Math.round(Math.sqrt(144 - i * i)),
      1,
    )
  for (let x = 0; x < 360; x += 4) {
    let y = 90 - Math.round(23 * Math.pow((x - 244) / 124, 2))
    rect("#271f50", x, y, 4, 80)
    rect("#fe9785", x, y, 4, 1)
    for (let i = 0; i < 8; i++) {
      const c = ["#55417c", "#725592", "#ffd475", "#b96494", "#312563"][
        (x * i + x + i * i) % 5
      ]
      rect(c, x + (i % 2), y + 4 + i * 3, 2, 2)
    }
  }
  for (const x of [142, 333]) {
    rect("#1c1741", x - 2, 33, 4, 51)
    rect("#131832", x - 14, 22, 28, 16)
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++)
        rect("#fff1c1", x - 12 + i * 4, 24 + j * 4, 3, 3)
  }
  rect("#100f2d", 0, 111, 360, 41)
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 17; x++)
      rect(
        (x + y) % 2 ? "#383363" : "#494072",
        x * 24 - y * 3,
        112 + y * 9,
        23,
        8,
      )
  rect("#ffbb72", 0, 111, 360, 2)
  for (const [team, side, x, d] of [
    [g.bottom, "Blue", 151, 1],
    [g.top, "Orange", 258, 3],
  ]) {
    rect("#151433", x - 5, 119, 90, 6)
    paint(ctx, team, side, x, 43, 5, d)
  }
}
if (fixtures.championship) {
  const { year, number } = fixtures.championship
  el("edition").textContent =
    "Coward’s Game Championship " + year + " · Edition " + number
  el("cup").hidden = false
  el("knockout").href = fixtures.knockout
  if (!fixtures.rehearsal) {
    el("kind").textContent = "Model League & Coward’s Cup · Unranked"
    el("scripted").hidden = true
  }
}
const feature = byKey.get(picks[0])
stadium(feature)
el("tag").textContent =
  "★  " + (rounds.includes(feature.key) ? round(feature) : "Featured Match")
el("bill").append(name(feature.bottom), make("em", "vs"), name(feature.top))
el("setting").textContent =
  feature.arenaName +
  "   /   " +
  label(feature) +
  "   /   " +
  name(feature.first) +
  " first"
el("hook").textContent = hook(feature)
el("watch").href = url(feature)
el("first").href = url(games[0])
if (location.protocol === "file:") el("download").hidden = true
try {
  const saved = JSON.parse(localStorage.getItem("cowards-watch-" + edition))
  const g = byKey.get(saved?.key)
  if (
    g &&
    Number.isSafeInteger(saved.n) &&
    saved.n > 0 &&
    ["spectator", "bottom", "top"].includes(saved.view)
  ) {
    el("resume").textContent =
      "↻  Resume " + pair(g) + " · " + g.arenaName + " at #" + saved.n
    el("resume").href =
      url(g) + "#match-no-1-board@" + saved.n + "@" + saved.view
    el("resume").hidden = false
  }
} catch {
  /* Local storage can be disabled. */
}
for (const key of new Set([...rounds, ...picks])) {
  if (key === feature.key) continue
  const g = byKey.get(key)
  const a = anchor(g, "", "card")
  const heads = make("div", null, "heads")
  heads.append(portrait(g.bottom, "Blue"), portrait(g.top, "Orange"))
  a.append(
    heads,
    make("small", round(g)),
    make("h3", pair(g) + " ↗"),
    make("p", g.arenaName + " · " + pace(g)),
    make("p", hook(g)),
  )
  el("picks").append(a)
}
for (const team of teams) {
  const a = anchor(byKey.get(team.example), "", "card")
  a.append(
    portrait(team.id, "Blue"),
    make("h3", name(team.id)),
    make("p", team.description),
    make("b", "Watch an example →"),
  )
  el("teams").append(a)
}
for (const series of rivals) {
  const card = make("article", null, "card")
  const examples = series.map((k) => byKey.get(k))
  card.append(make("h3", pair(examples[0])))
  for (const g of examples)
    card.append(
      anchor(g, label(g) + " · " + g.arenaName + " ↗"),
      make("p", hook(g)),
    )
  el("rivals").append(card)
}
let schedule = games
let full
const filterKeys = ["team", "opponent", "arena", "day", "stage"]
function buildFilters() {
  const filters = {
    team: teams.map((t) => t.id),
    opponent: teams.map((t) => t.id),
    arena: schedule.map((g) => g.arenaName),
    day: schedule.map((g) => g.day),
    stage: schedule.map((g) => g.stage),
  }
  for (const [key, values] of Object.entries(filters)) {
    el(key).replaceChildren(new Option("Any", ""))
    for (const v of new Set(values)) el(key).add(new Option(name(String(v)), v))
  }
}
buildFilters()
let limit = 40
function showResults(rows) {
  full = rows
  const reveal = schedule === games
  schedule = reveal ? rows : games
  el("full").textContent = reveal
    ? "Hide results"
    : "Show all stages and results"
  el("full").setAttribute("aria-pressed", String(reveal))
  el("full").disabled = false
  limit = 40
  buildFilters()
  render()
}
el("full").onclick = () => {
  if (full) return showResults(full)
  const script = make("script")
  script.src = "results.js"
  script.onerror = () => {
    el("full").textContent = "Missing results file"
  }
  el("full").disabled = true
  document.body.append(script)
}
function render() {
  const { team, opponent, arena, day, stage } = Object.fromEntries(
    filterKeys.map((k) => [k, el(k).value]),
  )
  const selected = schedule.filter((g) => {
    const has = (t) => !t || g.bottom === t || g.top === t
    return (
      has(team) &&
      has(opponent) &&
      (!team || team !== opponent) &&
      (!arena || g.arenaName === arena) &&
      (!day || g.day === +day) &&
      (!stage || g.stage === stage)
    )
  })
  el("list").replaceChildren()
  el("count").textContent = selected.length + " fixtures"
  for (const g of selected.slice(0, limit)) {
    const a = anchor(g, "", "fixture")
    a.append(
      make("small", label(g)),
      make("strong", pair(g)),
      make("span", g.arenaName),
      make(
        "span",
        schedule === games
          ? name(g.first) + " first →"
          : g.winner
            ? name(g.winner) + " won →"
            : "Draw →",
      ),
    )
    el("list").append(a)
  }
  if (!selected.length)
    el("list").append(make("p", "No fixtures match. Try another pairing."))
  el("more").hidden = selected.length <= limit
}
el("filters").onchange = () => {
  limit = 40
  render()
}
el("filters").onreset = () => {
  limit = 40
  queueMicrotask(render)
}
el("more").onclick = () => {
  limit += 40
  render()
}
render()
