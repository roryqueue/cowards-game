import { chromium, expect } from "@playwright/test"
import { pathToFileURL } from "node:url"
import { expectFullStart } from "../../apps/web/e2e/practice-replay.ts"
import { directory, read, releasePath, arenas } from "./store.mjs"

const dir = directory(process.argv[2])
const day = read(releasePath(dir, 1))
const browser = await chromium.launch()
try {
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.goto(pathToFileURL(dir + "/public/index.html").href)
    await page.getByRole("button", { name: "Day 1" }).click()
    await expect(page.locator(".game")).toHaveCount(48)
    await page.selectOption("#team", "a")
    await expect(page.locator(".game")).toHaveCount(24)
    await page.selectOption("#arena", "standard-cross")
    await expect(page.locator(".game")).toHaveCount(12)
    await page.selectOption("#team", "ab")
    await expect(page.locator(".game")).toHaveCount(4)
    const last = page.getByRole("button", { name: "Day 3" })
    if (await last.count()) {
      await last.click()
      await expect(page.locator(".matches a")).toHaveCount(8)
      const first = day.games.find(
        (g) =>
          g.blue === "a" && g.orange === "b" && g.arena === "standard-cross",
      )
      await expect(page.locator(".matches a").first()).toHaveAttribute(
        "href",
        first.url,
      )
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
    const comparison = page.getByRole("button", { name: "Frozen rivals" })
    if (await comparison.count()) {
      await comparison.click()
      await page.selectOption("#team", "")
      await page.selectOption("#arena", "")
      await expect(page.locator(".game")).toHaveCount(96)
      await expect(page.locator(".matches a")).toHaveCount(96)
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width)
    }
    for (const arena of arenas) {
      const g = day.games.find((g) => g.arena === arena)
      await page.goto(g.url)
      await expectFullStart(page, "arena:" + arena + ":v1")
    }
    expect(errors).toEqual([])
    await page.close()
    console.log("Report and both complete openings passed at", width)
  }
} finally {
  await browser.close()
}
