import { randomUUID } from "node:crypto"
import { test, expect, type Page } from "@playwright/test"
import { memoryGuide } from "../app/workshop/local-draft.js"
import { expectFullStart } from "./practice-replay.js"

test.skip(process.env.RUN_SERVICE_E2E !== "1", "Run with pnpm e2e:service")
test.use({ trace: "off" })

async function register(page: Page, password = "Alpha1" + randomUUID()) {
  page.setDefaultTimeout(45000)
  const name = "guest" + randomUUID().slice(0, 8)
  await page.goto("/auth/sign-up")
  await page.getByLabel("Username", { exact: true }).fill(name)
  await page.getByLabel("Public handle").fill(name)
  await page.getByLabel("Display name").fill(name)
  await page.getByLabel("Password", { exact: true }).fill(password)
  await page.getByRole("button", { name: "Create account" }).click()
  await expect(page.getByRole("heading", { name: "@" + name })).toBeVisible({
    timeout: 60000,
  })
  return name
}

async function submit(page: Page, language: string, fromInvite = false) {
  if (!fromInvite) await page.goto("/workshop")
  const languageChoice = page.getByRole("combobox", {
    name: "Strategy language",
    exact: true,
  })
  if ((await languageChoice.inputValue()) !== language)
    await languageChoice.selectOption(language)
  const editor = page.getByLabel("Strategy source", { exact: true })
  await expect(editor).toHaveAttribute("data-language", language)
  const secret = randomUUID()
  const source =
    (await editor.inputValue()) +
    "\n" +
    (language === "python" ? "#" : "//") +
    " " +
    secret
  await editor.fill(source)
  await page.getByLabel("Revision label").fill("Private " + language)
  await page.getByRole("button", { name: "Validate source" }).click()
  await expect(
    page.getByText("Ready to submit", { exact: true }).first(),
  ).toBeVisible({ timeout: 60000 })
  const post = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/revisions") &&
      r.request().method() === "POST",
  )
  await page.getByRole("button", { name: "Submit revision" }).click()
  const result = await post
  expect(result.status()).toBe(201)
  const { revision } = await result.json()
  expect(revision.sourceFormat).toBe(language)
  await expect(page.getByText("Revision submitted")).toBeVisible()
  const url =
    "/api/account/revisions/" + encodeURIComponent(revision.id) + "/source"
  const saved = await page.request.get(url, { maxRetries: 2 })
  expect(saved.status()).toBe(200)
  expect(await saved.text()).toBe(source)
  return { id: revision.id as string, secret, url }
}

async function practice(page: Page, standard: boolean) {
  await page
    .getByRole("combobox", { name: "Arena", exact: true })
    .selectOption(standard ? "standard-v1" : "smoke-v1")
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await page.getByRole("button", { name: "Launch test" }).click()
  const launched = await response
  expect(launched.status()).toBe(201)
  const status = page.locator(".workshop-test-status")
  await expect(status).toHaveText(/Test complete|Test failed/, {
    timeout: 260000,
  })
  await expect(status).toHaveText("Test complete")
  await page.getByRole("link", { name: "Open replay" }).first().click()
  await expectFullStart(
    page,
    standard ? "arena:standard-cross:v1" : "arena:smoke:v1",
  )
}

test("named candidates repeat a start and field the tested ID after an edit", async ({
  page,
}) => {
  test.setTimeout(620000)
  await register(page)
  const posts: string[] = []
  page.on("request", (r) => {
    if (r.method() === "POST" && /workshop\/(tests|revisions)$/.test(r.url()))
      posts.push(r.url())
  })
  const panel = page.getByRole("region", { name: "Private candidate" })
  const a = await submit(page, "typescript")
  await expect(panel).toContainText("Draft matches")
  await panel.getByLabel("Private candidate name").fill("First choice")
  await panel.getByText("Save name").click()
  await expect(panel.locator("strong")).toContainText("First choice")
  await practice(page, true)
  const b = await submit(page, "typescript")
  await expect(panel).toContainText("No completed solo")
  await panel.getByText("Recorded starts and repeat options").click()
  const repeated = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await panel.getByText("Repeat with " + b.id.slice(-8)).click()
  expect((await repeated).request().postDataJSON().revisionId).toBe(b.id)
  await expect(panel).toContainText("Tested this ID", { timeout: 260000 })
  await panel.getByText("Select for competition").click()
  await expect(
    panel.getByRole("link", { name: /Review selected/ }),
  ).toBeVisible()
  const editor = page.getByLabel("Strategy source", { exact: true })
  await editor.fill((await editor.inputValue()) + "\n// pending draft")
  await page
    .getByRole("combobox", { name: "Revision", exact: true })
    .selectOption(a.id)
  await expect(panel).toContainText("Draft differs")
  await expect(panel).toContainText("First choice")
  await panel.getByLabel("Private candidate name").fill("A renamed")
  await panel.getByText("Save name").click()
  await expect(panel.locator("strong")).toContainText("A renamed")
  await panel.getByText("Select for competition").click()
  const review = panel.getByRole("link", { name: /Review selected/ })
  await expect(review).toBeVisible()
  page.on("dialog", (d) => d.accept())
  await page.reload()
  await expect(panel.locator("strong")).toContainText("A renamed")
  await expect(panel).toContainText("Tested this ID")
  await page.setViewportSize({ width: 390, height: 844 })
  await panel.getByText("Recorded starts and repeat options").click()
  await expect(panel.getByText("Repeat with " + a.id.slice(-8))).toHaveCount(2)
  await panel.scrollIntoViewIfNeeded()
  expect(
    await panel.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  await review.click()
  await expect(page.getByLabel("Your revision")).toHaveValue(a.id)
  await page.getByLabel("Competition name").fill("Candidate trial")
  const entry = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/local-competitions") &&
      r.request().method() === "POST",
  )
  await page.getByText("Create and enter").click()
  const response = await entry
  expect(response.ok()).toBe(true)
  expect(response.request().postDataJSON().revision).toBe(a.id)
  expect(posts).toHaveLength(4)
})

test("top solo practice keeps the owner, first initiative and matching replay side", async ({
  page,
}) => {
  test.setTimeout(340000)
  await register(page)
  await page.goto("/workshop?starter=new")
  const pick = page
    .getByRole("region", { name: "Solo practice" })
    .getByLabel("Starting position")
  await expect(pick).toHaveValue("bottom")
  await pick.selectOption("top")
  await expect(
    page.locator(".workshop-test-panel").getByLabel("Starting position"),
  ).toHaveValue("top")
  const launched = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await page.getByRole("button", { name: "Run Scout vs Cautious" }).click()
  const response = await launched
  expect(response.status()).toBe(201)
  const run = await response.json()
  expect(run.startingSide).toBe("top")
  const match = run.matches[0]
  expect(match.topPlayerId).toBe("player:workshop-local")
  expect(match.bottomPlayerId).toBe("player:opponent:cautious")
  const watch = page.getByRole("link", { name: /Watch latest Match/ })
  await expect(watch).toBeVisible({ timeout: 250000 })
  await page.reload()
  await expect(page.getByText(/You play Orange/)).toBeVisible()
  await page.getByRole("button", { name: "Inspect my decisions" }).click()
  await expect(page.getByLabel("Orange choice")).toBeVisible({ timeout: 30000 })
  await expect(page.getByLabel("Recorded perception")).toBeVisible()
  const review = await page.request.get(
    "/api/workshop/coach?match=" + encodeURIComponent(match.matchId),
  )
  const data = await review.json()
  expect(data.opening.side).toBe("top")
  expect(data.opening.perspective).toBe("top")
  expect(data.actions[0]).toMatchObject({
    position: { x: 9, y: 11 },
    action: "MOVE UP",
  })
  expect(data.actions[0].soldier).toMatch(/^top-soldier-/)
  expect(data.measures[0].name).toMatch(/^Orange /)
  const trace = await page.request.post("/api/workshop/inspect", {
    data: { matchId: match.matchId, cycle: 1 },
  })
  const first = (await trace.json()).cycles[0]
  expect(first.action).toEqual({ type: "MOVE", direction: "UP" })
  expect(first.observation.cells[12]).toMatchObject({
    absoluteX: 9,
    absoluteY: 11,
  })
  await watch.click()
  await expectFullStart(page, "arena:standard-cross:v1")
  const cameras = page.getByRole("group", { name: "Perspective" })
  await expect(cameras.getByRole("button", { name: /Orange/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  for (const name of [/Spectator/, /Orange/]) {
    await cameras.getByRole("button", { name }).click()
    await expectFullStart(page, "arena:standard-cross:v1")
  }
  for (const [perspective, x, y, facing] of [
    ["spectator", 2, 1, "DOWN"],
    ["top", 9, 10, "UP"],
  ] as const) {
    const window = await (
      await page.request.get("/api/workshop/replay", {
        params: {
          match: match.matchId,
          perspective,
          sequence: first.resolution[0].sequence,
        },
      })
    ).json()
    expect(window.after.soldiers).toContainEqual(
      expect.objectContaining({
        id: "top-soldier-1",
        position: { x, y },
        facing,
      }),
    )
    expect(window.events[0].type).toBe("MOVE_ADVANCED")
  }
  expect(await page.content()).not.toMatch(
    /awarenessGrid|objectivePayload|soldierMemory|strategyMemory/,
  )
  await page.getByText("Final result", { exact: true }).click()
  await page.getByRole("link", { name: "Edit Strategy", exact: true }).click()
  await expect(pick).toHaveValue("top")
})

test("port an unmarked revision and play the original as a personal opponent", async ({
  page,
}) => {
  test.setTimeout(300000)
  await register(page)
  // Simulate a client which predates the coordinate field.
  await page.route("**/api/workshop/revisions", async (route) => {
    const request = route.request()
    if (request.method() !== "POST") return route.continue()
    const body = request.postDataJSON()
    delete body.coordinateMode
    await route.continue({ postData: JSON.stringify(body) })
  })
  const old = await submit(page, "typescript")
  await page.unroute("**/api/workshop/revisions")
  expect(old.id).not.toContain("relative-v1")
  await page.reload()
  await page.getByRole("button", { name: "Load source" }).click()
  const editor = page.getByLabel("Strategy source", { exact: true })
  await expect(editor).toHaveValue(new RegExp(old.secret))
  const source = await editor.inputValue()
  await page
    .getByRole("button", { name: "Port a copy to player coordinates" })
    .click()
  await expect(editor).toHaveValue(source)
  const current = await submit(page, "typescript", true)
  expect(current.id).toContain(":relative-v1:")
  expect(await (await page.request.get(old.url)).text()).toBe(source)
  const panel = page.locator(".workshop-test-panel")
  await panel
    .getByRole("combobox", { name: "Opponent", exact: true })
    .selectOption(old.id)
  await panel.getByLabel("Starting position").selectOption("top")
  await practice(page, true)
  const match = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]!)
  const r = await page.request.get("/api/workshop/replay", {
    params: { match },
  })
  expect((await r.json()).coordinateModes).toEqual({
    bottom: "global-v1",
    top: "relative-v1",
  })
})

test("self-play keeps the top second author and frozen opponent through a rematch", async ({
  page,
}) => {
  test.setTimeout(420000)
  await register(page)
  const original = await submit(page, "typescript")
  const panel = page.locator(".workshop-test-panel")
  const opponent = panel.getByRole("combobox", {
    name: "Opponent",
    exact: true,
  })
  await opponent.selectOption(original.id)
  await panel.getByLabel("Starting position").selectOption("top")
  await panel.getByLabel("Initial initiative").selectOption("second")
  const launch = () =>
    page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/api/workshop/tests"),
    )
  const first = launch()
  await page.getByRole("button", { name: "Launch test" }).click()
  const mirror = await (await first).json()
  expect(mirror).toMatchObject({
    startingSide: "top",
    initialInitiative: "second",
    revisionId: original.id,
    opponentRevisionId: original.id,
  })
  const latest = page.getByRole("link", { name: /Watch latest Match/ })
  await expect(latest).toBeVisible({ timeout: 160000 })
  await page.getByRole("button", { name: "Inspect my decisions" }).click()
  await expect(page.getByLabel("Orange choice")).toBeVisible({ timeout: 30000 })
  await expect(page.getByLabel("Recorded perception")).toBeVisible()
  await latest.click()
  await expectFullStart(page, mirror.arenaVariantId)
  await page.getByText("Final result", { exact: true }).click()
  await page.getByRole("link", { name: "Rematch", exact: true }).click()
  await expect(opponent).toHaveValue(original.id)
  await expect(panel.getByLabel("Initial initiative")).toHaveValue("second")
  await expect(panel.getByLabel("Starting position")).toHaveValue("top")
  const editor = page.getByLabel("Strategy source", { exact: true })
  await expect(editor).toHaveValue(new RegExp(original.secret))
  await editor.fill((await editor.inputValue()) + "\n// revision two")
  const next = launch()
  await page.getByRole("button", { name: /Save & run · My revision/ }).click()
  const rematch = await (await next).json()
  expect(rematch).toMatchObject({
    startingSide: "top",
    initialInitiative: "second",
    opponentRevisionId: original.id,
    seed: mirror.seed,
    arenaVariantId: mirror.arenaVariantId,
  })
  expect(rematch.revisionId).not.toBe(original.id)
  await page
    .getByRole("button", { name: "Compare revisions", exact: true })
    .click({ timeout: 160000 })
  await expect(page.getByText(/Matched arena, opponent revision/)).toBeVisible({
    timeout: 30000,
  })
})

