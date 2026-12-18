import assert from "node:assert/strict"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import process from "node:process"
import { chromium } from "@playwright/test"
import { slug } from "../format.mjs"
import practice from "./practice.json" with { type: "json" }
import { read } from "../runner.mjs"
import { current } from "./generate.mjs"
import { cell } from "./geometry.mjs"
const id = process.argv[2]
assert(slug(id))
const dir = resolve(".strategy-lab/atlas")
const pool = read(dir + "/" + id + "/pool.json")
const browser = await chromium.launch()
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } })
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    for (const [path, boards] of [
      ["gallery", practice],
      [id + "/preview", pool.slots.slice(0, 2).map(current)],
    ]) {
      await page.goto(pathToFileURL(dir + "/" + path + ".html").href)
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
      )
      for (const view of ["spectator", "bottom", "top"]) {
        await page.locator("#camera").selectOption(view)
        for (const [i, b] of boards.entries()) {
          const grid = page.locator(".grid").nth(i)
          const pieces = await grid
            .locator("span")
            .evaluateAll((xs) => xs.map((x) => [x.textContent, ...x.classList]))
          assert.equal(pieces.length, 144)
          const flip = view === "top"
          const at = (p) => pieces[flip ? 143 - cell(p) : cell(p)]
          for (const [j, p] of b.atlasStarts.entries())
            assert.deepEqual(at(p), [
              String((j % 8) + 1),
              j < 8 ? "blue" : "orange",
              j < 8 !== flip ? "up" : "down",
            ])
          for (const p of b.terrainStones) assert.deepEqual(at(p), ["", "rock"])
        }
        if (view === "spectator" && path === "gallery")
          await page.screenshot({
            path: dir + "/gallery-" + width + ".png",
            fullPage: true,
          })
      }
      await page.locator("input").press("End")
      assert.equal(await page.locator(".grid .out").count(), 280)
      await page.getByLabel("Right board").selectOption("0")
      assert.equal(
        await page.locator(".grid").first().innerHTML(),
        await page.locator(".grid").last().innerHTML(),
      )
      const pending = page.getByLabel("Compare flagged boards")
      if (path === "gallery") assert.equal(await pending.count(), 0)
      else if (await pending.count()) {
        await pending.selectOption({ index: 1 })
        assert.match(
          await page.locator("article").first().innerText(),
          /Review ·/,
        )
        const labels = await page
          .locator("article option:checked")
          .allTextContents()
        const slot = pool.slots[Number(labels[0].split(" · ")[0]) - 1]
        if (slot.options.length > 1) {
          assert.equal(labels[1].split(" · ")[0], labels[0].split(" · ")[0])
          assert.match(labels[1], /option/)
        }
      }
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log("Both galleries passed at desktop and portrait widths")
} finally {
  await browser.close()
}
