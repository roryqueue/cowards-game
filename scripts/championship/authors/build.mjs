import { execFileSync } from "node:child_process"
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { exampleIds, exampleSource } from "@cowards/spec/examples"
import { declarations } from "../../league/interface.mjs"
const dir = mkdtempSync(tmpdir() + "/cg-build-")
try {
  const game = dir + "/game"
  mkdirSync(game)
  const copy = (from, to) =>
    cpSync(from, to, { recursive: true, dereference: true })
  copy("node_modules/typescript", dir + "/typescript")
  copy(import.meta.dirname + "/Dockerfile", dir + "/Dockerfile")
  for (const id of exampleIds)
    writeFileSync(game + "/" + id + ".ts", exampleSource(id, "typescript"))
  copy("scripts/league/example.txt", game + "/control.ts")
  writeFileSync(game + "/interface.d.ts", declarations())
  const brief = readFileSync("docs/exhibition-brief.md", "utf8")
  writeFileSync(
    game + "/rules.md",
    brief.slice(brief.indexOf("- Each Phase"), brief.indexOf("## Contract")) +
      readFileSync("CowardsGameSpec_LocalPlay_v2.0.md", "utf8") +
      "\n" +
      readFileSync("CowardsGameSpec_CycleInterleaved_v1.4.md", "utf8"),
  )
  copy(import.meta.dirname + "/sdk.md", game + "/sdk.md")
  copy(import.meta.dirname + "/../atlas/practice.json", game + "/practice.json")
  execFileSync(
    "apps/runtime-service/node_modules/.bin/esbuild",
    [
      import.meta.dirname + "/sdk.mjs",
      "--bundle",
      "--platform=node",
      "--format=esm",
      "--outfile=" + game + "/sdk.mjs",
    ],
    { stdio: "inherit" },
  )
  execFileSync("docker", ["build", "--tag", "cowards-author:4.0.0", dir], {
    stdio: "inherit",
  })
} finally {
  rmSync(dir, { recursive: true, force: true })
}
