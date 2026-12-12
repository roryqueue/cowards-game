import { createDatabasePool } from "@cowards/persistence/db"
import { checkWorkshopDatabase } from "@cowards/persistence/local-workshop"
import { randomUUID } from "node:crypto"
import { expect, test, type Page } from "@playwright/test"
import {
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  CANONICAL_ARENA_CATALOG_V1_37,
} from "@cowards/spec"

test.skip(
  process.env.RUN_SERVICE_E2E !== "1",
  "Use pnpm e2e:service with the local Workshop stack.",
)
test.use({ trace: "off" })

async function expectFullStart(page: Page) {
  const canvas = page.getByLabel("Replay board canvas")
  await expect(canvas).toBeVisible()
  await expect(page.getByText("Match start").first()).toBeVisible()
  const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === "arena:smoke:v1",
  )!
  const points = page.locator(".replay-board-proof-point")
  const positions = [
    ...BOTTOM_STARTING_POSITIONS,
    ...TOP_STARTING_POSITIONS,
    ...arena.terrainStones,
  ]
  await expect(points).toHaveCount(positions.length)
  const { minX, minY, maxX, maxY } = arena.initialBounds
  const observed = await points.evaluateAll((items) =>
    items.map((item) => {
      const node = item as HTMLElement
      return [parseFloat(node.style.left), parseFloat(node.style.top)]
    }),
  )
  for (const { x, y } of positions) {
    expect(x).toBeGreaterThanOrEqual(minX)
    expect(x).toBeLessThanOrEqual(maxX)
    expect(y).toBeGreaterThanOrEqual(minY)
    expect(y).toBeLessThanOrEqual(maxY)
    expect(observed).toContainEqual([
      expect.closeTo((100 * (x - minX + 0.5)) / (maxX - minX + 1), 2),
      expect.closeTo((100 * (y - minY + 0.5)) / (maxY - minY + 1), 2),
    ])
  }
  const bounds = await canvas.boundingBox()
  expect(bounds!.width).toBeGreaterThan(240)
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
  await expect
    .poll(async () => (await canvas.screenshot({ timeout: 12000 })).length, {
      timeout: 30000,
    })
    .toBeGreaterThan(10000)
}

