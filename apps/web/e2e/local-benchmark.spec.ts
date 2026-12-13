import { randomUUID } from "node:crypto"
import { test, expect, type Page } from "@playwright/test"
import { listPracticeTemplates } from "@cowards/persistence/workshop"
import { checkWorkshopDatabase } from "@cowards/persistence/local-workshop"
import { expectFullStart } from "./practice-replay.js"

test.skip(
  process.env.COWARDS_LOCAL_BENCHMARK !== "1",
  "Use e2e:service --benchmark",
)
test.use({ trace: "off" })
const elapsed = (stage: string, start: number) =>
  console.log("practice-ms", stage, Math.round(performance.now() - start))

async function post(page: Page, path: string, data: object) {
  const response = await page.request.post("/api/" + path, {
    data,
    timeout: 60000,
  })
  expect(response.ok(), path).toBe(true)
  return response.json()
}

test("fixed local Workshop workloads", async ({ browser, baseURL }) => {
  test.setTimeout(3600000)
  expect(baseURL).toBe("http://127.0.0.1:3187")
  expect(checkWorkshopDatabase(process.env.DATABASE_URL ?? "").pathname).toBe(
    "/cowards_workshop_test",
  )
  const templates = listPracticeTemplates()
  const players = []
  for (const sourceFormat of ["typescript", "python", "rust", "zig"]) {
    const page = await browser.newPage()
    page.setDefaultTimeout(45000)
    const handle = "bench" + randomUUID().slice(0, 8)
    await post(page, "auth/sign-up", {
      username: handle,
      handle,
      displayName: handle,
      password: "Alpha1" + randomUUID(),
    })
    const source = templates.find(
      (t) => t.sourceFormat === sourceFormat,
    )!.source
    const start = performance.now()
    const { revision } = await post(page, "workshop/revisions", {
      sourceFormat,
      source,
      label: "Benchmark",
    })
    elapsed("submit-" + sourceFormat, start)
    players.push({ page, revision: revision.id as string })
  }
  const [ts, python, rust, zig] = players
  const viewer = ts!.page
  for (let round = 0; round < 4; round++) {
    console.log("practice-round", round)
    await viewer.goto("/workshop")
    await viewer
      .locator(".workshop-test-panel")
      .getByRole("combobox", { name: "Revision", exact: true })
      .selectOption(ts!.revision)
    await viewer
      .getByRole("combobox", { name: /Opponent/ })
      .selectOption({ label: "Cautious" })
    await viewer
      .getByRole("combobox", { name: "Arena", exact: true })
      .selectOption("smoke-v1")
    const launch = viewer.getByRole("button", { name: "Launch test" })
    await expect(launch).toBeEnabled()
    const start = performance.now()
    await launch.click()
    const replay = viewer.getByRole("link", { name: "Open replay" }).first()
    await replay
      .or(viewer.getByText("Test failed", { exact: true }))
      .waitFor({ timeout: 260000 })
    expect(await replay.isVisible(), "Practice failed").toBe(true)
    elapsed("practice", start)
    await replay.click()
    await viewer.getByLabel("Replay board canvas").waitFor({ timeout: 45000 })
    elapsed("practice-board", start)
    await expectFullStart(viewer)
    for (const entrants of [
      [ts!, python!],
      [rust!, zig!, python!],
    ]) {
      const capacity = entrants.length
      const arena =
        capacity === 2 ? "arena:standard-cross:v1" : "arena:smoke:v1"
      const host = entrants[0]!
      const { id } = await post(host.page, "local-competitions", {
        action: "create",
        name: "Benchmark",
        arena,
        capacity,
        revision: host.revision,
      })
      for (const { page, revision } of entrants.slice(1, -1))
        await post(page, "local-competitions", { action: "join", id, revision })
      await viewer.goto("/competitions?id=" + id)
      await viewer.getByText(/Waiting for 1 more/).waitFor()
      const last = entrants.at(-1)!
      const filled = performance.now()
      await post(last.page, "local-competitions", {
        action: "join",
        id,
        revision: last.revision,
      })
      const standings = viewer.getByRole("heading", { name: "Final standings" })
      await standings
        .or(viewer.getByText(/No points awarded/))
        .waitFor({ timeout: 720000 })
      expect(
        await standings.isVisible(),
        "A system failure invalidates this sample",
      ).toBe(true)
      elapsed("standings-" + capacity, filled)
      const links = viewer.getByRole("link", { name: "Replay", exact: true })
      await expect(links).toHaveCount(capacity === 2 ? 4 : 12)
      await links.first().click()
      await viewer.getByLabel("Replay board canvas").waitFor({ timeout: 45000 })
      elapsed("board-" + capacity, filled)
      await expectFullStart(viewer, arena)
    }
  }
  for (const { page } of players) await page.close()
})
