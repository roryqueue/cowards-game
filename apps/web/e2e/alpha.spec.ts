import { randomUUID } from "node:crypto"
import { test, expect, type Page } from "@playwright/test"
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
  await page
    .getByRole("combobox", { name: "Strategy language", exact: true })
    .selectOption(language)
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
  const saved = await page.request.get(url)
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
    ).toHaveAttribute("href", new URL(replay).pathname)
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
        const header = globalThis.document.querySelector(".site-header")!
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
        viewer.getByRole("link", { name: "Back to competition" }),
      ).toHaveAttribute("href", "/competitions?id=" + id)
      await expect(
        viewer.getByText("Blue · @", { exact: false }),
      ).toContainText(
        "@" + match.bottom + " (bottom) / Orange · @" + match.top + " (top)",
      )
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
    await mobile.waitForURL(/\/account$/)
    await mobile.goto("/workshop")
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
  await expect(page.locator(".series-panel")).toContainText("Standard Cross")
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