test("compiled friends server limits writes and exposes only local routes", async ({
  request,
}) => {
  test.skip(process.env.COWARDS_LOCAL_SERVE !== "1", "Compiled launcher only")
  const home = await request.get("/")
  expect(home.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  )
  expect(home.headers()["referrer-policy"]).toBe("same-origin")
  expect((await request.get("/api/test-support/replay-fixture")).status()).toBe(
    404,
  )
  expect(
    (
      await request.post("/api/auth/sign-in", {
        data: { username: "x".repeat(4096) },
      })
    ).status(),
  ).toBe(413)
  expect(
    (
      await request.post("/api/auth/sign-out", {
        headers: { origin: "https://example.org" },
        data: {},
      })
    ).status(),
  ).toBe(403)
})

test("independent accounts practice, enter, score and replay a complete exhibition", async ({
  page,
  browser,
}) => {
  test.setTimeout(900000)
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    const host = await register(page)
    const picker = page.getByRole("combobox", {
      name: "Team sprite",
      exact: true,
    })
    await picker.selectOption("rook")
    await page.getByRole("button", { name: "Save default" }).click()
    await expect(page.getByText("Default saved for new Matches.")).toBeVisible()
    const password = "Alpha1" + randomUUID()
    const guest = await register(mobile, password)
    const a = await submit(page, "typescript")
    const b = await submit(mobile, "python")
    for (const [viewer, other] of [
      [page, b],
      [mobile, a],
    ] as const) {
      expect((await viewer.request.get(other.url)).status()).toBe(404)
      const revisions = await viewer.request.get("/api/workshop/revisions")
      expect(revisions.ok()).toBe(true)
      expect(await revisions.text()).not.toContain(other.id)
      expect(
        (
          await viewer.request.post("/api/workshop/tests", {
            data: {
              revisionId: other.id,
              opponentId: "opponent:cautious",
              presetId: "smoke-v1",
            },
          })
        ).status(),
      ).toBe(400)
    }
    let polls = 0
    let launches = 0
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/workshop/tests"))
        launches++
    })
    await page.route("**/api/workshop/tests/*", (route) =>
      ++polls === 1 ? route.abort() : route.continue(),
    )
    await practice(page, false)
    expect(polls).toBeGreaterThan(1)
    expect(launches).toBe(1)
    const replay = page.url()
    await page.goBack()
    await expect(
      page.getByLabel("Strategy source", { exact: true }),
    ).toBeEditable({ timeout: 30000 })
    await expect(
      page.getByRole("link", { name: "Open replay", exact: true }),
    ).toHaveAttribute("href", new URL(replay).pathname + "?view=player")
    await practice(mobile, true)
    for (const [width, height] of [
      [1366, 768],
      [1440, 900],
      [375, 667],
      [390, 844],
    ] as const) {
      await mobile.setViewportSize({ width, height })
      await expectFullStart(mobile, "arena:standard-cross:v1")
      const fit = await mobile.evaluate(() => {
        const timeline = globalThis.document
          .querySelector(".replay-timeline")!
          .getBoundingClientRect()
        const board = globalThis.document
          .querySelector("canvas")!
          .getBoundingClientRect()
        const header = globalThis.window.document.querySelector(".site-header")!
        return (
          timeline.bottom -
          board.top +
          (globalThis.getComputedStyle(header).position === "sticky"
            ? header.getBoundingClientRect().height
            : 0)
        )
      })
      expect(fit).toBeLessThanOrEqual(height)
    }
    await page.goto("/competitions")
    await expect(picker).toHaveValue("rook")
    await picker.selectOption("fox")
    const name = "Cup " + randomUUID().slice(0, 8)
    await page.getByLabel("Competition name").fill(name)
    await page
      .getByRole("combobox", { name: "Arena", exact: true })
      .selectOption("arena:standard-cross:v1")
    await page.getByRole("button", { name: "Create and enter" }).click()
    await page.waitForURL(/competitions\?id=/)
    const room = page.url()
    await expect(page.getByText(/Waiting for 1 more/)).toBeVisible()
    const id = new URL(room).searchParams.get("id")
    const forged = await mobile.request.post("/api/local-competitions", {
      data: { action: "join", id, revision: a.id },
    })
    expect(forged.status()).toBe(409)
    await mobile.goto("/competitions")
    await mobile.getByRole("link", { name, exact: true }).click()
    await mobile
      .getByRole("combobox", { name: "Team sprite", exact: true })
      .selectOption("rook")
    await mobile.getByRole("button", { name: "Join competition" }).click()
    await expect(mobile.getByText(/4 Matches complete/)).toBeVisible({
      timeout: 30000,
    })
    await expect(
      page.getByRole("heading", { name: "Final standings" }),
    ).toBeVisible({ timeout: 480000 })
    await expect(mobile.getByRole("table")).toBeVisible({ timeout: 15000 })
    expect(await mobile.getByRole("table").textContent()).toBe(
      await page.getByRole("table").textContent(),
    )
    const response = await page.request.get("/api/local-competitions?id=" + id)
    const [event] = await response.json()
    expect(event.matches).toHaveLength(4)
    expect(
      event.players.map((p: { spriteName: string }) => p.spriteName),
    ).toEqual(["Fox", "Rook"])
    expect(
      (await (await page.request.get("/api/workshop/sprites")).json())
        .defaultId,
    ).toBe("rook")
    expect(
      new Set(
        event.matches.map(
          (m: { bottom: string; first: string }) => m.bottom + "/" + m.first,
        ),
      ).size,
    ).toBe(4)
    for (const handle of [host, guest]) {
      const wins = event.matches.filter(
        (m: { winner: string }) => m.winner === handle,
      ).length
      const draws = event.matches.filter(
        (m: { winner: string }) => !m.winner,
      ).length
      expect(event.standings).toContainEqual({
        handle,
        wins,
        draws,
        losses: 4 - wins - draws,
        points: 3 * wins + draws,
      })
    }
    for (const viewer of [page, mobile]) {
      expect(
        await viewer.evaluate(
          () =>
            window.document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true)
      await expect(
        viewer.getByRole("link", { name: "Replay", exact: true }),
      ).toHaveCount(4)
    }
    for (const [i, match] of event.matches.entries()) {
      const viewer = i % 2 ? mobile : page
      const result = await viewer.goto(
        "/matches/" + encodeURIComponent(match.id) + "/replay",
      )
      expect(result?.status()).toBe(200)
      await expectFullStart(viewer, "arena:standard-cross:v1")
      await expect(
        viewer.locator('[data-side="Blue"] svg[data-sprite]'),
      ).toHaveAttribute("data-sprite", match.bottom === host ? "fox" : "rook")
      await expect(
        viewer.getByRole("link", { name: "Back to competition" }),
      ).toHaveAttribute("href", "/competitions?id=" + id)
      await expect(
        viewer.getByText(
          `Blue · @${match.bottom} (A) / Orange · @${match.top} (B)`,
          { exact: true },
        ),
      ).toBeVisible()
      const html = await result!.text()
      for (const key of [
        a.secret,
        b.secret,
        "strategyMemory",
        "soldierMemory",
        "objectivePayload",
        "bytesBase64",
        "strategySource",
      ])
        expect(html).not.toContain(key)
    }
    await mobile.goto("/account")
    await mobile.getByRole("button", { name: "Sign out" }).click()
    await expect(
      mobile.getByRole("link", { name: "Sign in", exact: true }),
    ).toBeVisible()
    expect((await mobile.request.get(b.url)).status()).toBe(401)
    await mobile.goto(room)
    await expect(mobile.getByRole("table")).toBeVisible()
    if (process.env.COWARDS_REQUIRE_ACCOUNT === "1") {
      await mobile.goto("/workshop")
      await mobile.waitForURL(/auth\/sign-in/)
      expect(
        (await mobile.request.get("/api/workshop/revisions")).status(),
      ).toBe(401)
    } else {
      await mobile.goto("/auth/sign-in")
    }
    await mobile.getByLabel("Username", { exact: true }).fill(guest)
    await mobile.getByLabel("Password", { exact: true }).fill(password)
    await mobile.getByRole("button", { name: "Sign in", exact: true }).click()
    if (process.env.COWARDS_REQUIRE_ACCOUNT === "1") {
      await mobile.waitForURL(/\/workshop$/)
    } else {
      await mobile.waitForURL(/\/account$/)
      await mobile.goto("/workshop")
    }
    await mobile
      .getByRole("button", { name: "Load source", exact: true })
      .click()
    const editor = mobile.getByLabel("Strategy source", { exact: true })
    await expect(editor).toHaveAttribute("data-language", "python")
    await expect(editor).toHaveValue(new RegExp(b.secret))
    await expect(editor).toBeFocused()
  } finally {
    await mobile.close()
  }
})

test("Rust and Zig owners compile, reload and play saved revisions", async ({
  page,
}) => {
  test.setTimeout(720000)
  await register(page)
  for (const language of ["rust", "zig"]) {
    const revision = await submit(page, language)
    await page.reload()
    await page
      .locator(".workshop-test-panel")
      .getByRole("combobox", { name: "Revision", exact: true })
      .selectOption(revision.id)
    await practice(page, language === "rust")
  }
})

