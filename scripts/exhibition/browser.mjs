// Inspect a completed exhibition offline. No compiler or runtime needed.
import assert from "node:assert/strict"
import { pathToFileURL } from "node:url"
import { readFileSync, mkdirSync, existsSync } from "node:fs"
import { chromium } from "@playwright/test"
import {
  soldiers,
  matrix,
  pairMatrix,
  authors,
  opponentNames,
  rivalIds,
} from "./design.mjs"

const [name = "rehearsal", target = "report"] = process.argv.slice(2)
assert(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,48}$/.test(name))
assert(["report", "feedback/alpha", "feedback/beta"].includes(target))
const dir = ".strategy-lab/exhibition/" + name + "/" + target + "/"
const feedback = target.startsWith("feedback")
const base = ".strategy-lab/exhibition/" + name
const state = JSON.parse(readFileSync(base + "/state.json"))
const notes = []
for (const stage of ["initial", "revision"])
  for (const seat of authors(state)) {
    const file = base + "/private/" + seat + "/" + stage + ".txt"
    if (existsSync(file)) notes.push(readFileSync(file, "utf8").trim())
  }
const captures = ".strategy-lab/exhibition/" + name + "/checks/" + target + "/"
mkdirSync(captures, { recursive: true, mode: 0o700 })
const url = pathToFileURL(dir + "index.html").href
for (const file of [
  "index.html",
  "watch.html",
  ...(state.roster ? ["contraction.html"] : []),
  ...(feedback ? ["results.json"] : []),
]) {
  const content = readFileSync(dir + file, "utf8")
  assert.doesNotMatch(
    content,
    /objectivePayload|strategyMemory|soldierMemory|awarenessGrid|privateRef|ownerPrivate|bytesBase64|export default|selectActivations|sourceArtifact|(?:https?:)?\/\//i,
  )
  for (const stage of [...Object.values(state.entries), state.roster ?? {}]) {
    for (const entry of Object.values(stage)) {
      for (const hash of [entry.sha, entry.artifact, entry.noteHash].filter(
        Boolean,
      ))
        assert(!content.includes(hash))
    }
  }
  for (const note of notes)
    if (note.length >= 32) assert(!content.includes(note))
  if (feedback)
    assert.doesNotMatch(
      content,
      target.endsWith("alpha")
        ? /Reckless|initial-beta-|final-alpha-/i
        : /Scout|initial-alpha-|final-alpha-/i,
    )
}
const browser = await chromium.launch()
try {
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      offline: true,
    })
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    const fits = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
    await page.goto(url)
    await fits()
    assert.equal(await page.locator(".warning").count(), 0)
    const links = await page
      .locator(feedback ? "td a" : ".game a")
      .evaluateAll((links) => links.map((el) => el.href))
    assert.equal(
      new Set(links).size,
      state.defense ? 24 : state.counter ? 32 : state.calibration ? 48 : 8,
    )
    if (state.paired) {
      const practice = await page
        .locator("details td a")
        .evaluateAll((links) => links.map((el) => el.href))
      assert.equal(new Set([...links, ...practice]).size, 40)
      links.push(...practice)
      const opponents = await page
        .locator("table:has(th:text-is('Opponent')) tbody td:nth-child(2)")
        .allTextContents()
      const expected = rivalIds(state.roster).map((id) => opponentNames[id])
      assert.deepEqual(opponents, [...expected, ...expected])
    }
    const clips = await page
      .locator("article a, .contrasts a, main > p a[href^='watch.html#']")
      .evaluateAll((links) => links.map((el) => el.href))
    if (state.counter) {
      if (state.defense) {
        const zoom = page.locator("#zoom")
        assert(await zoom.isChecked())
        await zoom.uncheck()
        assert.equal(await page.locator("#snapshots canvas").count(), 2)
        await zoom.check()
      }
      await page.locator("#def").selectOption("1")
      await page.locator("#moment").selectOption("ending")
      await page.reload()
      assert.equal(await page.locator("#def").inputValue(), "1")
      assert.equal(await page.locator("#moment").inputValue(), "ending")
      await page.goto(url)
      await page.reload()
      const all = await page.evaluate(() => {
        const links = new Set()
        for (const pair of el("pair").options)
          for (const defender of el("def").options)
            for (const slot of el("slot").options)
              for (const moment of el("moment").options) {
                for (const option of [pair, defender, slot, moment])
                  option.selected = true
                display()
                if (document.documentElement.scrollWidth > innerWidth)
                  throw Error("Comparison overflow")
                for (const a of document.querySelectorAll("article a"))
                  links.add(a.href)
                for (const [i, index] of pair.value.split(",").entries()) {
                  const m = data[index][defender.value][slot.value]
                  const shot =
                    moment.value === "change"
                      ? m["change" + pair.value.split(",")[1]]
                      : m[moment.value]
                  const panel = el("snapshots").children[i]
                  const canvas = panel.querySelector("canvas")
                  if (!shot) {
                    if (canvas || moment.value === "ending")
                      throw Error("Unexpected board")
                    continue
                  }
                  if (
                    panel.querySelector("a").getAttribute("href") !== shot.href
                  )
                    throw Error("Wrong comparison target")
                  const ctx = canvas.getContext("2d")
                  const edge = Math.round(
                    432 -
                      864 /
                        (12 -
                          2 *
                            (el("zoom")?.checked
                              ? 3
                              : Math.min(shot.inset, 3))),
                  )
                  if (ctx.getImageData(432, edge, 1, 1).data[0] !== 255)
                    throw Error("Missing comparison outline")
                  const cells = new Set()
                  for (const piece of shot.pieces) {
                    if (piece < 0) continue
                    const cell = Math.floor(piece / 5)
                    const x = cell % 12,
                      y = Math.floor(cell / 12)
                    if (
                      cells.has(cell) ||
                      Math.min(x, y, 11 - x, 11 - y) < shot.inset
                    )
                      throw Error("Invalid comparison position")
                    cells.add(cell)
                  }
                }
              }
        return [...links]
      })
      await page.reload()
      clips.splice(0, clips.length, ...all)
      assert(clips.length >= links.length)
    }
    if (!feedback) {
      if (!state.calibration || (await page.locator("article").count()))
        assert(clips.length >= 3)
      for (const item of await page.locator("details").all())
        await item.evaluate((d) => (d.open = true))
      await fits()
      for (const item of await page.locator("details").all())
        await item.evaluate((d) => (d.open = false))
    }
    await page.screenshot({
      path: captures + "results-" + width + ".png",
      fullPage: true,
    })
    for (const [i, href] of links.entries()) {
      await page.goto(href)
      const key = href.split("#")[1].split("@")[0]
      await page.waitForFunction((key) => game.key === key, key)
      assert.equal(
        await page.locator("#event").textContent(),
        "Opening position",
      )
      await fits()
      const canvas = page.locator("canvas")
      const box = await canvas.boundingBox()
      assert(
        box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= width &&
          box.y + box.height <= height,
      )
      await page.waitForFunction(
        () =>
          !document.querySelector("canvas").getContext("2d").isContextLost(),
      )
      assert.deepEqual(errors, [])
      const cells = await canvas.evaluate((el) => {
        const ctx = el.getContext("2d"),
          cells = []
        for (let y = 0; y < 12; y++)
          for (let x = 0; x < 12; x++) {
            const pixels = ctx.getImageData(72 * x, 72 * y, 72, 72).data
            const colors = new Set()
            for (let j = 0; j < pixels.length; j += 4)
              colors.add(
                pixels[j] * 65536 + pixels[j + 1] * 256 + pixels[j + 2],
              )
            for (const [role, color] of [
              ["bottom", 0x249cff],
              ["top", 0xff8538],
              ["terrain", 0xb9b8b6],
            ])
              if (colors.has(color)) cells.push([role, x, y])
          }
        return cells
      })
      const row =
        state.paired || state.calibration || state.counter
          ? pairMatrix("final")[0]
          : matrix("final")[i]
      assert.deepEqual(
        cells.sort(),
        [
          ...soldiers.map((s) => [
            s.id.split("-")[0],
            s.position.x,
            s.position.y,
          ]),
          ...row.arenaVariant.terrainStones.map((p) => ["terrain", p.x, p.y]),
        ].sort(),
      )
      if (i === 4) {
        if (state.roster) {
          const names = await page.locator("#match option").allTextContents()
          assert.equal(new Set(names).size, 40)
          for (const [stage, expected] of [
            ["Initial", 16],
            ["Revised", 16],
            ["Final", 8],
          ])
            assert.equal(
              names.filter((n) => n.startsWith(stage)).length,
              expected,
            )
        }
        await page.screenshot({
          path: captures + "opening-" + width + ".png",
          fullPage: true,
        })
        await page.locator("#play").click()
        await page.waitForFunction(
          () => document.querySelector("#range").value !== "0",
        )
        await page.locator("#play").click()
        await page.locator("#moments").selectOption({ index: 1 })
        assert(+(await page.locator("#jump").inputValue()) > 0)
        await page.locator("#start").click()
      }
    }
    for (const href of clips) {
      await page.goto(href)
      const [key, n] = href.split("#")[1].split("@")
      await page.waitForFunction(
        ([key, n]) =>
          game.key === key && +document.querySelector("#jump").value === +n,
        [key, n],
      )
      await fits()
      console.log(width, key, n, await page.locator("#event").textContent())
    }
    if (state.roster) {
      await page.goto(url)
      await page.locator('a[href="contraction.html"]').click()
      await fits()
      assert.equal(await page.locator("#game option").count(), 40)
      const checked = await page.evaluate(() => {
        const canvas = document.querySelector("#board")
        const ctx = canvas.getContext("2d")
        let positions = 0
        for (let i = 0; i < matches.length; i++) {
          select(i)
          for (const [j, f] of game.frames.entries()) {
            seek(j)
            if (!el("full").href.endsWith("#" + game.key + "@" + f.n))
              throw Error("Wrong replay target")
            // The center outline stays gold at every zoom.
            const y = Math.round(432 - 864 / (12 - 2 * Math.min(f.inset, 3)))
            if (ctx.getImageData(432, y, 1, 1).data[0] !== 255)
              throw Error("Missing center outline")
            const cells = new Set()
            for (const piece of f.pieces) {
              if (piece < 0) continue
              const square = Math.floor(piece / 5),
                x = square % 12,
                y = Math.floor(square / 12)
              if (cells.has(square) || Math.min(x, y, 11 - x, 11 - y) < f.inset)
                throw Error("Invalid position")
              cells.add(square)
            }
            positions++
          }
        }
        select(0)
        return positions
      })
      await page.locator("#play").click()
      await page.waitForFunction(() => el("bar").value !== "0")
      await page.locator("#play").click()
      if (await page.locator("#loss button").count()) {
        await page.locator("#loss button").last().click()
        await page.screenshot({
          path: captures + "contraction-" + width + ".png",
        })
        await page.locator("#next").click()
        assert.match(await page.locator("#event").innerText(), /Contraction/)
      }
      for (const button of await page.locator("#exceptions button").all()) {
        await button.click()
        assert.match(await page.locator("#meta").innerText(), /PHASE 2 /)
      }
      const target = await page.locator("#full").getAttribute("href")
      await page.locator("#full").click()
      await page.waitForURL(new URL(target, url).href)
      await page.waitForFunction(
        ([key, n]) =>
          game.key === key && +document.querySelector("#jump").value === +n,
        target.split("#")[1].split("@"),
      )
      console.log(width, "checked", checked, "center positions")
    }
    assert.deepEqual(errors, [])
    await page.close()
    console.log(
      width,
      "checked",
      links.length,
      "full starts, controls and",
      clips.length,
      "jumps",
    )
  }
} finally {
  await browser.close()
}
