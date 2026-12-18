import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { resolve } from "node:path"
import process from "node:process"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"
import { arenaStarts } from "@cowards/spec"
import { Season } from "../season.mjs"
import { hash, slug } from "../format.mjs"
import { read, write } from "../runner.mjs"
import { codePage, link } from "./pages.mjs"

const [id, exportName, server] = process.argv.slice(2)
assert(slug(id) && slug(exportName))
const season = new Season(resolve(".strategy-lab/championship", id))
assert(season.config.rehearsal)
const root = resolve(".strategy-lab/spectator")
const source = root + "/" + exportName
const output = source + "-checks"
mkdirSync(output, { recursive: true })
const dir = mkdtempSync(resolve(tmpdir(), "spectator-"))
const local = pathToFileURL(dir + "/").href
const browser = await chromium.launch()
const errors = []
function track(page) {
  page.setDefaultTimeout(5000)
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("request", (r) => {
    if (!r.url().startsWith(local) && !(server && r.url().startsWith(server)))
      errors.push(r.url())
  })
}
async function fits(page, width) {
  assert(
    (await page.evaluate(() => document.documentElement.scrollWidth)) <= width,
    "Horizontal overflow at " + page.url(),
  )
}
async function boardCheck(page, setup, width, height, view) {
  const canvas = page.locator("canvas")
  const box = await canvas.boundingBox()
  assert(
    box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= width &&
      box.y + box.height <= height + 1,
    JSON.stringify(box),
  )
  const cells = await canvas.evaluate((el) => {
    const ctx = el.getContext("2d")
    const found = []
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        const pixels = ctx.getImageData(x * 72, y * 72, 72, 72).data
        const colors = new Set()
        for (let i = 0; i < pixels.length; i += 4)
          colors.add(pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2])
        if (colors.has(0x249cff)) found.push(["bottom", x, y])
        if (colors.has(0xff8538)) found.push(["top", x, y])
        if (colors.has(0xb9b8b6)) found.push(["terrain", x, y])
      }
    return found
  })
  const expected = [
    ...arenaStarts(setup).bottom.map((p) => ["bottom", p.x, p.y]),
    ...arenaStarts(setup).top.map((p) => ["top", p.x, p.y]),
    ...setup.terrainStones.map((p) => ["terrain", p.x, p.y]),
  ]
  assert.deepEqual(
    cells.sort(),
    expected
      .map(([k, x, y]) => (view === "top" ? [k, 11 - x, 11 - y] : [k, x, y]))
      .sort(),
  )
}

