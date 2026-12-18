import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { spriteSetSchema } from "@cowards/spec/local-sprites"
import { modelSprite } from "../../league/sprites.mjs"
import { poses, studySprites } from "../../balance/arenas/sprites.mjs"
import { openFixture } from "./highlights.mjs"

export const asset = (name) =>
  readFileSync(new URL(name, import.meta.url), "utf8")
export const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\r", "&#13;")
export const json = (data) => JSON.stringify(data).replaceAll("<", "\\u003c")
const template = asset("../../balance/arenas/viewer.html")
const player = asset("player.js")
const title = (t) => t.charAt(0).toUpperCase() + t.slice(1)
export function artwork(teams, art = {}) {
  const sprites = studySprites()
  const seen = new Set()
  teams.forEach((team, i) => {
    const family = ["Astra", "Sol", "Terra", "Luna"][i % 4]
    const set = art[team]
      ? spriteSetSchema.parse(art[team])
      : modelSprite({ family, model: family, name: family })
    const signature = JSON.stringify([
      set.front,
      set.back,
      set.right,
      set.palette,
    ])
    assert(!seen.has(signature), "Supply distinct reviewed art for " + team)
    seen.add(signature)
    for (const side of ["Blue", "Orange"])
      sprites[side + team] = poses({ side, custom: { set } })
  })
  return sprites
}

export function codePage(c) {
  return `<!doctype html><html lang="en"><meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'">
 <title>Fielded Strategy · Coward’s Game</title><link rel="stylesheet" href="site.css">
 <main class="document"><a href="index.html">← Championship</a>
 <p class="eyebrow">Closed rehearsal · TypeScript</p>
 <h1>${escape(title(c.team))} / Strategy</h1>
 <p>Immutable revision<br><code>${escape(c.id)}</code></p>
 <p>SHA-256<br><code>${c.sourceHash}</code></p>
 <pre><code id="source">${escape(c.source)}</code></pre></main></html>`
}
export const file = (g) => "match-" + g.key + ".html"
export const link = (g, n = 0, view = "spectator") =>
  file(g) + "#match-no-1-board@" + n + "@" + view

export function matchPage(g, replay, next, edition, rehearsal = true) {
  const { opening, packed, events } = replay
  const data = {
    study: "league",
    openings: [opening],
    games: [
      {
        ...packed,
        bottom: title(g.bottom),
        top: title(g.top),
        art: [g.bottom, g.top],
      },
    ],
  }
  const locked = !openFixture(g)
  const label =
    (g.stage === "league" ? "Matchday " + g.day : title(g.stage)) +
    " · " +
    g.arenaName +
    " · Start " +
    (g.ordinal + 1)
  const start = `${locked ? '<div id="gate"><p>Later round · Participants may reveal previous results.</p><button id="enter">Show contestants and watch</button> <a href="index.html">Back to fixtures</a></div>' : ""}
 <div id="fixture" ${locked ? "hidden" : ""}>
 <div class="row strip"><a href="index.html">← Championship</a>
 <button id="resume" hidden>Resume here</button>
 <a href="${next ? file(next) : "report.html"}">Continue →</a></div>`
  const cue = g.highlights?.hook
  const tools = `<section class="tools">
 ${cue ? `<p>${escape(cue.text)} · <a href="#match-no-1-board@${cue.sequence}@spectator">Jump to #${cue.sequence}</a></p>` : ""}
 <div class="row"><button id="reveal" aria-expanded="false">Reveal result and exchanges</button><b id="spoilers" hidden></b></div>
 <div class="row">${g.programs.map((c, i) => `<a class="program" href="${c.file}">${i ? "Orange" : "Blue"} · ${escape(title(c.team))} Strategy ↗</a>`).join("")}</div>
 <details><summary>Inspect current event · canonical coordinates</summary><pre id="inspection"></pre></details>
 </section></div>`
  const inserts = {
    "<!-- championship-head -->":
      '<link rel="stylesheet" href="match.css"><script src="art.js"></script>',
    "<!-- championship-start -->": start,
    "<!-- championship-tools -->": tools,
    "// championship-player": `const edition=${json(edition)}, gameKey=${json(g.key)},publicEvents=${json(events)};\n${player}`,
    "// championship-event": "inspectEvent(n)",
    "// championship-moments": "stashMoments()",
  }
  let html = template
    .replace("Arena study", "Championship replay")
    .replace(
      '<select id="match"',
      () =>
        `<strong id="fixture-name">${escape(label)}</strong><select id="match" tabindex="-1"`,
    )
    .replace(
      "ARENA STUDY · V2.2",
      rehearsal ? "LOCAL REHEARSAL" : "LOCAL CHAMPIONSHIP",
    )
    .replace(/\/\*DATA\*\/\s*null/, () => `{...${json(data)},sprites:costumes}`)
  for (const [marker, value] of Object.entries(inserts)) {
    assert(html.includes(marker), "Missing player integration point")
    html = html.replace(marker, () => value)
  }
  return html
}
