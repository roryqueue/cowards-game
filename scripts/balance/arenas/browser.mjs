import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { pathToFileURL } from "node:url"
import { chromium } from "@playwright/test"
import { dir, setups, study, turns, trackPassage } from "./design.mjs"

const output = process.env.ARENA_VIEW_DIR ?? dir
const browser = await chromium.launch()
try {
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    if (existsSync(output + "/preview.html")) {
      await page.goto(pathToFileURL(output + "/preview.html").href)
      assert.equal(
        await page.locator("#event").textContent(),
        "Opening preview",
      )
      assert.equal(await page.locator("#controls").isVisible(), false)
      await page
        .locator("canvas")
        .screenshot({ path: output + "/preview-" + width + ".png" })
    }
    await page.goto(pathToFileURL(output + "/watch.html").href)
    for (const setup of setups) {
      await page
        .getByRole("button", { name: setup.arenaVariant.name, exact: true })
        .click()
      assert.equal(
        await page.locator("#event").textContent(),
        "Opening position",
      )
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
      )
      assert.doesNotMatch(
        await page.locator("#stamp").textContent(),
        /null|undefined/,
      )
      if (trackPassage) {
        const width = { wings: 12, flanks: 10, gap2: 2, gap4: 4, pockets: 4 }[
          setup.key
        ]
        assert.equal(
          await page.locator("#passage").textContent(),
          "Open midline columns · " + width,
        )
      }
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
      const cells = await canvas.evaluate((el) => {
        const ctx = el.getContext("2d")
        const found = []
        for (let y = 0; y < 12; y++)
          for (let x = 0; x < 12; x++) {
            const data = ctx.getImageData(72 * x, 72 * y, 72, 72).data
            const colors = new Set()
            for (let i = 0; i < data.length; i += 4)
              colors.add(data[i] * 65536 + data[i + 1] * 256 + data[i + 2])
            if (colors.has(0x249cff)) found.push(["bottom", x, y])
            if (colors.has(0xff8538)) found.push(["top", x, y])
            if (colors.has(0xb9b8b6)) found.push(["terrain", x, y])
          }
        return found
      })
      assert.deepEqual(
        cells.sort(),
        [
          ...setup.soldiers.map((s) => [
            s.id.split("-")[0],
            s.position.x,
            s.position.y,
          ]),
          ...setup.terrainStones.map((p) => ["terrain", p.x, p.y]),
        ].sort(),
      )
      await page.screenshot({
        path: output + "/" + setup.key + "-" + width + ".png",
        fullPage: true,
      })
      if (study === "flanks" && ["flanks", "split"].includes(setup.key)) {
        const switches = page.locator("#moments optgroup option")
        assert.equal(await switches.count(), setup.key === "flanks" ? 0 : 6)
      }
      await page.locator("#moments").selectOption({ index: 1 })
      if (study === "flanks" && setup.key === "split") {
        assert.equal(await page.locator("#jump").inputValue(), "59")
        assert.equal(
          await page.locator("#event").textContent(),
          "Blue 4 enters the center at (4,6)",
        )
      }
      assert.match(await page.locator("#stamp").textContent(), /^#[1-9]/)
      await page.locator("#start").click()
      await page.locator("#play").click()
      await page.waitForFunction(
        () => document.querySelector("#range").value !== "0",
      )
      await page.locator("#play").click()
      await page.locator("#jump").fill("0")
      await page.getByRole("button", { name: "Go", exact: true }).click()
      assert.equal(
        await page.locator("#event").textContent(),
        "Opening position",
      )
    }
    await page.goto(
      pathToFileURL(output + "/watch.html").href +
        (turns ? "#latch-haven-0-gap4@2346" : "#scout-local-0-wings@1264"),
    )
    await page.waitForFunction(
      (n) => document.querySelector("#jump").value === n,
      turns ? "2346" : "1264",
    )
    await page.locator("#skip").check()
    await page.locator("#speed").selectOption("720")
    await page.locator("#play").click()
    await page.waitForFunction(
      (n) => document.querySelector("#jump").value === n,
      turns ? "2347" : "1385",
    )
    await page.locator("#play").click()
    assert.match(
      await page.locator("#event").textContent(),
      turns ? /BOARD CONTRACTION/ : /NO ADVANCE/,
    )
    for (const clip of await page.locator("#clips option").all()) {
      const target = await clip.getAttribute("value")
      if (!target) continue
      await page.locator("#clips").selectOption(target)
      assert.equal(
        await page.locator("#jump").inputValue(),
        target.split("@")[1],
      )
      assert.equal(
        await page.locator("#match").inputValue(),
        target.split("-").slice(0, 3).join("-"),
      )
    }
    if (turns) {
      await page.locator("#clips").selectOption("latch-haven-0-pockets@2033")
      const entry = page
        .locator("#moments optgroup option")
        .filter({ hasText: "Pocket" })
      assert.equal(await entry.count(), 1)
      await page
        .locator("#moments")
        .selectOption(await entry.getAttribute("value"))
      assert.equal(await page.locator("#jump").inputValue(), "2038")
      assert.equal(
        await page.locator("#event").textContent(),
        "Orange 7 pushes Blue 5",
      )
      await page
        .getByRole("button", { name: "Four-wide wall", exact: true })
        .click()
      assert.equal(await page.locator("#match").inputValue(), "latch-haven-0")
      assert.equal(await entry.count(), 0)

      // Blue 8 at (7,7) faces down on the contracted board until the Backstab.
      await page.goto(
        pathToFileURL(output + "/watch.html").href +
          "#latch-haven-0-pockets@2039",
      )
      const canvas = page.locator("canvas")
      for (const n of [2039, 2041, 2039]) {
        await page.waitForFunction(
          (seq) => document.querySelector("#jump").value === String(seq),
          n,
        )
        const palette = await canvas.evaluate((el) => {
          const data = el
            .getContext("2d")
            .getImageData(7 * 72 + 12, 7 * 72 + 12, 48, 48).data
          const colors = new Set()
          for (let i = 0; i < data.length; i += 4)
            colors.add(data[i] * 65536 + data[i + 1] * 256 + data[i + 2])
          return [colors.has(0x249cff), colors.has(0x9396ae)]
        })
        assert.deepEqual(palette, [n === 2039, n === 2041])
        if (n === 2041)
          assert.match(
            await page.locator("#event").textContent(),
            /Blue 8 .*STONE .*BACKSTAB/,
          )
        await canvas.screenshot({
          path: output + "/blue8-" + n + "-" + width + ".png",
        })
        await page.locator(n === 2039 ? "#next" : "#prev").click()
      }
    }
    if (study === "wall") {
      await page.locator("#clips").selectOption("scout-local-0-gap4@1651")
      assert.equal(
        await page.locator("#passage").textContent(),
        "Open midline columns · 1",
      )
      await page.locator("#next").click()
      assert.equal(
        await page.locator("#passage").textContent(),
        "Midline sealed",
      )
      await page.locator("#start").click()
      assert.equal(
        await page.locator("#passage").textContent(),
        "Open midline columns · 4",
      )
    }
    assert.deepEqual(errors, [])
    console.log(width, "all starts and controls passed")
    await page.close()
  }
} finally {
  await browser.close()
}
