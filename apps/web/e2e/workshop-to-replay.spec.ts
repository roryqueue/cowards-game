import { workshopTemplateSource } from "@cowards/persistence/workshop"
import { createDatabasePool } from "@cowards/persistence/db"
import { checkWorkshopDatabase } from "@cowards/persistence/local-workshop"
import { randomUUID } from "node:crypto"
import { expect, test } from "@playwright/test"
import { expectFullStart } from "./practice-replay.js"

test.skip(
  process.env.RUN_SERVICE_E2E !== "1",
  "Use pnpm e2e:service with the local Workshop stack.",
)
test.use({ trace: "off" })

for (const scenario of [
  "default",
  "edit",
  "exception",
  "contact",
  "structured",
  "stone",
]) {
  const fresh = scenario === "default"
  const stone = scenario === "stone"
  const structured = scenario === "structured"
  const failure = scenario === "exception"
  const contact = scenario === "contact"
  test(
    fresh
      ? "Guest starts with Scout and wide Stone cover"
      : stone
        ? "Guest Stone cover runs JSON from a canonical start"
        : structured
          ? "Guest Structured orders play against a compatible opponent"
          : failure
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
      const orders = page.getByRole("combobox", {
        name: "Order format",
        exact: true,
      })
      const sight = page.getByRole("combobox", {
        name: "Visibility",
        exact: true,
      })
      await expect(orders).toHaveValue("structured-v1")
      await expect(sight).toHaveValue("stone-cover-v1")
      await expect(
        page.getByRole("button", { name: "Recover draft" }),
      ).toHaveCount(0)
      if (scenario === "edit" || contact) {
        await page
          .getByRole("button", { name: "Load JSON / Clear starter" })
          .click()
      }
      if (!fresh)
        await page
          .getByRole("combobox", { name: "Arena", exact: true })
          .selectOption("smoke-v1")
      if (stone) {
        await page.setViewportSize({ width: 390, height: 844 })
        await orders.selectOption("json-v1")
        await page.getByText(/Orders and sight/).click()
        await page.getByRole("button", { name: /Load Peek/ }).click()
      }
      if (structured) {
        await page.setViewportSize({ width: 390, height: 844 })
        await sight.selectOption("clear-v1")
        await page
          .getByRole("combobox", { name: /Opponent/ })
          .selectOption({ label: "Reckless" })
      }
      if (contact) {
        await page
          .getByRole("button", { name: "Load Vanguard Pressure" })
          .click()
        await page
          .getByRole("combobox", { name: /Opponent/ })
          .selectOption({ label: "Reckless" })
      }
      if (failure) {
        await page.getByText("Strategy library", { exact: true }).click()
        await page
          .locator('[data-sample-id="sample:failure-thrown-exception"]')
          .click()
      }
      const editor = page.getByRole("textbox", {
        name: "Strategy source",
        exact: true,
      })
      let draft = await editor.inputValue()
      if (failure) {
        await page.getByRole("button", { name: "Validate source" }).click()
        await expect(
          page
            .getByText(/Smoke opening SoldierBrain failed \(THROWN_EXCEPTION\)/)
            .first(),
        ).toBeVisible({ timeout: 30000 })
        await expect(
          page.getByRole("button", { name: "Submit revision" }),
        ).toBeDisabled()
        // The opening check runs Cycle 0. Exercise a later exception in the Match.
        draft = draft.replace(
          "soldierBrain() {",
          `soldierBrain(input) {
            if (input.cycleIndex === 0)
              return { action: { type: "MOVE", direction: "UP" }, soldierMemory: null }`,
        )
      }
      const source =
        fresh || failure || contact || structured || stone
          ? draft + "\n// " + marker
          : `export default {
              selectActivations(input) {
                if (input.startingSide !== "bottom") throw new Error("Commander side")
                const opening = input.phaseNumber === 1 && input.roundNumber === 1
                if (input.strategyMemory !== (opening ? null : "${marker}")) throw new Error("Commander memory")
                return { activationOrders: [], strategyMemory: "${marker}" }
              },
              soldierBrain(input) {
                if (input.startingSide !== "bottom") throw new Error("Soldier side")
                if (input.soldierMemory !== (input.cycleIndex === 0 ? null : false)) throw new Error("Soldier memory")
                const action = input.cycleIndex === 0
                  ? { type: "MOVE", direction: input.startingSide === "bottom" ? "UP" : "DOWN" }
                  : { type: "TURN_TO_STONE" }
                return { action, soldierMemory: input.cycleIndex === 0 ? false : "${marker}" }
              }
            }`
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
      expect(revisionId.includes(":stone-cover-v1:")).toBe(stone || fresh)
      expect(revisionId.includes(":structured-v1:")).toBe(structured || fresh)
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
      await expectFullStart(
        page,
        fresh ? "arena:standard-cross:v1" : "arena:smoke:v1",
      )
      const html = await response!.text()
      for (const name of [
        marker,
        "strategyMemory",
        "soldierMemory",
        "objectivePayload",
        "targetX",
        "targetY",
        "strategySource",
        "rawRuntimeDetails",
        "awarenessGrid",
        "UNKNOWN",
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
        for (const label of ["Successful MOVE", "Push", "Backstab"]) {
          const jump = page.getByRole("button", { name: "First " + label })
          await jump.click()
          await expect(jump).toHaveAttribute("aria-pressed", "true")
        }
        await page.getByRole("button", { name: "See before" }).click()
        const reading = page.locator(".replay-reading")
        await expect(reading).toContainText("Whose back is exposed?")
        await reading.getByRole("button", { name: "Show result" }).click()
        await expect(reading).toContainText("stood directly behind")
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
  await page.goto("/workshop?starter=classic")
  expect((await history).ok()).toBe(true)
  const panel = page.getByRole("region", { name: "Practice series" })
  const launch = panel.getByRole("button", { name: "Run 20 Matches" })
  const editor = page.getByRole("textbox", {
    name: "Strategy source",
    exact: true,
  })
  const marker = "private-series-" + randomUUID()
  // Use a known Action for the exact per-player totals below. The editable
  // Cautious starter now chooses MOVE or TURN and never selects TURN_TO_STONE.
  const source = workshopTemplateSource + "\n// " + marker
  await editor.fill(source)
  await expect(editor).toHaveValue(source)
  await page.getByLabel("Revision label").fill("Deliberate STONE")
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
    "/matches/" + encodeURIComponent(matchIds[18]) + "/replay?view=player",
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
    "/matches/" + encodeURIComponent(matchIds[18]) + "/replay?view=player",
  )
  const newReplay = page.waitForEvent("popup")
  await panel.getByRole("link", { name: "Replay", exact: true }).nth(2).click()
  const practice = await newReplay
  await expectFullStart(practice)
  await practice.getByText("Practice changes", { exact: true }).click()
  const review = practice.getByRole("region", {
    name: "Practice Soldiers",
  })
  await expect(review).toContainText("Practice Soldiers · Orange")
  await review.getByRole("button", { name: /Last ACTIVE/ }).click()
  const slider = practice.getByRole("slider", { name: "Replay timeline" })
  const result = Number(await slider.inputValue())
  await practice.getByRole("button", { name: "See before" }).click()
  await expect(slider).toHaveValue(String(result - 1))
  await practice.getByRole("button", { name: "Show result" }).click()
  await expect(slider).toHaveValue(String(result))
  expect(await practice.content()).not.toContain(marker)
})
