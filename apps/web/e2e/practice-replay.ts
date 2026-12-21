import { expect, type Page } from "@playwright/test"
import {
  halfTurn,
  BOTTOM_STARTING_POSITIONS,
  TOP_STARTING_POSITIONS,
  CANONICAL_ARENA_CATALOG_V1_37,
} from "@cowards/spec"

export async function expectFullStart(page: Page, arenaId = "arena:smoke:v1") {
  const canvas = page.getByLabel("Replay board canvas")
  await expect(canvas).toBeVisible({ timeout: 45000 })
  await expect(page.getByText("Match start").first()).toBeVisible()
  const evidence = page.getByTestId("replay-evidence-panel")
  await expect(evidence).toContainText("Local · Unranked")
  await expect(evidence).not.toContainText("counted play")
  await expect(page.getByTestId("replay-tactical-panels")).toContainText(
    "Board Control · Match end",
  )
  const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === arenaId && a.schedulable,
  )!
  const topView =
    (await page
      .getByRole("group", { name: "Perspective" })
      .getByRole("button", { name: /Orange/ })
      .getAttribute("aria-pressed")) === "true"
  const transform = topView
    ? halfTurn(arena.initialBounds).point
    : (p: { x: number; y: number }) => p
  const terrain = arena.terrainStones.map(transform)
  const points = page.locator(".replay-board-proof-point")
  await expect(points.and(page.locator(".soldier"))).toHaveCount(
    BOTTOM_STARTING_POSITIONS.length + TOP_STARTING_POSITIONS.length,
  )
  for (const { x, y } of terrain) {
    await expect(
      page.getByTestId(`replay-board-proof-terrain-${x}-${y}`),
    ).toHaveCount(1)
  }
  const positions = [
    ...BOTTOM_STARTING_POSITIONS,
    ...TOP_STARTING_POSITIONS,
    ...terrain,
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
  // Inspect the actual Pixi render too. Compressed PNG size varies by viewport.
  const arcade =
    (await page.locator(".replay-page").getAttribute("data-preset")) ===
    "Arcade"
  const cells = [
    ...BOTTOM_STARTING_POSITIONS.map((p) => ({
      ...transform(p),
      rgb: arcade ? [36, 156, 255] : [37, 109, 133],
    })),
    ...TOP_STARTING_POSITIONS.map((p) => ({
      ...transform(p),
      rgb: arcade ? [255, 133, 56] : [182, 90, 58],
    })),
    ...terrain.map((p) => ({
      ...p,
      rgb: arcade ? [185, 184, 182] : [91, 101, 96],
    })),
  ]
  await expect
    .poll(
      async () => {
        // Hiding carets rewrites unrelated inputs during hydration. The
        // resulting dev overlay can obscure the bottom row of the board.
        const png = await canvas.screenshot({
          timeout: 12000,
          scale: "css",
          caret: "initial",
        })
        return page.evaluate(
          async ({ src, cells, bounds }) => {
            const image = window.document.createElement("img")
            image.src = src
            await image.decode()
            const surface = window.document.createElement("canvas")
            const w = (surface.width = image.width)
            const h = (surface.height = image.height)
            const ctx = surface.getContext("2d")!
            ctx.drawImage(image, 0, 0)
            const { minX, minY, maxX, maxY } = bounds
            const size = Math.min(
              (w - 36) / (1 + maxX - minX),
              (h - 36) / (1 + maxY - minY),
            )
            const radius = Math.floor(size * 0.35)
            return cells.filter(({ x, y, rgb }) => {
              const cx = w / 2 + (x - (minX + maxX) / 2) * size
              const cy = h / 2 + (y - (minY + maxY) / 2) * size
              const { data } = ctx.getImageData(
                cx - radius,
                cy - radius,
                2 * radius,
                2 * radius,
              )
              let found = 0
              for (let i = 0; i < data.length; i += 4) {
                if (rgb.every((c, j) => Math.abs(c - data[i + j]!) < 18))
                  found++
              }
              return found < 4
            })
          },
          {
            src: "data:image/png;base64," + png.toString("base64"),
            cells,
            bounds: arena.initialBounds,
          },
        )
      },
      { timeout: 30000 },
    )
    .toEqual([])
}
