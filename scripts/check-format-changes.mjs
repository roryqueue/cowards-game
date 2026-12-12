// Keep new files and previously formatted files clean without rewriting
// historical inputs whose bytes are part of a verification record.
import { execFileSync } from "node:child_process"
import { readFile } from "node:fs/promises"
import { check, getFileInfo, resolveConfig } from "prettier"

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 << 20 })
}

const base = git(
  "rev-parse",
  "--verify",
  "--end-of-options",
  (process.env.FORMAT_BASE || "HEAD") + "^{commit}",
).trim()
const paths = new Set([
  ...git("diff", "--name-only", "--diff-filter=ACMR", "-z", base, "--").split(
    "\0",
  ),
  ...git("ls-files", "--others", "--exclude-standard", "-z").split("\0"),
])
const existing = new Set(
  git("ls-tree", "-r", "--name-only", "-z", base).split("\0"),
)
let checked = 0
for (const filepath of paths) {
  if (!filepath) continue
  const info = await getFileInfo(filepath, { ignorePath: ".prettierignore" })
  if (info.ignored || !info.inferredParser) continue
  const options = { ...(await resolveConfig(filepath)), filepath }
  const source = await readFile(filepath, "utf8")
  checked++
  if (await check(source, options)) continue
  if (
    existing.has(filepath) &&
    !(await check(git("show", base + ":" + filepath), options))
  ) {
    console.warn("Existing formatting debt", filepath)
    continue
  }
  console.error("Prettier changes required", filepath)
  process.exitCode = 1
}
console.log("Checked changed files with Prettier", checked)