for (const scenario of ["edit", "exception", "contact"]) {
  const failure = scenario === "exception"
  const contact = scenario === "contact"
  test(
    failure
      ? "Thrown Strategy exception yields a public violation replay"
      : contact
        ? "Vanguard Pressure and Reckless provide all three contact examples"
        : "Edited revision completes a Go-owned practice Match and replays after reload",
    async ({ page }) => {
      test.setTimeout(300_000)
      const marker = "private-editor-" + randomUUID()
      await page.goto("/workshop")
      await expect(
        page.getByRole("heading", { name: "Strategy Workshop" }),
      ).toBeVisible()
      const launchButton = page.getByRole("button", { name: "Launch test" })
      await expect(launchButton).toBeDisabled()
      await expect(
        page.getByText("Ready to submit", { exact: true }),
      ).toHaveCount(0)
      if (contact) {
        await page
          .getByRole("button", { name: "Load Vanguard Pressure" })
          .click()
        await page
          .getByRole("combobox", { name: /Opponent/ })
          .selectOption({ label: "Reckless" })
      }
      if (failure)
        await page
          .locator('[data-sample-id="sample:failure-thrown-exception"]')
          .click()
      const editor = page.getByRole("textbox", {
        name: "Strategy source",
        exact: true,
      })
      const draft = await editor.inputValue()
      const source =
        failure || contact
          ? draft + "\n// " + marker
          : draft.replace(
              "input.soldierMemory",
              JSON.stringify({ secret: marker }),
            )
      expect(source).toContain(marker)
      await editor.fill(source)
      await page.getByRole("button", { name: "Validate source" }).click()
      await expect(
        page.getByText("Ready to submit", { exact: true }).first(),
      ).toBeVisible({ timeout: 30000 })
      const revisionResponse = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/workshop/revisions") &&
          r.request().method() === "POST",
      )
      await page.getByRole("button", { name: "Submit revision" }).click()
      const revision = await revisionResponse
      expect(revision.status()).toBe(201)
      const revisionId = (await revision.json()).revision.id
      await expect(page.getByText("Revision submitted")).toBeVisible()
      const launchResponse = page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/workshop/tests") &&
          r.request().method() === "POST",
      )
      await launchButton.click()
      const launch = await launchResponse
      expect(launch.status()).toBe(201)
      expect(launch.request().postDataJSON().revisionId).toBe(revisionId)
      const { matchIds, matchCount } = await launch.json()
      expect(matchCount).toBe(1)
      const status = page.locator(".workshop-test-status")
      await expect(status).toHaveText(/Test complete|Test failed/, {
        timeout: 245000,
      })
      await expect(status).toHaveText("Test complete")
      const pool = createDatabasePool({
        connectionString: checkWorkshopDatabase(process.env.DATABASE_URL ?? "")
          .href,
      })
      try {
        const result = await pool.query(
          `select r.locked_at is not null as locked, r.source = $3 as edited,
           m.status, m.chronicle is not null as recorded
           from local_workshop_matches m join strategy_revisions r
             on m.bottom_strategy_revision_id = r.id
           where m.id = $1 and r.id = $2`,
          [matchIds[0], revisionId, source],
        )
        expect(result.rows).toEqual([
          { locked: true, edited: true, status: "complete", recorded: true },
        ])
      } finally {
        await pool.end()
      }
      await expect(
        page.getByRole("link", { name: "Open owner debug" }),
      ).toHaveCount(0)
      await page.getByRole("link", { name: "Open replay" }).first().click()
      await page.waitForURL(/\/matches\/.*\/replay/)
      expect(decodeURIComponent(new URL(page.url()).pathname)).toBe(
        "/matches/" + matchIds[0] + "/replay",
      )
      const response = await page.reload()
      expect(response?.ok()).toBe(true)
      await expect(page.locator(".replay-status-chip")).toHaveText(
        "Public view",
      )
      await expect(
        page.getByRole("slider", { name: "Replay timeline" }),
      ).toBeVisible()
      await expectFullStart(page)
      const html = await response!.text()
      for (const name of [
        marker,
        "strategyMemory",
        "soldierMemory",
        "objectivePayload",
        "strategySource",
        "rawRuntimeDetails",
        "awarenessGrid",
      ]) {
        expect(html.includes(name), "Public response exposed " + name).toBe(
          false,
        )
      }
      const violations = page.getByRole("button", {
        name: /Timeline event \d+: RUNTIME_VIOLATION/,
      })
      if (failure) await expect(violations.first()).toBeVisible()
      else await expect(violations).toHaveCount(0)
      await page.getByRole("button", { name: "Step forward" }).click()
      await expect(page.getByText(/Round 1/).first()).toBeVisible()
      if (contact) {
        for (const label of ["Advance", "Push", "Backstab"]) {
          const jump = page.getByRole("button", { name: "First " + label })
          await jump.click()
          await expect(jump).toHaveAttribute("aria-pressed", "true")
        }
        await page.getByRole("button", { name: "See before" }).click()
        await expect(page.locator(".replay-reading")).toContainText(
          "The attacker can face any direction",
        )
      }
    },
  )
}

