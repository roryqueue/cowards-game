import { test, expect } from "@playwright/test"
import { expectFullStart } from "./practice-replay.js"

test.skip(
  process.env.RUN_SERVICE_E2E !== "1",
  "Uses the public Workshop recordings",
)

test("Cinematic preserves camera, exact links, stepping and the Push chain", async ({
  page,
}) => {
  test.setTimeout(90000)
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const range = page.getByRole("slider", { name: "Replay timeline" })
  const cue = page.locator("[data-caption]")
  const route = "/matches/vanguard-trained/replay"
  await page.goto(route)
  await page.emulateMedia({ reducedMotion: "reduce" })
  for (const camera of [
    "Blue · Vanguard Pressure",
    "Orange · Reckless",
    "Spectator",
  ]) {
    await button(camera).click()
    await expectFullStart(page)
  }
  await button("Play Cinematic").click()
  await expect(range).toHaveValue("0")
  await expect(page.getByLabel("Replay board canvas")).toBeInViewport({
    ratio: 0.99,
  })
  await expect(cue).not.toContainText(/wins|draw/i)
  await button("Pause Cinematic").click()
  await button("Step forward").click()
  await expect(range).toHaveValue("1")
  await button("Orange · Reckless").click()
  await expect(range).toHaveValue("1")
  const href = await page
    .getByRole("link", { name: "Link to #1", exact: true })
    .getAttribute("href")
  expect(href).toContain("sequence=1&view=top")
  await page.goto(route + href)
  await expect(range).toHaveValue("1")
  await expect(button("Orange · Reckless")).toHaveAttribute(
    "aria-pressed",
    "true",
  )
  await button("Play Cinematic").click()
  await expect(range).toHaveValue("9")
  await button("Step back").click()
  await expect(button("Play replay")).toBeVisible()
  await range.press("Home")
  await button("Full playback").click()
  await expect(page.getByLabel("Skip idle events")).not.toBeChecked()
  await page.getByLabel("Replay speed").selectOption("0.5")
  await button("Play replay").click()
  await expect(range).toHaveValue("1")
  await button("Pause replay").click()
  await page.goto(route + "?sequence=497")
  await page.getByLabel("Replay speed").selectOption("1")
  await button("Play Cinematic").click()
  for (const i of [498, 499, 500]) {
    await expect(range).toHaveValue(String(i))
    await expect(page.getByLabel("Replay board canvas")).toHaveAttribute(
      "data-animating",
      "false",
    )
  }
  await expect(cue).toContainText("Backstab")
  await button("Pause replay").click()
  await expect(range).toHaveValue("500")
  await button("Step forward").click()
  await expect(range).toHaveValue("501")
  await button("Resume Cinematic").click()
  await expect(range).not.toHaveValue("501")
  await range.press("End")
  await expect(cue).toContainText("Orange wins")
  await button("Replay Cinematic").click()
  await expect(range).toHaveValue("0")
  await expect(cue).not.toContainText("wins")
})

test("Last Chance survives a camera cut, an exact seek and reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto("/matches/vanguard-trained/replay?sequence=1193")
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const cue = page.locator("[data-caption]")
  const board = page.getByLabel("Replay board canvas")
  await button("Step forward").click()
  await expect(cue).toContainText("2 Soldiers · Last chance to Advance!")
  await button("Orange · Reckless").click()
  await expect(cue).toContainText("#1194")
  await expect(board).toHaveAttribute("data-animating", "false")
  await page.getByLabel("Replay speed").selectOption("1")
  await button("Play Cinematic").click()
  await expect(cue).toContainText("Blue 8 · No Advance this Activation")
  await button("Pause Cinematic").click()
  await expect(board).toHaveAttribute("data-animating", "false")
  await button("Step back").click()
  await expect(cue).toContainText("#1198")
  await expect(cue).not.toContainText("→ STONE")
})
