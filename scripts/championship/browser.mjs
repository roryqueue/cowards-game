// Sample each released board in a disposable season, using the public viewer.
import assert from "node:assert/strict"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import process from "node:process"
import { chromium } from "@playwright/test"
import { arenaStarts } from "@cowards/spec"
import { Season } from "./season.mjs"
import { slug } from "./format.mjs"
import { viewer, write, verify, publicReplay } from "./runner.mjs"
import { readFileSync } from "node:fs"

const name = process.argv[2]
assert(slug(name))
const dir = resolve(".strategy-lab/championship", name)
const season = new Season(dir)
assert(season.config.rehearsal)
const browser = await chromium.launch()
try {
  const rows = season.s.releases.flatMap((ref) => ref.jobs)
  assert(rows.length > 0)
  const samples = new Map()
  for (const row of rows) {
    const setup = season.boards.find((b) => b.id === row.arena)
    const bytes = readFileSync(dir + "/matches/" + row.key + ".gz")
    const replay = publicReplay(dir, row)
    assert.equal(
      JSON.stringify(verify(row, setup, bytes).replay),
      JSON.stringify(replay),
    )
    if (!samples.has(row.arena)) samples.set(row.arena, { row, replay, setup })
  }
  for (const [width, height] of [
    [1280, 900],
    [390, 844],
  ]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    for (const { row, replay, setup } of samples.values()) {
      const path = dir + "/" + row.key + ".html"
      write(path, viewer(replay))
      await page.goto(pathToFileURL(path).href)
      const board = page.locator("canvas")
      assert.equal(
        await page.locator("#event").textContent(),
        "Opening position",
      )
      for (const view of ["spectator", "bottom", "top"]) {
        await page.locator("#perspective").selectOption(view)
        assert.equal(
          await page.locator("#near-side").textContent(),
          view === "top" ? "Orange" : "Blue",
        )
        const box = await board.boundingBox()
        assert(
          box.x >= 0 &&
            box.y >= 0 &&
            box.x + box.width <= width &&
            box.y + box.height <= height,
        )
        const cells = await board.evaluate((el) => {
          const ctx = el.getContext("2d")
          const found = []
          for (let y = 0; y < 12; y++)
            for (let x = 0; x < 12; x++) {
              const data = ctx.getImageData(x * 72, y * 72, 72, 72).data
              const colors = new Set()
              for (let i = 0; i < data.length; i += 4)
                colors.add(data[i] * 65536 + data[i + 1] * 256 + data[i + 2])
              if (colors.has(0x249cff)) found.push(["bottom", x, y])
              if (colors.has(0xff8538)) found.push(["top", x, y])
              if (colors.has(0xb9b8b6)) found.push(["terrain", x, y])
            }
          return found
        })
        assert.deepEqual(
          cells.sort(),
          [
            ...arenaStarts(setup).bottom.map(({ x, y }) => ["bottom", x, y]),
            ...arenaStarts(setup).top.map(({ x, y }) => ["top", x, y]),
            ...setup.terrainStones.map(({ x, y }) => ["terrain", x, y]),
          ]
            .map(([kind, x, y]) =>
              view === "top" ? [kind, 11 - x, 11 - y] : [kind, x, y],
            )
            .sort(),
        )
        await page.screenshot({
          path:
            dir +
            "/" +
            row.stage +
            "-" +
            row.day +
            "-" +
            width +
            (view === "spectator" ? "" : "-" + view) +
            ".png",
          fullPage: true,
        })
      }
      await page.locator("#play").click()
      await page.waitForFunction(
        () => document.querySelector("#range").value !== "0",
      )
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  if (season.config.atlas) {
    const cards = [...samples.values()]
      .filter(({ row }) => row.stage === "league")
      .map(({ row, replay, setup }) => {
        const links = ["spectator", "bottom", "top"]
          .map(
            (v, i) =>
              '<a href="' +
              row.key +
              ".html#" +
              replay.packed.key +
              "@0@" +
              v +
              '">' +
              ["Spectator", "Blue", "Orange"][i] +
              "</a>",
          )
          .join(" · ")
        return (
          "<article><h2>" +
          setup.name +
          "</h2><img alt='Opening' src='league-" +
          row.day +
          "-390.png'><p>" +
          links +
          "</p></article>"
        )
      })
    write(
      dir + "/openings.html",
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Atlas rehearsal</title><style>body{background:#17162c;color:#fff8d9;font:16px system-ui;text-align:center}main{display:flex;flex-wrap:wrap;justify-content:center;gap:2em}a{color:#ffc35b}img{width:min(90vw,390px);height:min(121vw,520px);object-fit:cover;object-position:top}</style>
    <h1>Atlas rehearsal</h1><p>Scripted Matches · Select a camera to watch</p><main>${cards.join("")}</main>`,
    )
    const page = await browser.newPage()
    for (const view of ["spectator", "bottom", "top"]) {
      await page.goto(pathToFileURL(dir + "/openings.html").href)
      await page
        .locator('a[href$="@' + view + '"]')
        .last()
        .click()
      assert.equal(await page.locator("#perspective").inputValue(), view)
    }
    await page.close()
  }
  console.log(
    "Reconstructed",
    rows.length,
    "Matches. Full starts and playback passed on",
    samples.size,
    "boards in three cameras at both widths.",
  )
} finally {
  await browser.close()
}