test("three owners play a Smoke round robin and a spectator can replay it", async ({
  page,
  browser,
}) => {
  test.setTimeout(900000)
  const second = await browser.newPage()
  const third = await browser.newPage()
  try {
    const handles = []
    for (const [player, language] of [
      [page, "rust"],
      [second, "zig"],
      [third, "python"],
    ] as const) {
      handles.push(await register(player))
      await submit(player, language)
    }
    await page.goto("/competitions")
    await page
      .getByLabel("Competition name")
      .fill("Round robin " + randomUUID().slice(0, 8))
    await page
      .getByRole("combobox", { name: "Players", exact: true })
      .selectOption("3")
    await page.getByRole("button", { name: "Create and enter" }).click()
    await page.waitForURL(/competitions\?id=/)
    const room = page.url()
    const endpoint = "/api/local-competitions" + new URL(room).search
    await second.goto(room)
    await second.getByRole("button", { name: "Join competition" }).click()
    await expect(page.getByText(/Waiting for 1 more/)).toBeVisible({
      timeout: 30000,
    })
    const [waiting] = await (await page.request.get(endpoint)).json()
    expect(waiting.matches).toBeNull()
    expect(waiting.standings).toBeNull()
    await third.goto(room)
    await third.getByRole("button", { name: "Join competition" }).click()
    await expect(
      page.getByRole("heading", { name: "Final standings" }),
    ).toBeVisible({ timeout: 720000 })
    const [event] = await (await page.request.get(endpoint)).json()
    expect(event.matches).toHaveLength(12)
    expect(event.standings).toHaveLength(3)
    for (const handle of handles) {
      for (const other of handles.filter((other) => other !== handle)) {
        for (const first of [handle, other]) {
          expect(event.matches).toContainEqual(
            expect.objectContaining({
              bottom: handle,
              top: other,
              first,
              status: "complete",
            }),
          )
        }
      }
      const played = event.matches.filter(
        (m: { bottom: string; top: string }) =>
          m.bottom === handle || m.top === handle,
      )
      const wins = played.filter(
        (m: { winner: string }) => m.winner === handle,
      ).length
      const draws = played.filter((m: { winner: string }) => !m.winner).length
      expect(event.standings).toContainEqual({
        handle,
        wins,
        draws,
        losses: 8 - wins - draws,
        points: 3 * wins + draws,
      })
    }
    await third.goto("/account")
    await third.getByRole("button", { name: "Sign out" }).click()
    await expect(
      third.getByRole("link", { name: "Sign in", exact: true }),
    ).toBeVisible()
    await third.goto(room)
    await expect(
      third.getByRole("link", { name: "Replay", exact: true }),
    ).toHaveCount(12)
    await third
      .getByRole("link", { name: "Replay", exact: true })
      .first()
      .click()
    await expectFullStart(third)
  } finally {
    await Promise.all([second.close(), third.close()])
  }
})

test("Workshop keeps edits protected and restores a working editor on Back", async ({
  page,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 390, height: 844 })
  await register(page)
  await page.goto("/workshop")
  const editor = page.getByLabel("Strategy source", { exact: true })
  await expect(editor).toBeEditable({ timeout: 30000 })
  await page
    .getByRole("navigation", { name: "Primary navigation" })
    .getByText("Account")
    .focus()
  await page.keyboard.press("Tab")
  await expect(page.getByRole("link", { name: "Skip to editor" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(editor).toBeFocused()
  const arena = page.getByRole("combobox", { name: "Arena", exact: true })
  await arena.selectOption("standard-v1")
  await page.getByRole("link", { name: "Learn", exact: true }).click()
  await page.waitForURL("**/learn")
  await page.goBack()
  await expect(editor).toBeEditable({ timeout: 30000 })
  await expect(arena).toHaveValue("standard-v1")
  await expect(
    page.getByRole("button", {
      name: /Save & run · Cautious \/ Standard Cross/,
    }),
  ).toBeVisible()
  await page
    .getByRole("combobox", { name: "Strategy language", exact: true })
    .selectOption("python")
  const original = await editor.inputValue()
  const wrap = page.getByRole("checkbox", { name: "Wrap lines" })
  await expect(wrap).toBeChecked()
  expect(await editor.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
    true,
  )
  await wrap.uncheck()
  await wrap.check()
  await expect(editor).toHaveValue(original)
  await editor.fill("def bad(\n")
  await page.getByLabel("Revision label").fill("Not saved")
  await expect(page.getByText("Unsaved changes")).toBeVisible()
  await page.getByRole("link", { name: "Setup", exact: true }).click()
  await page.getByRole("link", { name: "Practice", exact: true }).click()
  await page.goBack()
  await expect(page).toHaveURL(/#strategy-settings$/)
  await expect(editor).toHaveValue("def bad(\n")
  await expect(arena).toHaveValue("standard-v1")
  const dialog = page.waitForEvent("dialog")
  const leaving = page.getByRole("link", { name: "Learn", exact: true }).click()
  const warning = await dialog
  expect(warning.type()).toBe("beforeunload")
  await warning.dismiss()
  await leaving
  await expect(editor).toHaveValue("def bad(\n")
  await expect(page.getByLabel("Revision label")).toHaveValue("Not saved")
  await page.getByRole("button", { name: "Validate source" }).click()
  await page
    .getByRole("alert")
    .getByRole("button", { name: "Go to line 1" })
    .click()
  await expect(editor).toBeFocused()
  expect(
    await editor.evaluate((e) => (e as HTMLTextAreaElement).selectionStart),
  ).toBe("def bad(".indexOf("("))
})

test("a delayed room form preserves choices and the invitation survives sign-up and submission", async ({
  page,
  browser,
}) => {
  test.setTimeout(240000)
  await register(page)
  const selected = await submit(page, "typescript")
  await submit(page, "python")
  let resume!: () => void
  const gate = new Promise<void>((resolve) => {
    resume = resolve
  })
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await gate
    await route.continue()
  })
  try {
    await page.goto("/competitions", { waitUntil: "commit" })
    await expect(
      page.getByRole("heading", { name: "Competitions", exact: true }),
    ).toBeVisible({ timeout: 30000 })
    await expect(page.getByLabel("Your revision")).toHaveCount(0)
    await expect(
      page.getByRole("combobox", { name: "Players", exact: true }),
    ).toHaveCount(0)
  } finally {
    resume()
  }
  await page.getByLabel("Your revision").selectOption(selected.id)
  await page
    .getByRole("combobox", { name: "Players", exact: true })
    .selectOption("3")
  await page
    .getByLabel("Competition name")
    .fill("Invited " + randomUUID().slice(0, 8))
  await expect(
    page.getByText(/Private typescript.*3 players.*12 Matches/),
  ).toBeVisible()
  await page.getByRole("button", { name: "Create and enter" }).click()
  await page.waitForURL(/competitions\?id=/)
  await expect(
    page.getByRole("button", { name: "Copy room link" }),
  ).toBeVisible()
  const room = page.url()
  const guest = await browser.newPage()
  try {
    await guest.goto(room)
    await guest.getByRole("link", { name: "Sign in", exact: true }).click()
    await guest
      .getByRole("link", { name: "Create account", exact: true })
      .click()
    const name = "guest" + randomUUID().slice(0, 8)
    await guest.getByLabel("Username", { exact: true }).fill(name)
    const handle = guest.getByLabel("Public handle")
    await handle.fill("bad handle")
    await guest.getByLabel("Display name").fill(name)
    await guest
      .getByLabel("Password", { exact: true })
      .fill("Alpha1" + randomUUID())
    await guest.getByRole("button", { name: "Create account" }).click()
    await expect(handle).toBeFocused()
    await expect(handle).toHaveAttribute("aria-invalid", "true")
    await handle.fill(name)
    await handle.press("Enter")
    await guest.waitForURL(room)
    await guest
      .getByRole("link", { name: /Submit your first revision/ })
      .click()
    await submit(guest, "typescript", true)
    await guest
      .getByRole("link", { name: "Return to room", exact: true })
      .click()
    await guest.waitForURL(room)
    await expect(
      guest.getByRole("button", { name: "Join competition" }),
    ).toBeEnabled()
    const [event] = await (
      await guest.request.get("/api/local-competitions" + new URL(room).search)
    ).json()
    expect(event.capacity).toBe(3)
    expect(event.players.map((p: { language: string }) => p.language)).toEqual([
      "typescript",
    ])
  } finally {
    await guest.close()
  }
})

test("from prediction to a matched second Strategy, with private recovery", async ({
  page,
}) => {
  test.skip(
    process.env.COWARDS_REQUIRE_ACCOUNT !== "1",
    "Requires friends mode",
  )
  test.setTimeout(420000)
  page.setDefaultTimeout(45000)
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  let launches = 0
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/workshop/tests"))
      launches++
  })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/")
  await click("Blue blocks")
  await expect(page.getByText("A sideways Push", { exact: true })).toBeVisible()
  await click("↶ Rewind")
  await click("Blue slides left")
  await click("Next move →")
  await click("Orange")
  await click("Next move →")
  await click("No, Blue falls")
  await page.getByText("Watch the Match →").click()
  await expect(page).toHaveURL(/matches\/vanguard-trained\/replay$/)
  await expectFullStart(page)
  await click("Play highlights")
  await expect(page.getByText(/Highlight 1 \/ /)).toBeVisible()
  await click("Stop highlights")
  await click("First Push")
  await page.getByRole("link", { name: "Link to #264" }).click()
  await expect(page.getByRole("slider")).toHaveValue("264")
  await click("See before")
  await expect(page.getByRole("slider")).toHaveValue("263")
  await click("Show result")
  await page.goto("/matches/vanguard-trained/replay?sequence=999999")
  await expect(page.getByRole("slider")).toHaveValue("0")
  expect(launches).toBe(0)
  await page.getByText("Play this Strategy →").click()
  await page.getByRole("link", { name: "Create account", exact: true }).click()
  const name = "play" + randomUUID().slice(0, 8),
    password = "T4" + randomUUID()
  for (const id of ["username", "handle", "displayName", "password"])
    await page.locator("#" + id).fill(id === "password" ? password : name)
  await click("Create account")
  await page.waitForURL("**/workshop?starter=1")
  const editor = page.locator("#strategy-source")
  await expect(editor).toHaveValue(/"centerBias": 1/)
  await expect(
    page.getByRole("combobox", { name: "Order format", exact: true }),
  ).toHaveValue("json-v1")
  await expect(
    page.getByRole("combobox", { name: "Visibility", exact: true }),
  ).toHaveValue("clear-v1")
  const started = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await page
    .getByRole("button", { name: "Run Vanguard vs Reckless" })
    .dblclick()
  const response = await started
  expect(response.status()).toBe(201)
  const { matchIds } = await response.json()
  const latest = page.getByRole("link", { name: "Watch latest Match →" })
  await expect(latest).toBeVisible({ timeout: 180000 })
  expect(launches).toBe(1)
  await latest.click()
  await expectFullStart(page)
  await page.getByText("Final result", { exact: true }).click()
  await page.getByRole("link", { name: "Rematch", exact: true }).click()
  await expect(editor).toHaveValue(/"centerBias": 1/)
  await expect(
    page.getByRole("combobox", { name: "Order format", exact: true }),
  ).toHaveValue("json-v1")
  await expect(
    page.getByRole("combobox", { name: "Visibility", exact: true }),
  ).toHaveValue("clear-v1")
  await click("Change centerBias to 8")
  await expect(editor).toHaveValue(/"centerBias": 8/)
  await expect(page.getByText(/Encrypted draft saved/)).toBeVisible()
  await page.reload()
  await click("Recover draft")
  await expect(editor).toHaveValue(/"centerBias": 8/)
  await page.getByRole("button", { name: /Save & run · Reckless/ }).click()
  await expect(
    page.getByRole("button", { name: "Compare revisions", exact: true }),
  ).toBeVisible({ timeout: 180000 })
  expect(launches).toBe(2)
  await click("Compare revisions")
  await expect(page.getByText(/First different Soldier/)).toBeVisible({
    timeout: 30000,
  })
  await expect(page.getByText("Blue caught at #149")).toHaveCount(2)
  await expect(
    page.getByText(/First different Soldier or Action at Blue choice 37/),
  ).toBeVisible()
  await expect(page.getByText(/bottom-soldier-6 at \(7, 11\)/)).toBeVisible()
  await expect(page.getByText(/bottom-soldier-5 at \(6, 11\)/)).toBeVisible()
  await expect(page.getByLabel("Recorded perception")).toHaveCount(2)
  await expect(page.getByText(/Source diff/).first()).toBeVisible()
  expect(
    await page.evaluate(() => window.document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
  await page.setViewportSize({ width: 1440, height: 900 })
  const endpoint =
    "/api/workshop/inspect?match=" + encodeURIComponent(matchIds[0])
  const result = await page.request.get(endpoint)
  expect(result.ok()).toBe(true)
  expect(result.headers()["cache-control"]).toContain("no-store")
  expect(await result.text()).not.toMatch(
    /strategyMemory|soldierMemory|objectivePayload|strategySource/,
  )
  await editor.focus()
  await page.keyboard.press("Control+Space")
  await page.getByLabel("Filter API completions").fill("mySoldiers")
  await page.keyboard.press("Enter")
  await expect(editor).toBeFocused()
  const marker = "draft-" + randomUUID()
  await editor.fill(marker)
  await expect(page.getByText(/Encrypted draft saved/)).toBeVisible()
  expect(
    await page.evaluate(() => JSON.stringify(window.localStorage)),
  ).not.toContain(marker)
  const other = await page.context().newPage()
  await other.goto("/account")
  await other.getByRole("button", { name: "Sign out" }).click()
  await other.waitForSelector('a[href="/auth/sign-in"]')
  await other.close()
  await page.bringToFront()
  await page.waitForURL("**/auth/sign-in*")
  await expect(editor).toHaveCount(0)
  expect((await page.request.get(endpoint)).status()).toBe(404)
  await register(page)
  await page.goto("/workshop")
  await expect(editor).toBeEditable()
  await expect(page.getByText("Recover draft")).toHaveCount(0)
  expect(await editor.inputValue()).not.toContain(marker)
  expect((await page.request.get(endpoint)).status()).toBe(404)
  expect(
    (
      await page.request.post("/api/workshop/revisions", {
        headers: { "x-workshop-account": name },
        data: { source: marker },
      })
    ).status(),
  ).toBe(401)
})

test("Structured orders survive editing, private recovery, practice and a matching exhibition", async ({
  page,
  browser,
}) => {
  test.setTimeout(1200000)
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    await register(page)
    await register(phone)
    await phone.goto("/workshop?starter=classic")
    const old = await submit(phone, "typescript", true)
    await page.goto("/workshop")
    const format = page.getByRole("combobox", {
      name: "Order format",
      exact: true,
    })
    await expect(format).toHaveValue("structured-v1")
    await expect(
      page.getByRole("combobox", { name: "Visibility", exact: true }),
    ).toHaveValue("stone-cover-v1")
    const editor = page.getByLabel("Strategy source", { exact: true })
    const example = await editor.inputValue()
    expect(example).toContain("targetX")
    await editor.fill(example.replace("signal: 1", "signal: 16"))
    await page.getByRole("button", { name: "Validate source" }).click()
    await expect(
      page.getByText(/Smoke opening rejected.*signal/).first(),
    ).toBeVisible({ timeout: 60000 })
    await expect(
      page.getByRole("button", { name: "Submit revision" }),
    ).toBeDisabled()
    await expect(page.getByText(/Encrypted draft saved/)).toBeVisible()
    await page.reload()
    await page.getByRole("button", { name: "Recover draft" }).click()
    await expect(format).toHaveValue("structured-v1")
    await editor.fill(example)
    const blue = await submit(page, "typescript", true)
    expect(blue.id).toContain(":structured-v1:")
    await practice(page, true)
    await page.goto("/competitions")
    await page
      .getByLabel("Competition name")
      .fill("Scout " + randomUUID().slice(0, 8))
    await page.getByRole("button", { name: "Create and enter" }).click()
    await page.waitForURL(/competitions\?id=/)
    const room = page.url()
    const id = new URL(room).searchParams.get("id")
    await phone.goto(room)
    const join = phone.getByRole("button", { name: "Join competition" })
    await expect(join).toBeDisabled()
    await expect(phone.getByText(/Choose a Structured orders/)).toBeVisible()
    expect(
      (
        await phone.request.post("/api/local-competitions", {
          data: { action: "join", id, revision: old.id },
        })
      ).status(),
    ).toBe(409)
    await phone.goto("/workshop")
    const orange = await submit(phone, "python", true)
    expect(orange.id).toContain(":structured-v1:")
    await expect(
      phone.getByRole("combobox", { name: "Order format", exact: true }),
    ).toHaveValue("structured-v1")
    await practice(phone, false)
    await phone.goto(room)
    await phone.getByLabel("Your revision").selectOption(orange.id)
    await join.click()
    await expect(
      page.getByRole("heading", { name: "Final standings" }),
    ).toBeVisible({ timeout: 850000 })
    const [event] = await (
      await page.request.get("/api/local-competitions?id=" + id)
    ).json()
    expect(event.orderContract).toBe("structured-v1")
    expect(event.visibility).toBe("stone-cover-v1")
    expect(event.matches).toHaveLength(4)
    await page
      .getByRole("link", { name: "Replay", exact: true })
      .first()
      .click()
    await expectFullStart(page)
    const html = await page.content()
    for (const secret of [
      blue.secret,
      orange.secret,
      "targetX",
      "objectivePayload",
      "soldierMemory",
      "strategyMemory",
    ])
      expect(html).not.toContain(secret)
  } finally {
    await phone.close()
  }
})

