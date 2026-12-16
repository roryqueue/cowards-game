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
    const last = page.getByRole("button", { name: "Day 3", exact: true })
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
    const end = page.getByRole("button", { name: "Day 6", exact: true })
    if (await end.count()) {
      await end.click()
      await expect(page.locator(".matches a")).toHaveCount(20)
      await expect(page.locator("#evolution tbody tr")).toHaveCount(4)
      await expect(page.locator("#series")).toContainText("D6 ")
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width)
    }
    const comparisons = page.getByRole("button", { name: /Frozen rivals/ })
    for (let i = 0; i < (await comparisons.count()); i++) {
      await comparisons.nth(i).click()
      await page.selectOption("#team", "")
      await page.selectOption("#arena", "")
      await expect(page.locator(".game")).toHaveCount(96)
      await expect(page.locator(".matches a")).toHaveCount(96 * (i + 1))
      await expect(page.locator("#series")).toBeEmpty()
      if (i === 1) {
        const prior = read(dir + "/public/comparison.json")
        const final = read(dir + "/public/comparison-6.json")
        const rows = await page
          .locator(".matches")
          .evaluateAll((nodes) =>
            nodes.map((n) =>
              Array.from(n.querySelectorAll("a"), (a) => a.href),
            ),
          )
        for (const [j, g] of final.games.entries()) {
          const same = (m) =>
            ["arena", "blue", "orange", "first"].every((k) => m[k] === g[k])
          expect(rows[j]).toEqual([
            day.games.find(same).url,
            prior.games.find((m) => same(m) && m.subject === g.subject).url,
          ])
        }
      }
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