test("Practice series survives reload and opens a mirrored Match from the full start", async ({
  page,
}) => {
  test.setTimeout(750_000)
  page.setDefaultTimeout(30000)
  const history = page.waitForResponse((r) =>
    r.url().endsWith("/api/workshop/series"),
  )
  await page.goto("/workshop")
  expect((await history).ok()).toBe(true)
  const panel = page.getByRole("region", { name: "Practice series" })
  const launch = panel.getByRole("button", { name: "Run 20 Matches" })
  const editor = page.getByRole("textbox", {
    name: "Strategy source",
    exact: true,
  })
  const marker = "private-series-" + randomUUID()
  const draft = await editor.inputValue()
  const source = draft + "\n// " + marker
  await editor.fill(source)
  await expect(editor).toHaveValue(source)
  await page.getByLabel("Revision label").fill("Cautious practice")
  await page.getByRole("button", { name: "Validate source" }).click()
  await expect(
    page.getByText("Ready to submit", { exact: true }).first(),
  ).toBeVisible({ timeout: 30000 })
  await page.getByRole("button", { name: "Submit revision" }).click()
  await expect(launch).toBeEnabled({ timeout: 30000 })
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await launch.click()
  const queued = await response
  expect(queued.status()).toBe(201)
  const { matchSetId, matchIds } = await queued.json()
  const saved = page
    .locator(".workshop-test-panel")
    .getByRole("combobox", { name: "Revision", exact: true })
  const revisionId = await saved.inputValue()
  expect(matchIds).toHaveLength(20)
  expect(new Set(matchIds).size).toBe(20)
  await page.reload()
  await expect(panel.getByLabel("Recent series")).toHaveValue(matchSetId, {
    timeout: 30000,
  })
  await expect(
    panel.getByText("20 / 20 finished", { exact: true }),
  ).toBeVisible({ timeout: 520000 })
  await expect(panel.locator(".series-cell")).toHaveCount(20)
  await expect(panel.locator(".series-cell.Error")).toHaveCount(0)
  const group = panel.locator(".series-groups details").last()
  await group.locator("summary").click()
  const mirrored = group
    .getByRole("link", { name: "Replay", exact: true })
    .nth(2)
  expect(await mirrored.getAttribute("href")).toBe(
    "/matches/" + encodeURIComponent(matchIds[18]) + "/replay",
  )
  const pop = page.waitForEvent("popup")
  await mirrored.click()
  const replay = await pop
  await expect(replay.locator(".replay-status-chip")).toHaveText(
    "Public view",
    { timeout: 30000 },
  )
  await expectFullStart(replay)
  expect(await replay.content()).not.toContain(marker)
  await replay.close()

  await saved.selectOption(revisionId)
  await group
    .getByRole("button", { name: "Set up rematch with Backstab Hunter" })
    .click()
  await expect(panel.getByLabel("Practice format")).toHaveValue(
    "backstab-hunter",
  )
  const rematchResponse = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await panel.getByRole("button", { name: "Run 4 Matches" }).click()
  const rematch = await (await rematchResponse).json()
  expect(rematch.matchIds).toHaveLength(4)
  expect(rematch.matchSetId).toContain(":rematch-v1:backstab-hunter:")
  await page.reload()
  await expect(panel.getByLabel("Recent series")).toHaveValue(
    rematch.matchSetId,
    { timeout: 30000 },
  )
  await panel.getByLabel("Compare with").selectOption(matchSetId)
  await expect(panel.getByText("4 / 4 finished", { exact: true })).toBeVisible({
    timeout: 160000,
  })
  await expect(panel.locator(".series-cell")).toHaveCount(4)
  await expect(panel.locator(".series-delta")).toContainText("4 unchanged")
  const choices = panel.getByRole("row", { name: /Chose STONE/ })
  await expect(choices.getByRole("cell")).toHaveText(["32", "32"])
  await expect(
    panel.getByRole("link", { name: "Baseline replay" }).nth(2),
  ).toHaveAttribute(
    "href",
    "/matches/" + encodeURIComponent(matchIds[18]) + "/replay",
  )
  const newReplay = page.waitForEvent("popup")
  await panel.getByRole("link", { name: "Replay", exact: true }).nth(2).click()
  const practice = await newReplay
  await expectFullStart(practice)
  const review = practice.getByRole("region", {
    name: "Your Soldiers in practice",
  })
  await expect(review).toContainText("Your Soldiers · Orange")
  await review.getByRole("button", { name: /Last ACTIVE/ }).click()
  const slider = practice.getByRole("slider", { name: "Replay timeline" })
  const result = Number(await slider.inputValue())
  await practice.getByRole("button", { name: "See before" }).click()
  await expect(slider).toHaveValue(String(result - 1))
  await practice.getByRole("button", { name: "Show result" }).click()
  await expect(slider).toHaveValue(String(result))
  expect(await practice.content()).not.toContain(marker)
})