test("Full cover keeps the actual board and recorded sight together for the owner alone", async ({
  page,
  browser,
}) => {
  test.setTimeout(360000)
  await register(page)
  await page.goto("/workshop")
  const sight = page.getByRole("combobox", { name: "Visibility", exact: true })
  await expect(sight).toHaveValue("stone-cover-v1")
  await sight.selectOption("full-cover-v1")
  await page.getByText(/Orders and sight/).click()
  page.once("dialog", (d) => d.accept())
  await page.getByRole("button", { name: /Load Peek/ }).click()
  const blue = await submit(page, "typescript", true)
  expect(blue.id).toContain(":structured-v1:full-cover-v1:")
  await practice(page, true)
  const id = decodeURIComponent(new URL(page.url()).pathname.split("/")[2]!)
  expect(await page.content()).not.toMatch(
    /awarenessGrid|UNKNOWN|objectivePayload|soldierMemory|strategyMemory/,
  )
  const endpoint = "/api/workshop/inspect?match=" + encodeURIComponent(id)
  const other = await browser.newPage()
  try {
    expect((await other.request.get(endpoint)).status()).toBe(404)
    await register(other)
    expect((await other.request.get(endpoint)).status()).toBe(404)
    expect((await other.request.get(blue.url)).ok()).toBe(false)
  } finally {
    await other.close()
  }
  const response = await page.request.get(endpoint)
  expect(response.ok()).toBe(true)
  const review = await response.json()
  expect(review.actions[0].board.soldiers).toHaveLength(16)
  expect(review.actions[0].cells[14]).toMatchObject({ contents: "UNKNOWN" })
  expect(review.actions[0].cells[14]).not.toHaveProperty("facing")
  await page.goto("/workshop")
  await page.getByRole("button", { name: "Inspect my decisions" }).click()
  const actual = page.getByLabel("Actual board", { exact: true })
  const seen = page.getByLabel("Recorded perception")
  await expect(seen.locator("span")).toHaveCount(25)
  await expect(actual.locator("span").nth(14)).toHaveAttribute(
    "data-unit",
    "FRIENDLY",
  )
  await expect(seen.locator("span").nth(14)).toHaveText("?")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: "Next obscured view" }).click()
  await expect(actual).toBeVisible()
  await expect(seen).toBeVisible()
  expect(
    await page.evaluate(() => window.document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
  const before = page.getByRole("link", { name: /Before #/ }).first()
  const sequence = Number((await before.innerText()).split("#")[1])
  const move = review.actions.find(
    (action: { sequence: number }) => action.sequence === sequence,
  )
  expect(move).toBeDefined()
  await before.click()
  await expect(page).toHaveURL(
    (url) =>
      decodeURIComponent(url.pathname) === "/matches/" + id + "/replay" &&
      url.searchParams.get("view") === "program" &&
      url.searchParams.get("soldier") === move.soldier &&
      url.searchParams.get("sequence") === String(sequence - 1),
  )
})

test("Scout takes a new route after an owner inspects the shadow and edits the signal", async ({
  page,
  browser,
}) => {
  test.setTimeout(420000)
  page.setDefaultTimeout(45000)
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const editor = page.locator("#strategy-source")
  const orders = page.getByRole("combobox", {
    name: "Order format",
    exact: true,
  })
  const sight = page.getByRole("combobox", { name: "Visibility", exact: true })
  await page.goto("/learn")
  await page.getByRole("link", { name: "Run Scout vs Cautious" }).click()
  await page.getByRole("link", { name: "Create account", exact: true }).click()
  const name = "scout" + randomUUID().slice(0, 8)
  for (const id of ["username", "handle", "displayName", "password"])
    await page
      .locator("#" + id)
      .fill(id === "password" ? "A1" + randomUUID() : name)
  await button("Create account").click()
  await page.waitForURL("**/workshop?starter=new")
  await expect(editor).toHaveValue(/signal: 1/)
  await expect(orders).toHaveValue("structured-v1")
  await expect(sight).toHaveValue("stone-cover-v1")
  const original = await editor.inputValue()
  const launched = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await button("Run Scout vs Cautious").click()
  const response = await launched
  const id = response.request().postDataJSON().revisionId
  expect(id).toContain(":structured-v1:stone-cover-v1:")
  const { matchIds, matchSetId, opponentRevisionId } = await response.json()
  expect(opponentRevisionId).toMatch(
    /^strategy-revision:structured-v1:stone-cover-v1:[0-9a-f]{64}$/,
  )
  const statusUrl = "/api/workshop/tests/" + encodeURIComponent(matchSetId)
  const watch = page.getByRole("link", { name: "Watch latest Match →" })
  await expect(watch).toBeVisible({ timeout: 180000 })
  const status = await page.request.get(statusUrl)
  expect(await status.json()).toMatchObject({
    status: "complete",
    opponentRevisionId,
  })
  await watch.click()
  await expectFullStart(page, "arena:standard-cross:v1")
  await expect(button("Play highlights")).toBeVisible()
  await button("Classic").click()
  await expectFullStart(page, "arena:standard-cross:v1")
  await button("Arcade").click()
  await expect(page.locator(".replay-header")).toContainText(
    "Structured orders · Stone cover",
  )
  expect(await page.content()).not.toMatch(
    /UNKNOWN|awarenessGrid|targetX|objectivePayload|soldierMemory|strategyMemory/,
  )
  await page.getByText("Final result", { exact: true }).click()
  await page.getByRole("link", { name: "Edit Strategy", exact: true }).click()
  await expect(
    page
      .locator(".workshop-test-panel")
      .getByRole("combobox", { name: "Revision", exact: true }),
  ).toHaveValue(id)
  await button("Inspect my decisions").click()
  const choices = page.getByRole("combobox", { name: "Blue choice" })
  await expect(choices).toHaveValue("7")
  const seen = page.getByLabel("Recorded perception")
  await expect(seen.locator('span[data-shadow="true"]')).toHaveCount(3)
  await expect(seen.locator("span").nth(3)).toHaveText("?")
  await expect(
    page.getByLabel("Actual board", { exact: true }).locator("span").nth(3),
  ).toHaveText("#")
  await button("Next choice").click()
  await expect(choices).toHaveValue("8")
  await expect(seen.locator("span").nth(2)).toHaveText("#")
  const other = await browser.newPage()
  try {
    await register(other)
    expect((await other.request.get(statusUrl)).status()).toBe(404)
    expect(
      (
        await other.request.get(
          "/api/workshop/inspect?match=" + encodeURIComponent(matchIds[0]),
        )
      ).status(),
    ).toBe(404)
  } finally {
    await other.close()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("link", { name: "Back to editor" }).click()
  await expect(page.locator("#draft-editor")).toBeFocused()
  await button("Change signal to 2").click()
  await expect(editor).toHaveValue(original.replace("signal: 1", "signal: 2"))
  await expect(editor).toBeFocused()
  const run = page.getByRole("button", { name: /Save & run · Cautious/ })
  await expect(run).toBeInViewport({ ratio: 1 })
  await page.keyboard.press("Tab")
  await expect(run).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(button("Compare revisions")).toBeInViewport({
    ratio: 1,
    timeout: 180000,
  })
  await button("Compare revisions").click()
  const summary = page.getByRole("group", { name: "Recorded Actions" })
  await expect(summary).toContainText(
    /Earlier revision.*MOVE RIGHT.*Selected revision.*TURN UP/,
    { timeout: 30000 },
  )
  await expect(summary).toBeInViewport({ ratio: 1, timeout: 30000 })
  await expect(
    page.getByText(/First different Soldier or Action at Blue choice 8/),
  ).toBeVisible()
  await expect(page.getByText("MOVE RIGHT", { exact: true })).toBeVisible()
  await expect(page.getByText("TURN UP", { exact: true })).toBeVisible()
  await expect(seen).toHaveCount(2)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(
    await page.evaluate(() => window.document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
  await button("Compare private diagnostics").click()
  const diagnostics = page.getByRole("region", { name: "Private diagnostics" })
  await expect(diagnostics).toContainText("My decision · objective", {
    timeout: 30000,
  })
  await expect(diagnostics).toContainText("Public board ·")
  await expect(
    diagnostics.getByRole("link", { name: /Earlier #/ }),
  ).toHaveCount(2)
  expect(
    await page.evaluate(() => window.document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
  // A stale or inconsistent earlier record must leave the new run inspectable.
  await page.route("**/api/workshop/inspect?*", async (route) => {
    if (
      new URL(route.request().url()).searchParams.get("match") !== matchIds[0]
    )
      return route.continue()
    const response = await route.fetch()
    const review = await response.json()
    await route.fulfill({ json: { ...review, opponentRevision: "unverified" } })
  })
  await page.goto("/workshop")
  await button("Compare revisions").click()
  await expect(page.getByText(/recorded Match conditions differ/)).toBeVisible()
  await expect(seen).toHaveCount(1)
  const sourceURL =
    "/api/account/revisions/" + encodeURIComponent(id) + "/source"
  expect(await (await page.request.get(sourceURL)).text()).toBe(original)
  await watch.click()
  await expectFullStart(page, "arena:standard-cross:v1")
})

test("porting a legacy copy preserves source, rejects stale checks and protects edits", async ({
  page,
}) => {
  test.setTimeout(180000)
  await register(page)
  await page.goto("/workshop?starter=classic")
  const saved = await submit(page, "typescript", true)
  expect(saved.id).not.toMatch(/structured-v1|cover-v1/)
  const editor = page.locator("#strategy-source")
  const original = await editor.inputValue()
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const orders = page.getByRole("combobox", {
    name: "Order format",
    exact: true,
  })
  const sight = page.getByRole("combobox", { name: "Visibility", exact: true })
  await page.goto("/workshop")
  await button("Load source").click()
  await expect(editor).toHaveValue(original)
  await expect(orders).toHaveValue("json-v1")
  await expect(sight).toHaveValue("clear-v1")
  await button("Validate source").click()
  await expect(button("Submit revision")).toBeEnabled({ timeout: 60000 })
  await button("Keep code and switch to Structured orders").click()
  await expect(button("Submit revision")).toBeDisabled()
  await expect(editor).toHaveValue(original)
  await sight.selectOption("stone-cover-v1")
  await expect(editor).toHaveValue(original)
  const name = "Ported copy"
  await page.getByLabel("Revision label").fill(name)
  page.once("dialog", (d) => d.dismiss())
  await orders.selectOption("json-v1")
  await expect(orders).toHaveValue("structured-v1")
  await expect(editor).toHaveValue(original)
  await expect(page.getByLabel("Revision label")).toHaveValue(name)
  const ported = await submit(page, "typescript", true)
  expect(ported.id).toContain(":structured-v1:stone-cover-v1:")
  expect(await (await page.request.get(saved.url)).text()).toBe(original)
  await sight.selectOption("full-cover-v1")
  page.once("dialog", (d) => d.accept())
  await page.getByRole("button", { name: /New Scout/ }).click()
  await expect(editor).toHaveValue(/signal: 1/)
  await expect(sight).toHaveValue("stone-cover-v1")
  await expect(button("Submit revision")).toBeDisabled()
})

test("public Arcade exchanges stay in sync with Classic, manual seeks and motion settings", async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto("/matches/vanguard/replay")
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const slider = page.getByRole("slider")
  const canvas = page.getByLabel("Replay board canvas")
  const caption = page.locator("[data-caption]")
  const motion = page.getByLabel("Motion", { exact: true })
  await expectFullStart(page)
  await expect(button("Arcade")).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator(".replay-score")).toContainText("Vanguard Pressure")
  await expect(page.getByText("Blue wins", { exact: true })).not.toBeVisible()
  await button("Classic").click()
  await expectFullStart(page)
  // With the automatic Pixi ticker disabled a settled compiled board has
  // no frame loop. Development tooling can schedule unrelated frames.
  if (process.env.COWARDS_LOCAL_SERVE === "1") {
    await expect(canvas).toHaveAttribute("data-animating", "false")
    const requests = await page.evaluate(async () => {
      const original = window.requestAnimationFrame
      let count = 0
      window.requestAnimationFrame = (fn) => {
        count++
        return original.call(window, fn)
      }
      try {
        await new Promise((resolve) => window.setTimeout(resolve, 350))
        return count
      } finally {
        window.requestAnimationFrame = original
      }
    })
    expect(requests).toBeLessThan(3)
  }
  await page.emulateMedia({ reducedMotion: "reduce" })
  await button("First Push").click()
  await button("See before").click()
  await expect(slider).toHaveValue("475")
  await expect(caption).not.toContainText("STONE")
  await button("Arcade").click()
  await expect(slider).toHaveValue("475")
  await button("Show result").click()
  await expect(canvas).toHaveAttribute("data-animating", "false")
  await button("Rewind exchange").click()
  await expect(slider).toHaveValue("471")
  await expect(slider).toHaveValue("475")
  await expect(slider).toHaveValue("478", { timeout: 12000 })
  await expect(caption).toContainText("together")
  await expect(page.locator(".replay-score strong")).toHaveText(["5", "5"])
  await button("Step back").click()
  await expect(button("Play highlights")).toBeVisible()
  await expect(slider).toHaveValue("477")
  await motion.selectOption("On")
  await button("Step forward").click()
  await expect(canvas).toHaveAttribute("data-animating", "true", {
    timeout: 1500,
  })
  await button("Step back").click()
  await expect(canvas).toHaveAttribute("data-animating", "false")
  await button("Play highlights").click()
  await expect(caption).toContainText("Highlight 1 /")
  await slider.press("Home")
  await expect(slider).toHaveValue("0")
  await expect(button("Play highlights")).toBeVisible()
  await page.getByLabel("Replay speed").selectOption("0.5")
  await button("Play replay").click()
  await button("Classic").click()
  await button("Pause replay").click()
  await expect(page.getByLabel("Replay speed")).toHaveValue("0.5")
  await expect(button("Play replay")).toBeVisible()
  await page.goto("/matches/vanguard/replay?sequence=478")
  await expect(slider).toHaveValue("478")
  await expect(caption).toContainText("together")
  await expect(button("Classic")).toHaveAttribute("aria-pressed", "true")
  await expect(motion).toHaveValue("On")
  await expect(canvas).toHaveAttribute("data-animating", "false")
  expect(await page.content()).not.toMatch(
    /awarenessGrid|objectivePayload|soldierMemory|strategyMemory|strategySource/,
  )
})

test("Soldier training appends editable code or loads a solo opponent without changing settings", async ({
  page,
}) => {
  test.setTimeout(300000)
  await register(page)
  await page.goto("/workshop")
  const editor = page.locator("#strategy-source")
  const before = await editor.inputValue()
  await page.getByText("Soldier training · TypeScript").click()
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  await button("Append trainedStep").click()
  expect((await editor.inputValue()).startsWith(before + "\n\n")).toBe(true)
  await expect(button("Helper included")).toBeDisabled()
  page.once("dialog", (d) => d.dismiss())
  await button("Load Cautious").click()
  expect((await editor.inputValue()).startsWith(before)).toBe(true)
  page.once("dialog", (d) => d.accept())
  await button("Load Cautious").click()
  await expect(editor).toHaveValue(/"pressure": -5/)
  await button("Load Reckless").click()
  await expect(editor).toHaveValue(/"pressure": 6/)
  await expect(
    page.getByRole("combobox", { name: "Order format", exact: true }),
  ).toHaveValue("structured-v1")
  await expect(
    page.getByRole("combobox", { name: "Visibility", exact: true }),
  ).toHaveValue("stone-cover-v1")
  await editor.fill(
    (await editor.inputValue()).replace('"pressure": 6', '"pressure": 5'),
  )
  await button("Save & run · Cautious / Standard Cross").click()
  const replay = page.getByRole("link", { name: "Watch latest Match →" })
  await expect(replay).toBeVisible({ timeout: 180000 })
  await replay.click()
  await expectFullStart(page, "arena:standard-cross:v1")
  expect(await page.content()).not.toMatch(
    /trainedStep|awarenessGrid|soldierMemory|strategyMemory|objectivePayload/,
  )
})

test("coach two private revisions from a public event and restore the lineup", async ({
  page,
  browser,
}) => {
  test.setTimeout(420000)
  const handle = await register(page)
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const state = async () =>
    (await page.request.get("/api/workshop/coach")).json()
  const fits = async () =>
    expect(
      await page.evaluate(
        () => window.document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true)
  const save = button("Validate & save candidate")
  const play = button("Run candidate from this start")
  const changed = page.getByText(/First different Soldier or Action/)
  const team = "Herons " + randomUUID().slice(0, 6)
  await page.goto("/workshop")
  await page.getByText("Coach your team →").click()
  await page.getByLabel("Team name").fill(team)
  await page.getByLabel("Tactical philosophy").fill("Keep an escape route")
  await page.getByLabel("Starting lineup").selectOption("template:reckless")
  await button("Create team").click()
  await expect(button("Play baseline")).toBeEnabled({ timeout: 60000 })
  const original = (await state()).notebook.current
  await button("Play baseline").click()
  await expect(page.getByLabel("Public event")).toBeVisible({ timeout: 140000 })
  await fits()
  const replay = await page
    .getByRole("link", { name: "Watch from start ↗" })
    .getAttribute("href")
  await page.goto(replay!)
  await expectFullStart(page, "arena:standard-cross:v1")
  expect(await page.content()).not.toMatch(
    /trainedStep|awarenessGrid|soldierMemory|strategyMemory|objectivePayload/,
  )
  expect(await page.content()).not.toContain(team)
  const moment = new URL(replay!, page.url())
  moment.searchParams.set("sequence", "581")
  await page.goto(moment.href)
  await page.getByRole("link", { name: "Coach this moment" }).click()
  await expect(page.getByLabel("Public event")).toBeVisible({ timeout: 30000 })
  const sequence = new URL(page.url()).searchParams.get("sequence")
  expect(sequence).toBe("581")
  await expect(page.getByLabel("Public event")).toHaveValue(sequence!)
  await page
    .getByLabel("What should we try?")
    .fill("Avoid close contact to guard our rear")
  await button("Save coaching moment").click()
  const tactic = page.getByRole("button", { name: /Give contact more space/ })
  await tactic.click()
  await page.getByText(/Source diff ·/).click()
  await expect(page.getByText(/pressure.*-5/).last()).toBeVisible()
  await save.click()
  await play.click()
  await expect(changed).toContainText("Blue choice 49", { timeout: 140000 })
  await button("Compare private diagnostics").click()
  const comparison = page.getByRole("region", { name: "Private diagnostics" })
  await expect(comparison).toContainText("Matched opening", { timeout: 30000 })
  await expect(comparison).toContainText("Public board · position changed")
  await button("Hide diagnostics").click()
  await expect(
    page.getByRole("article").filter({ hasText: "Watch current" }),
  ).toContainText("#581")
  await expect(
    page.getByRole("article").filter({ hasText: "Watch candidate" }),
  ).toContainText("#645")
  await expect(
    page.getByText("Blue caught from behind · 7", { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText("Blue caught from behind · 6", { exact: true }),
  ).toBeVisible()
  expect((await state()).notebook.current).toBe(original)
  await fits()
  await page
    .getByLabel("Reason (optional)")
    .fill("I still prefer the early threat")
  await button("Keep current").click()
  await expect(page.getByText("I still prefer the early threat")).toBeVisible({
    timeout: 30000,
  })
  await page.reload()
  await expect(page.getByText("I still prefer the early threat")).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByText("Work with an outside agent").click()
  const preview = page.getByLabel("Coaching brief")
  const publicBrief = await preview.inputValue()
  // Only the static API guide should name the private memory fields.
  expect(publicBrief).toContain(memoryGuide)
  expect(publicBrief.replace(memoryGuide, "")).not.toMatch(
    /trainedStep|objectivePayload|strategyMemory|soldierMemory|awarenessGrid|password|startingSide/i,
  )
  await page.getByLabel("Include my saved source").check()
  const code = (await preview.inputValue()).split("My saved source\n\n")[1]!
  expect(code).toContain("trainedStep")
  await page.getByLabel("Include my saved source").uncheck()
  await page.getByText(/Paste a proposed revision/).click()
  const paste = page.getByLabel("Proposed source")
  await paste.fill("export default {")
  await save.click()
  await expect(page.locator("main [role=alert]")).toContainText("validate", {
    timeout: 45000,
  })
  expect((await state()).notebook.candidate).toBeNull()
  const proposal = code.replace('"pressure": 6', '"pressure": -6')
  await paste.fill(proposal)
  await expect(page.getByText(/Encrypted draft saved/)).toBeVisible()
  await fits()
  const beforeEdit = await state()
  const stale = await page.context().newPage()
  await stale.goto("/workshop/coach")
  await stale.getByText("Edit team details").click()
  await stale.getByRole("button", { name: "Save team details" }).click()
  await expect(stale.getByText("Team updated.")).toBeVisible()
  await stale.close()
  const conflict = await page.request.post("/api/workshop/coach", {
    headers: { "x-workshop-account": handle },
    data: {
      action: "profile",
      version: beforeEdit.version,
      name: "Outdated",
      philosophy: "Wait",
    },
  })
  expect(conflict.status()).toBe(409)
  await save.click()
  await expect(page.locator("main [role=alert]")).toContainText("changed")
  await expect(paste).toHaveValue(proposal)
  page.once("dialog", (d) => d.accept())
  await page.reload()
  await expect(page.getByLabel("Older proposal")).toHaveValue(proposal)
  page.once("dialog", (d) => d.accept())
  await button("Discard saved proposal").click()
  await paste.fill(proposal)
  await save.click()
  await play.click()
  await expect(changed).toBeVisible({ timeout: 140000 })
  await fits()
  const candidate = (await state()).notebook.candidate
  await page.getByLabel("Reason (optional)").fill("Try this spacing")
  await button("Field candidate").click()
  await expect(page.getByText("Try this spacing")).toBeVisible()
  await page.reload()
  expect((await state()).notebook.current).toBe(candidate)
  await page
    .getByRole("button", { name: /Restore Reckless/ })
    .first()
    .click()
  await expect(page.getByText("Decision saved.")).toBeVisible()
  const final = await state()
  expect(final.notebook.current).toBe(original)
  await page.getByText("Review room entry →").click()
  await expect(page.getByLabel("Your revision")).toHaveValue(original)
  await expect(button("Create and enter")).toBeVisible()
  const other = await browser.newPage()
  try {
    const who = await register(other)
    const id = final.notebook.history[1].note.opening.id
    const match = encodeURIComponent(id)
    expect(
      (await other.request.get("/api/workshop/coach?match=" + match)).status(),
    ).toBe(404)
    expect(
      (
        await other.request.get("/api/workshop/inspect?match=" + match)
      ).status(),
    ).toBe(404)
    await expect(
      (await other.request.get("/api/workshop/coach")).text(),
    ).resolves.not.toContain(team)
    expect(
      (
        await other.request.post("/api/workshop/coach", {
          headers: { "x-workshop-account": who },
          data: {
            action: "profile",
            version: 0,
            name: "Other",
            philosophy: "Push",
            revision: original,
          },
        })
      ).status(),
    ).toBe(404)
    expect(who).not.toEqual(handle)
  } finally {
    await other.close()
  }
})

test("guest keyboard lesson and Arcade navigation stay readable", async ({
  page,
}) => {
  await page.goto("/")
  const answer = page.getByRole("button", { name: "Blue slides left" })
  await answer.press("Enter")
  await expect(
    page.getByRole("heading", { name: /A sideways Push/ }),
  ).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(page.getByRole("button", { name: /Rewind/ })).toBeFocused()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("heading", { name: /Same start/ })).toBeFocused()
  await page.goto("/matches/vanguard-trained/replay")
  await expectFullStart(page)
  const link = page
    .getByRole("navigation")
    .getByRole("link", { name: "Account" })
  await link.hover()
  await expect(link).toHaveCSS("background-color", "rgb(41, 41, 71)")
})

test("Workshop registration returns to the editor and long handles fit Account", async ({
  page,
}) => {
  test.skip(
    process.env.COWARDS_REQUIRE_ACCOUNT !== "1",
    "Requires friends mode",
  )
  await page.setViewportSize({ width: 320, height: 844 })
  await page.goto("/workshop")
  await page.getByRole("link", { name: "Create account", exact: true }).click()
  const submit = page.getByRole("button", { name: "Create account" })
  const password = page.getByLabel("Password", { exact: true })
  await expect(password).toHaveAccessibleDescription(/12 bytes/)
  await submit.click()
  await expect(page.getByLabel("Username", { exact: true })).toBeFocused()
  const name = randomUUID().replaceAll("-", "")
  for (const id of ["username", "handle", "displayName"])
    await page.locator("#" + id).fill(name)
  await password.fill("Alpha1" + randomUUID())
  await submit.click()
  await expect(
    page.getByLabel("Strategy source", { exact: true }),
  ).toBeEditable({ timeout: 20000 })
  await page.goto("/account")
  await expect(page.getByRole("heading", { name: "@" + name })).toBeVisible()
  expect(
    await page.evaluate(() => window.document.documentElement.scrollWidth),
  ).toBe(320)
})

test("competition list pauses hidden reads and refreshes once on return", async ({
  page,
}) => {
  await page.clock.install()
  let reads = 0
  await page.route("**/api/local-competitions", async (route) => {
    reads++
    await route.fulfill({ json: [] })
  })
  await page.goto("/competitions")
  await expect(page.getByText(/No competitions yet/)).toBeVisible()
  const initial = reads
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(window.document, "hidden", {
        configurable: true,
        value,
      })
      window.document.dispatchEvent(new window.Event("visibilitychange"))
    }, hidden)
  await hide(true)
  await page.clock.fastForward(13000)
  expect(reads).toBe(initial)
  await hide(false)
  await expect.poll(() => reads).toBe(initial + 1)
})

test("compact local navigation and Workshop shortcuts keep destinations reachable", async ({
  page,
}) => {
  test.skip(
    process.env.COWARDS_REQUIRE_ACCOUNT !== "1",
    "Requires friends mode",
  )
  test.setTimeout(90000)
  const nav = page.getByRole("navigation", { name: "Primary navigation" })
  const links = nav.getByRole("link")
  const destinations = ["Home", "Competitions", "Learn", "Workshop", "Account"]
  await page.goto("/")
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(links).toHaveText(destinations)
    expect(
      (await page.getByRole("banner").boundingBox())!.height,
    ).toBeLessThanOrEqual(96)
    const boxes = await links.evaluateAll((items) =>
      items.map((x) => x.getBoundingClientRect().toJSON()),
    )
    for (const box of boxes) {
      expect(box.y).toBe(boxes[0].y)
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
      expect(box.right).toBeLessThanOrEqual(width)
    }
  }
  await page.locator(".site-brand").focus()
  for (const name of destinations) {
    await page.keyboard.press("Tab")
    await expect(nav.getByRole("link", { name })).toBeFocused()
  }
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/account$/)
  await register(page)
  await nav.getByRole("link", { name: "Workshop" }).click()
  const editor = page.getByLabel("Strategy source", { exact: true })
  await expect(editor).toBeEditable()
  await expect(
    page.getByRole("heading", { name: "Editor", exact: true }),
  ).toBeInViewport()
  await expect(
    page.getByRole("link", { name: "Code", exact: true }),
  ).toBeInViewport()
  // Measure the editing and practice area independently of the first Match preview.
  expect(
    await editor.evaluate(
      (source) =>
        window.document.documentElement.scrollHeight -
        (source.getBoundingClientRect().top + window.scrollY),
    ),
  ).toBeLessThan(2800)
  const rules = page.getByText("Author v1 inputs and Advance rules")
  await rules.click()
  await expect(page.getByText(/With author-v1, the Commander/)).toBeVisible()
  await rules.click()
  for (const [link, id] of [
    ["Code", "strategy-source"],
    ["Setup", "strategy-settings"],
    ["Practice", "practice-match"],
  ] as const) {
    await page.getByRole("link", { name: link, exact: true }).click()
    await expect(page.locator("#" + id)).toBeFocused()
    await expect(page.locator("#" + id)).toBeInViewport()
  }
  await expect(nav.getByRole("link", { name: "Learn" })).toHaveAttribute(
    "href",
    "/learn",
  )
  await nav.getByRole("link", { name: "Competitions" }).click()
  await expect(page).toHaveURL(/\/competitions$/)
  await nav.getByRole("link", { name: "Home" }).click()
  await expect(page).toHaveURL(/\/$/)
})

test("the private Activation separates explicit and filled orders in an Orange mirror", async ({
  page,
  browser,
}) => {
  test.setTimeout(260000)
  await register(page)
  await page.goto("/workshop")
  await page.getByLabel("Strategy source", { exact: true })
    .fill(`export default {
    selectActivations(input) {
      const active = input.mySoldiers.filter(s => s.status === "ACTIVE")
      const soldierId = active[active.length - 1].id
      return { activationOrders: [input.roundNumber === 1 ?
        { soldierId, objective: {targetX:5, targetY:5, signal:0} } : { soldierId }],
        strategyMemory: "selection-private-" + input.mySoldiers[0].id + "-" + input.startingSide }
    },
    soldierBrain(input) {
      return { action: input.cycleIndex === 0 ? {type:"TURN",direction:"UP"} : {type:"TURN_TO_STONE"},
        soldierMemory: input.cycleIndex === 0 ? "call-private-" + input.startingSide : false }
    }
  }`)
  const revision = await submit(page, "typescript", true)
  const panel = page.locator(".workshop-test-panel")
  await panel
    .getByRole("combobox", { name: "Opponent", exact: true })
    .selectOption(revision.id)
  await panel.getByLabel("Starting position").selectOption("top")
  await panel.getByLabel("Initial initiative").selectOption("second")
  await practice(page, false)
  const matchId = decodeURIComponent(
    new URL(page.url()).pathname.split("/")[2]!,
  )
  const privateFields =
    /selection-private-|call-private-|objectivePayload|acceptedOrderCount|strategyMemory|soldierMemory/
  expect(await page.content()).not.toMatch(privateFields)
  for (const url of ["inspect", "replay", "coach"]) {
    const response = await page.request.get(
      "/api/workshop/" + url + "?match=" + encodeURIComponent(matchId),
    )
    expect(response.ok()).toBe(true)
    expect(await response.text()).not.toMatch(privateFields)
  }
  const endpoint = "/api/workshop/inspect"
  const data = { matchId, includeMemory: true, includeObjective: true }
  const other = await browser.newPage()
  try {
    for (const signedIn of [false, true]) {
      if (signedIn) await register(other)
      expect(
        (
          await other.request.post(endpoint, {
            data: { matchId, report: "diagnostics" },
          })
        ).status(),
      ).toBe(404)
      const denied = await other.request.post(endpoint, { data })
      expect(denied.status()).toBe(404)
      expect(await denied.text()).not.toMatch(privateFields)
    }
  } finally {
    await other.close()
  }
  for (const extra of [
    { matchId: matchId + "1" },
    { soldier: "bottom-soldier-8" },
    { ownerPlayerId: "player:opponent:personal" },
    { phase: 1, round: 1, activation: 1 },
  ]) {
    expect(
      (
        await page.request.post(endpoint, { data: { ...data, ...extra } })
      ).status(),
    ).toBe(404)
  }
  const response = await page.request.post(endpoint, { data })
  expect(response.headers()["cache-control"]).toContain("no-store")
  const trace = await response.json()
  expect(trace).toMatchObject({
    startingSide: "top",
    coordinateMode: "relative-v1",
    perspective: "top",
    objectivePayload: { targetX: 5, targetY: 5, signal: 0 },
  })
  expect(trace.cycles[0].action).toMatchObject({
    type: "TURN",
    direction: "UP",
  })
  expect(JSON.stringify(trace)).not.toContain(
    "selection-private-bottom-soldier",
  )
  expect(trace.selection.strategyMemory).toEqual({
    before: null,
    after: "selection-private-top-soldier-1-bottom",
  })
  expect(trace.cycles[1].observation.soldierMemory).toEqual({
    before: "call-private-bottom",
    after: false,
  })
  await page.goto("/workshop")
  await page.getByRole("button", { name: "Inspect my decisions" }).click()
  await page.getByRole("button", { name: "Show private diagnostics" }).click()
  const counts = page.getByRole("region", { name: "Private diagnostics" })
  await expect(counts).toContainText("Explicit orders4 / 8", { timeout: 30000 })
  await expect(counts).toContainText("Automatic fills4 / 8")
  await expect(counts).toContainText("Objectives delivered1 / 8")
  await expect(counts).toContainText("StrategyMemory changes1 / 4")
  await expect(counts).not.toContainText("private-top")
  await page.getByRole("button", { name: "Inspect Activation" }).click()
  const view = page.getByRole("region", { name: "Private Activation" })
  // Owner review can open at a later Action with obscured cells. Select
  // the Commander's first explicit order before inspecting its objective.
  await view
    .getByRole("combobox", { name: "Soldier", exact: true })
    .selectOption("top-soldier-8")
  await expect(view.getByRole("heading")).toContainText("Orange 8")
  await expect(view).not.toContainText("private-top")
  await view.getByRole("button", { name: "Show objective" }).click()
  await expect(view).toContainText('"signal":0')
  await view.getByRole("button", { name: "Show memory" }).click()
  await expect(view).toContainText("selection-private-top-soldier-1-bottom")
  await view.getByRole("button", { name: "Next Cycle" }).click()
  await expect(view).toContainText("After false")
  const draftBefore = await page
    .getByLabel("Strategy source", { exact: true })
    .inputValue()
  await view.getByRole("button", { name: "Open Cycle in playground" }).click()
  const lab = page
    .locator("details")
    .filter({ has: page.getByRole("group", { name: "Position editor" }) })
    .last()
  await expect(lab.getByLabel("Cycle index")).toHaveValue("1")
  await expect(lab.getByLabel("My side")).toHaveValue("top")
  await expect(
    lab.getByRole("combobox", { name: "Program", exact: true }),
  ).toHaveValue(revision.id)
  await lab.getByRole("button", { name: "Preview input" }).click()
  await expect(lab.getByRole("status")).toContainText("preview")
  const input = JSON.parse(await lab.locator("pre").last().innerText())
  expect(input.awarenessGrid.cells).toEqual(trace.cycles[1].observation.cells)
  expect(input.objective.signal).toBe(0)
  expect(input.soldierMemory).toBe("call-private-bottom")
  expect(input.self.id).toBe("top-soldier-8")
  await lab.getByRole("button", { name: "Run one callback" }).click()
  await expect(lab.getByRole("status")).toHaveText("valid", { timeout: 50000 })
  await lab.getByRole("button", { name: "Clear private setup" }).click()
  await expect(page.getByLabel("Strategy source", { exact: true })).toHaveValue(
    draftBefore,
  )

  await view
    .getByRole("combobox", { name: "Round", exact: true })
    .selectOption("2")
  await expect(view).toContainText("Commander selectedOrange 7")
  await expect(view).toContainText("Automatic fillsOrange 1")
  await expect(view).toContainText("Objective · absent")
  await expect(view).not.toContainText("private-top")
  await view.getByRole("button", { name: "Next Activation" }).click()
  await expect(view.getByRole("heading")).toContainText("Orange 1")
  await expect(view).toContainText("Objective · absent")
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(
    view.getByLabel("Recorded perception").locator("span"),
  ).toHaveCount(25)
  expect(
    await page.evaluate(() => window.document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
  const link = view.getByRole("link", { name: /Replay Cycle/ })
  const href = await link.getAttribute("href")
  await link.click()
  await expect(page).toHaveURL(new URL(href!, page.url()).href)
  await expect(page.getByLabel("Replay board canvas")).toBeVisible()
  expect(await page.content()).not.toMatch(privateFields)
})

test("private Activation separates the account from the fixed series opponent", async ({
  page,
  browser,
}) => {
  test.setTimeout(360000)
  await register(page)
  await page.goto("/workshop?starter=classic")
  await page.getByLabel("Strategy source", { exact: true })
    .fill(`export default {
    selectActivations(input){
      const first = input.mySoldiers.find(s => s.status === "ACTIVE")
      return {activationOrders: [{soldierId:first.id,objective:{marker:"series-private-"+input.startingSide}}],strategyMemory:0}
    },
    soldierBrain(){ return {action:{type:"TURN_TO_STONE"},soldierMemory:""} }
  }`)
  await submit(page, "typescript", true)
  const panel = page.getByRole("region", { name: "Practice series" })
  await panel
    .getByRole("combobox", { name: "Practice format" })
    .selectOption("backstab-hunter")
  const launched = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/workshop/tests") &&
      r.request().method() === "POST",
  )
  await panel.getByRole("button", { name: "Run 4 Matches" }).click()
  const { matchIds } = await (await launched).json()
  await expect(panel.getByText("4 / 4 finished", { exact: true })).toBeVisible({
    timeout: 260000,
  })
  const inspect = panel.getByRole("button", { name: "Inspect Activation" })
  await expect(inspect).toHaveCount(4)
  await inspect.last().click()
  const view = panel.getByRole("region", { name: "Private Activation" })
  await expect(view).toContainText("Orange 1", { timeout: 30000 })
  await panel.getByRole("button", { name: "Show private diagnostics" }).click()
  const counts = panel.getByRole("region", { name: "Private diagnostics" })
  await expect(counts).toContainText("Distinct Structured signalsUnavailable", {
    timeout: 30000,
  })
  await expect(counts).not.toContainText("series-private-")
  await view.getByRole("button", { name: "Show objective" }).click()
  await expect(view).toContainText("series-private-bottom", { timeout: 30000 })
  await view.getByRole("button", { name: "Show memory" }).click()
  await expect(view).toContainText('After ""', { timeout: 30000 })
  await expect(view).toContainText("After 0")
  const data = {
    matchId: matchIds[3],
    includeMemory: true,
    includeObjective: true,
  }
  const other = await browser.newPage()
  try {
    await register(other)
    const denied = await other.request.post("/api/workshop/inspect", { data })
    expect(denied.status()).toBe(404)
    expect(await denied.text()).not.toContain("series-private-")
  } finally {
    await other.close()
  }
})

test("perspectives preserve playback, selected Soldier, links and resolved direction filters", async ({
  page,
}) => {
  test.setTimeout(120000)
  const route = "/matches/vanguard-trained/replay"
  await page.goto(route + "?sequence=1075&soldier=top-soldier-1")
  const cameras = page.getByRole("group", { name: "Perspective" })
  const speed = page.getByLabel("Replay speed")
  const slider = page.getByRole("slider")
  await expect(
    cameras.getByRole("button", { name: "Spectator" }),
  ).toHaveAttribute("aria-pressed", "true")
  await speed.selectOption("2")
  await page.getByText("Search replay events").click()
  const search = page.getByRole("region", { name: "Public event search" })
  const direction = search.getByLabel("Resolved direction")
  await direction.selectOption("DOWN")
  const hits = await search.getByRole("status").innerText()
  await cameras.getByRole("button", { name: /Orange/ }).click()
  await expect(direction).toHaveValue("UP")
  await expect(search.getByRole("status")).toHaveText(hits)
  await expect(speed).toHaveValue("2")
  await expect(slider).toHaveValue("1075")
  const link = page.getByRole("link", { name: "Link to #1075", exact: true })
  await expect(link).toHaveAttribute(
    "href",
    "?sequence=1075&view=top&soldier=top-soldier-1",
  )
  await page.goto(route + (await link.getAttribute("href")))
  await expect(cameras.getByRole("button", { name: /Orange/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await expect(link).toHaveAttribute(
    "href",
    "?sequence=1075&view=top&soldier=top-soldier-1",
  )
  await page.getByRole("button", { name: "Step forward", exact: true }).click()
  await expect(slider).toHaveValue("1076")
  await page.getByRole("button", { name: "Play replay", exact: true }).click()
  await cameras.getByRole("button", { name: /Blue/ }).click()
  await page.getByRole("button", { name: "Pause replay", exact: true }).click()
})

test("public event search finds resolved moves and the board before contraction", async ({
  page,
}) => {
  test.setTimeout(90000)
  await page.goto("/matches/vanguard/replay")
  await expectFullStart(page)
  const search = page.getByRole("region", { name: "Public event search" })
  await page.getByText("Search replay events").click()
  await search
    .getByRole("combobox", { name: "Action", exact: true })
    .selectOption("MOVE")
  await search
    .getByRole("combobox", { name: "Action outcome", exact: true })
    .selectOption("failed")
  await expect(search.getByRole("status")).toContainText("19 events")
  await search
    .getByRole("combobox", { name: "Soldier", exact: true })
    .selectOption("top-soldier-5")
  await expect(search.getByRole("status")).toContainText("9 events")
  await search.getByRole("button", { name: "Next events" }).click()
  await expect(search.getByRole("link", { name: /^#564/ })).toBeVisible()
  await search.getByRole("button", { name: "Previous events" }).click()
  await search.getByRole("link", { name: /^#366/ }).click()
  await expect(page.getByRole("slider")).toHaveValue("366")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/matches/vanguard-trained/replay")
  await expectFullStart(page)
  await page.getByText("Search replay events").click()
  await search
    .getByRole("combobox", { name: "Event type", exact: true })
    .selectOption("CONTRACTION_RESOLVED")
  await expect(
    search.getByRole("link", { name: "Before #1076" }),
  ).toHaveAttribute("href", "?sequence=1075&view=spectator")
  await search.getByRole("link", { name: "Before #1076" }).click()
  await expect(page.getByRole("slider")).toHaveValue("1075")
  expect(
    await page.evaluate(() => window.document.body.scrollWidth),
  ).toBeLessThanOrEqual(390)
})

test("playground previews cover, runs one private callback and keeps the draft", async ({
  page,
}) => {
  test.setTimeout(120000)
  const handle = await register(page)
  await page.goto("/workshop")
  const editor = page.getByLabel("Strategy source", { exact: true })
  const source = await editor.inputValue()
  const writes: string[] = []
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      /workshop\/(tests|revisions|candidates)$/.test(r.url())
    )
      writes.push(r.url())
  })
  await page.getByText("Strategy playground", { exact: true }).click()
  const lab = page
    .locator("details")
    .filter({ has: page.getByRole("group", { name: "Position editor" }) })
    .last()
  await lab.getByLabel("My side").selectOption("top")
  await lab.getByLabel("Initial initiative").selectOption("second")
  await lab
    .getByRole("combobox", { name: "Place", exact: true })
    .selectOption("-1")
  await lab.getByRole("button", { name: "(2, 1) empty", exact: true }).click()
  await lab.getByLabel("soldierMemory", { exact: true }).fill("false")
  await lab.getByRole("button", { name: "Preview input" }).click()
  await expect(
    lab.getByRole("group", { name: "Callback perception" }),
  ).toContainText("?")
  const exact = JSON.parse(await lab.locator("pre").last().innerText())
  expect(exact.self.id).toBe("top-soldier-1")
  expect(exact.soldierMemory).toBe(false)
  expect(exact).not.toHaveProperty("objective")
  await lab.getByRole("button", { name: "Run one callback" }).click()
  await expect(lab.getByRole("status")).toHaveText("valid", { timeout: 50000 })
  expect(JSON.parse(await lab.locator("pre").last().innerText())).toEqual(exact)
  await page.setViewportSize({ width: 390, height: 844 })
  await lab.getByLabel("Synthetic grid edits").check()
  await lab
    .getByLabel("syntheticCells")
    .fill('[{"index":2,"contents":"EMPTY"}]')
  await lab.getByRole("button", { name: "Preview input" }).click()
  await expect(lab.getByText("Synthetic input", { exact: true })).toBeVisible()
  expect(
    await lab.evaluate((e) => e.scrollWidth <= e.clientWidth + 2),
  ).toBeTruthy()
  await lab
    .getByRole("combobox", { name: "Callback", exact: true })
    .selectOption("selectActivations")
  await lab.getByRole("button", { name: "Run one callback" }).click()
  await expect(lab.getByRole("status")).toHaveText("valid", { timeout: 50000 })
  expect(
    JSON.parse(await lab.locator("pre").last().innerText()).hasRoundInitiative,
  ).toBe(false)
  await expect(editor).toHaveValue(source)
  expect(writes).toEqual([])
  const denied = await page.request.post("/api/workshop/playground", {
    headers: { "x-workshop-account": handle + "x" },
    data: { draft: { source }, setup: { method: "soldierBrain" } },
  })
  expect(denied.status()).toBe(401)
})

test("neutral example to a matched Orange comparison without leaking private evidence", async ({
  page,
}) => {
  test.setTimeout(500000)
  await register(page)
  await page.goto("/workshop")
  const editor = page.getByLabel("Strategy source", { exact: true })
  const initial = await editor.inputValue()
  const edit = initial + "\n// my unsaved draft"
  await editor.fill(edit)
  const writes: string[] = []
  page.on("request", (r) => {
    if (
      r.method() === "POST" &&
      /workshop\/(tests|revisions|candidates)$/.test(r.url())
    )
      writes.push(r.url())
  })
  const open = page.getByText("Strategy playground", { exact: true })
  await open.click()
  const lab = page
    .locator("details")
    .filter({ has: page.getByRole("group", { name: "Position editor" }) })
    .last()
  const select = lab.getByRole("combobox", { name: "Program", exact: true })
  const run = lab.getByRole("button", { name: "Run one callback" })
  const load = lab.getByRole("button", { name: "Load editable copy" })
  await select.selectOption("skeleton")
  await expect(run).toBeDisabled()
  await expect(
    lab.getByRole("region", { name: "Starting example" }),
  ).toContainText("TODO")
  await select.selectOption("objective")
  const language = lab.getByRole("combobox", { name: "Example language" })
  for (const l of ["python", "rust", "zig", "typescript"])
    await language.selectOption(l)
  await lab.getByLabel("My side").selectOption("top")
  await lab.getByLabel("Initial initiative").selectOption("second")
  await lab
    .getByRole("textbox", { name: "objective", exact: true })
    .fill('{"targetX":0,"targetY":0,"signal":0}')
  await run.click()
  await expect(lab.getByRole("status")).toHaveText("valid", { timeout: 50000 })
  await expect(lab.getByText("Raw return").locator("+ pre")).toContainText(
    '"soldierMemory": 0',
  )
  await open.click()
  await expect(editor).toHaveValue(edit)
  await open.click()
  page.once("dialog", (d) => d.dismiss())
  await load.click()
  await expect(editor).toHaveValue(edit)
  page.once("dialog", (d) => d.accept())
  await load.click()
  await expect(editor).toHaveValue(/signal: 0/)
  expect(writes).toEqual([])
  const source = await editor.inputValue()
  await open.click()
  const a = await submit(page, "typescript", true)
  const panel = page.locator(".workshop-test-panel")
  for (const second of [false, true]) {
    if (second) {
      await page.goto("/workshop")
      await editor.fill(
        source
          .replace("signal: 0", "signal: 1")
          .replace('type: "WAIT"', 'type: "TURN_TO_STONE"'),
      )
      const b = await submit(page, "typescript", true)
      expect(b.id).not.toBe(a.id)
    }
    await panel
      .getByRole("combobox", { name: "Opponent", exact: true })
      .selectOption(a.id)
    await panel.getByLabel("Starting position").selectOption("top")
    await panel.getByLabel("Initial initiative").selectOption("second")
    await practice(page, true)
    expect(await page.content()).not.toMatch(
      /objectivePayload|acceptedOrderCount|soldierMemory|strategyMemory|awarenessGrid/,
    )
  }
  await page.goto("/workshop")
  const compact = page.getByRole("group", { name: "Matched practice" })
  await expect(compact).toContainText("objective", { timeout: 30000 })
  await expect(compact.getByRole("link")).toHaveCount(2)
  await page
    .getByRole("button", { name: "Compare revisions", exact: true })
    .click()
  await page
    .getByRole("button", { name: "Inspect Activation · Selected" })
    .click()
  const slot = page.getByRole("region", { name: "Private Activation" })
  await expect(slot).toContainText("Orange 1")
  await slot.getByRole("button", { name: "Show objective" }).click()
  await expect(slot).toContainText('"signal":1')
  await page
    .getByRole("button", { name: "Compare private diagnostics" })
    .click()
  const report = page.getByRole("region", { name: "Private diagnostics" })
  await expect(report).toContainText("My decision · objective", {
    timeout: 30000,
  })
  await expect(report).toContainText("Public board · position changed")
  const event = report.getByRole("link", { name: /Selected #/ }).first()
  const sequence = (await event.innerText()).match(/#(\d+)/)![1]
  const tab = page.waitForEvent("popup")
  await event.click()
  const replay = await tab
  await replay.waitForURL("**/replay?**sequence=" + sequence + "*")
  await expect(replay.locator(".replay-header")).toBeVisible()
  expect(await replay.content()).not.toMatch(
    /objectivePayload|acceptedOrderCount|soldierMemory|strategyMemory|awarenessGrid/,
  )
  await replay.close()
  expect(writes).toHaveLength(4)
})