try {
  execFileSync("unzip", ["-q", source + "/championship.zip", "-d", dir])
  const files = readdirSync(dir)
  assert.deepEqual(
    files,
    readdirSync(source).filter((f) => f !== "championship.zip"),
  )
  for (const f of files) {
    const content = readFileSync(dir + "/" + f)
    assert.equal(hash(content), hash(readFileSync(source + "/" + f)))
    assert.doesNotMatch(
      content.toString(),
      /PRIVATE-DEMO-NOTE|"(?:notebook|workspace|strategyMemory|soldierMemory|objectivePayload|awarenessGrid|privateRef|credential|source)"\s*:/,
    )
  }
  const data = read(dir + "/dataset.json")
  const rows = season.s.releases.flatMap((r) => r.jobs)
  assert.deepEqual(
    data.games.map((g) => g.key),
    rows.map((r) => r.key),
  )
  const games = data.games
  assert.deepEqual(
    data.arenas.map((a) => a.id),
    [...new Set(games.map((g) => g.arena))],
  )
  for (const a of data.arenas) {
    const setup = season.boards.find((b) => b.id === a.id)
    assert.deepEqual(a.starts, arenaStarts(setup))
    assert.deepEqual(a.terrain, setup.terrainStones)
    assert.deepEqual(a.bounds, setup.initialBounds)
  }
  for (const o of season.config.atlas?.openings ?? []) {
    if (!games.some((g) => g.arena === o.board.id)) {
      assert(!JSON.stringify(data).includes(o.board.id))
      assert(!JSON.stringify(data).includes(o.salt))
    }
  }
  if (data.cup) {
    const finals = games.filter(
      (g) => g.stage === "final-a" || g.stage === "final-b",
    )
    assert.equal(finals.length, 28)
    const revisions = (t) =>
      new Set(
        finals.flatMap((g) =>
          g.programs.filter((p) => p.team === t).map((p) => p.id),
        ),
      ).size
    assert.deepEqual(
      finals[0].programs.map((p) => revisions(p.team)).sort(),
      [1, 2],
    )
    for (const batch of data.cup) {
      for (const tie of batch.ties) {
        const stages = batch.stage.startsWith("final")
          ? ["final-a", "final-b"]
          : [batch.stage]
        const arenas = data.cup
          .slice(0, data.cup.indexOf(batch) + 1)
          .filter((b) => stages.includes(b.stage))
          .flatMap((b) => b.arenas)
        const played = games.filter(
          (g) => arenas.includes(g.arena) && tie.teams.includes(g.bottom),
        )
        assert.deepEqual(
          tie.score,
          tie.teams.map(
            (t) =>
              3 * played.filter((g) => g.winner === t).length +
              played.filter((g) => g.winner === null).length,
          ),
        )
      }
    }
  }
  const pick = games.find((g) => g.key === data.picks[0])
  const csv = readFileSync(dir + "/scores.csv", "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.split(","))
  assert.equal(csv.length, games.length)
  for (const { team, points } of data.table) {
    const rows = csv.filter(
      (r) => r[1] === "league" && [r[5], r[6]].includes(team),
    )
    assert.equal(
      points,
      rows.reduce(
        (sum, r) => sum + (r[8] === "DRAW" ? 1 : r[8] === team ? 3 : 0),
        0,
      ),
    )
  }
  const snippets = new Map()
  let count = 0
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ]) {
    const context = await browser.newContext({
      offline: true,
      reducedMotion: "reduce",
      viewport: { width, height },
    })
    const page = await context.newPage()
    track(page)
    await page.goto(local + "index.html")
    await fits(page, width)
    assert.equal(await page.locator("#watch").getAttribute("href"), pick.file)
    assert.doesNotMatch(
      await page.locator("body").innerText(),
      /winner|\bwon\b|comeback|upset|collapse|standings|finalist/i,
    )
    await page.screenshot({
      path: output + "/home-" + width + ".png",
      fullPage: true,
    })
    if (data.cup) {
      assert(await page.isVisible("#cup"))
      await page.click("#knockout")
      await page.waitForSelector("#gate", { state: "visible" })
      assert(!(await page.isVisible("#fixture")))
      await page.goto(local + "index.html")
    }
    await page.click("#full")
    await page.waitForSelector('#full[aria-pressed="true"]')
    assert.match(await page.locator("#list").innerText(), /won|Draw/)
    assert.equal(
      await page.locator("#count").innerText(),
      games.length + " fixtures",
    )
    await page.click("#full")
    assert.doesNotMatch(await page.locator("#list").innerText(), /won|Draw/)
    await page.selectOption("#team", pick.bottom)
    await page.selectOption("#opponent", pick.top)
    await page.selectOption("#stage", pick.stage)
    await page.selectOption("#arena", pick.arenaName)
    await page.selectOption("#day", String(pick.day))
    assert.equal(await page.locator(".fixture").count(), 4)
    await page.locator("#watch").focus()
    await page.keyboard.press("Enter")
    await page.waitForURL(local + pick.file)
    const boards = new Set()
    for (const [i, g] of games.entries()) {
      const row = rows[i]
      const events = read(dir + "/" + g.events)
      assert.equal(hash(readFileSync(dir + "/" + g.events)), g.eventsHash)
      assert.equal(events.at(-1).type, "MATCH_ENDED")
      const end = events.at(-1).payload
      if (end.type === "DRAW") assert.equal(g.winner, null)
      else
        assert.equal(
          end.winnerPlayerId,
          g.bottom === g.winner ? g.bottomPlayerId : g.topPlayerId,
        )
      assert.equal(events.length, g.highlights.events)
      assert.equal(g.matchId, row.matchId)
      if (width === 390 && boards.has(g.arena)) continue
      await page.goto(local + g.file)
      if (await page.locator("#gate").count()) {
        assert(!(await page.locator(".program").first().isVisible()))
        await page.click("#enter")
      }
      await fits(page, width)
      assert.equal(
        await page.locator("#event").textContent(),
        "Opening position",
      )
      assert.equal(await page.locator("#moments option").count(), 0)
      assert.equal(await page.locator("#mode").inputValue(), "cinema")
      assert.equal(await page.locator(".program").count(), 2)
      for (const [i, side] of ["bottom", "top"].entries()) {
        const c = g.programs[i]
        assert.equal(c.team, row[side])
        assert.equal(c.id, row[side + "Revision"].id)
        assert.equal(
          await page.locator(".program").nth(i).getAttribute("href"),
          c.file,
        )
        snippets.set(c.file, c)
      }
      const setup = season.boards.find((b) => b.id === g.arena)
      for (const view of boards.has(g.arena)
        ? ["spectator"]
        : ["spectator", "bottom", "top"]) {
        await page.selectOption("#perspective", view)
        await boardCheck(page, setup, width, height, view)
        if (!boards.has(g.arena))
          await page.screenshot({
            path:
              output +
              "/" +
              g.stage +
              g.day +
              "-" +
              g.arenaName +
              "-" +
              width +
              "-" +
              view +
              ".png",
            fullPage: true,
          })
      }
      boards.add(g.arena)
      const n = g.highlights.hook.sequence
      await page.goto(local + link(g, n, "top"))
      await page.waitForFunction(
        (n) => +document.querySelector("#jump").value === n,
        n,
      )
      assert.deepEqual(
        JSON.parse(await page.locator("#inspection").textContent()),
        events[n],
      )
      assert.equal(await page.locator("#perspective").inputValue(), "top")
      assert.equal(
        await page.locator("#link").getAttribute("href"),
        link(g, n, "top").slice(g.file.length),
      )
      if (width === 1280) count++
    }
    await page.goto(local + pick.file)
    assert.equal(
      await page.evaluate(
        () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      ),
      true,
    )
    await page.locator("#start").focus()
    await page.keyboard.press("Tab")
    await page.locator("#cinema").press("Enter")
    await page.waitForFunction(() => +document.querySelector("#jump").value > 0)
    await page.locator("#cinema").press("Enter")
    const at = +(await page.locator("#jump").inputValue())
    await page.locator("#next").press("Enter")
    assert.equal(+(await page.locator("#jump").inputValue()), at + 1)
    await page.reload()
    await page.click("#resume")
    assert.equal(+(await page.locator("#jump").inputValue()), at + 1)
    await page.click("#reveal")
    assert(await page.isVisible("#moments"))
    assert.match(await page.locator("#spoilers").innerText(), /wins|Draw/)
    const events = read(dir + "/" + pick.events)
    for (const e of [
      events.find((e) => e.type === "CONTRACTION_RESOLVED"),
      events.at(-1),
    ].filter(Boolean)) {
      await page.fill("#jump", String(e.sequence))
      await page.locator("#jump").press("Enter")
      assert.deepEqual(
        JSON.parse(await page.locator("#inspection").textContent()),
        e,
      )
      if (e.type === "CONTRACTION_RESOLVED") {
        const corner = await page
          .locator("canvas")
          .evaluate((c) => [
            ...c.getContext("2d").getImageData(30, 30, 1, 1).data,
          ])
        assert.deepEqual(corner, [25, 22, 47, 255])
      }
    }
    await page.goto(local + "report.html")
    assert(!(await page.isVisible("#results")))
    await page.locator("#reveal").press("Enter")
    await fits(page, width)
    if (data.cup) {
      const scored = page.locator(".ties tbody tr")
      assert.equal(
        await scored.count(),
        data.cup.reduce(
          (n, batch) =>
            n +
            batch.ties.filter((t) =>
              games.some(
                (g) =>
                  batch.arenas.includes(g.arena) && t.teams.includes(g.bottom),
              ),
            ).length,
          0,
        ),
      )
      if (width === 390)
        assert.equal(
          await scored.first().evaluate((row) => getComputedStyle(row).display),
          "grid",
        )
      await page.locator("#bracket").evaluate((node) => node.scrollIntoView())
      await page.screenshot({ path: output + "/cup-" + width + ".png" })
      assert(
        (await page.innerText("#bracket"))
          .toLowerCase()
          .includes(data.cup.at(-1).champion),
      )
    }
    const links = await page
      .locator("#results a")
      .evaluateAll((as) => as.map((a) => a.getAttribute("href")))
    for (const g of games) assert(links.includes(link(g)))
    await page.screenshot({ path: output + "/report-" + width + ".png" })
    for (const [file, c] of snippets) {
      await page.goto(local + file)
      await fits(page, width)
      assert.equal(
        hash(await page.locator("#source").textContent()),
        c.sourceHash,
      )
      assert((await page.locator("body").innerText()).includes(c.id))
    }
    const hostile =
      "\n// </code><script>document.body.remove()</script> & <img onerror=alert(1)>\r\n"
    write(
      dir + "/hostile.html",
      codePage({
        team: "example",
        source: hostile,
        id: "test",
        sourceHash: hash(hostile),
      }),
    )
    await page.goto(local + "hostile.html")
    assert.equal(await page.locator("script,img").count(), 0)
    assert.equal(await page.locator("#source").textContent(), hostile)
    await context.close()
  }
  if (server) {
    assert(/^http:\/\/127\.0\.0\.1:\d+\/$/.test(server))
    const page = await browser.newPage()
    track(page)
    await page.goto(server)
    await page.click("#watch")
    await page.click("#next")
    await page.goto(server)
    await page.click("#resume")
    await page.waitForURL(server + link(pick, 1))
    await page.locator(".program").first().click()
    assert.equal(
      hash(await page.locator("#source").textContent()),
      pick.programs[0].sourceHash,
    )
  }
  assert.deepEqual(errors, [])
  console.log({
    matches: count,
    links: 2 * count,
    sources: snippets.size,
    offline: true,
    server,
    output,
  })
} finally {
  await browser.close()
  rmSync(dir, { recursive: true, force: true })
}
