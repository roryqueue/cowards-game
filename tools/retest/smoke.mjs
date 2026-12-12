// Test only the generated local file. No server, Strategy or Match runner.
import assert from "node:assert/strict"
import { chromium } from "@playwright/test"

const url = new URL(
  "../../.strategy-lab/Cowards-Game-Retest.html",
  import.meta.url,
).href
const browser = await chromium.launch()
let errors = 0
let stage = "offline load"
try {
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(4000)
  page.on("pageerror", () => errors++)
  page.on("request", (req) => {
    if (req.url() !== url) errors++
  })
  page.on("console", (msg) => {
    if (msg.type() === "error") errors++
  })
  const board = () => page.getAttribute("#board", "aria-label")
  const fits = () =>
    page.evaluate(() => {
      const b = document.querySelector("#board").getBoundingClientRect()
      return (
        document.documentElement.scrollWidth <= innerWidth &&
        b.width > 260 &&
        Math.abs(b.width - b.height) < 1 &&
        [...document.querySelectorAll(".piece")].every((el) => {
          const r = el.getBoundingClientRect()
          return (
            r.left >= b.left &&
            r.right <= b.right &&
            r.top >= b.top &&
            r.bottom <= b.bottom &&
            r.width > 10 &&
            r.height > 10
          )
        })
      )
    })
  await page.goto(url)
  assert.equal(await page.inputValue("#sample"), "Counter training")
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    for (const [index, winner] of [
      "Cold opponent",
      "Teacher",
      "Response draft",
      "Trained response",
    ].entries()) {
      stage = width + " sample " + index + " start"
      await page.selectOption("#sample", { index })
      assert.equal(await page.locator("#board .cell").count(), 144)
      for (const side of ["top", "bottom"]) {
        const positions = await page
          .locator("#board .piece." + side)
          .evaluateAll((pieces) =>
            pieces.map((p) => [
              Array.from(p.parentNode.parentNode.children).indexOf(
                p.parentNode,
              ),
              p.textContent,
            ]),
          )
        assert.deepEqual(
          positions,
          Array.from({ length: 8 }, (_, i) =>
            side === "top" ? [i + 2, "↓"] : [i + 134, "↑"],
          ),
        )
      }
      assert(await fits())
      stage = width + " sample " + index + " jumps"
      const jumps = page.locator(".jumps button")
      for (const n of [0, 1])
        assert.equal(await jumps.nth(n).isEnabled(), index >= 2)
      if (index >= 2) {
        await jumps.first().click()
        assert.match(await page.textContent("#recording"), /Push/)
        assert(
          await page
            .locator("#options p.label")
            .evaluate((el) => el.clientWidth >= 240 && el.clientHeight <= 64),
        )
        const recorded = await board()
        stage = width + " sample " + index + " preview"
        for (const selector of ["#move button", "#turn button", "#stone"]) {
          await page.locator(selector).first().click()
          assert.equal(await page.textContent("#mode"), "Preview")
          assert(await fits())
        }
        assert.notEqual(await board(), recorded)
        await page.click("#restore")
        assert.equal(await board(), recorded)
        assert.equal(await page.textContent("#mode"), "Recorded")
        await jumps.nth(1).click()
        assert.match(await page.textContent("#recording"), /Backstab/)
      }
      stage = width + " sample " + index + " contraction"
      await jumps.nth(2).click()
      assert((await page.locator(".out").count()) > 0)
      assert.equal(await page.locator(".out .piece").count(), 0)
      await page.keyboard.press("End")
      assert.equal(await page.textContent("#result"), winner + " wins")
      assert(await fits())
    }
    stage = width + " playback"
    await page.keyboard.press("Home")
    await page.click("#play")
    await page.waitForFunction(
      () => Number(document.querySelector("#frame").value) > 0,
    )
    await page.click("#play")
    assert.equal(await page.textContent("#play"), "Play replay")
    await page.click("#nextAction")
    assert(await page.isVisible("#options"))
    console.log("Passed four offline replays at width", width)
  }
  stage = "page or network errors"
  assert.equal(errors, 0)
} catch {
  console.error("Retest check failed at", stage)
  process.exitCode = 1
} finally {
  await browser.close()
}
