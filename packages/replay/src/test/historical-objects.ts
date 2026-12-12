// Keep the v1.4 manifest, its original audit and the repository's Git objects
// untouched. Only the historical audit needs the pre-rebase commit.
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { delimiter, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, expect, vi } from "vitest"

const root = fileURLToPath(new URL("../../../../", import.meta.url))
const frozen = "4fab0afc058232f37ba11506b5d04a1d59b2f4e0"

// The original phase 259 replay branch started at the phase 258 close.
// Its 18 commits were integrated in three runs interleaved with other work.
// Only the parent links between runs and the committer lines changed.
const base = "a222557cecf0e46394baeb325189ff74977d4f95"
const ranges = [
  "20a020ace685d748ec531248f2d3969cd60ad1ea..35c98f27c5a84c8366e8d03acc657e6c062e09c2",
  "8815d56a5eb04532dfeacfd518cc80f0b0cc51ce..34cac64620d414525d164ca114540c4969444a23",
  "871c349022dadbc5f290113760d0d0ce96a0ae64..21f81c10f4747b37c6c94891963a79cfdd9b99c9",
]

function rebuildFrozenCommit(scratch: string) {
  const source = (...args: string[]) =>
    execFileSync("git", ["--no-replace-objects", ...args], {
      cwd: root,
      encoding: "utf8",
    })
  const objects = resolve(
    root,
    source("rev-parse", "--git-path", "objects").trim(),
  )
  // No inherited Git paths. All writes, including refs, belong to the
  // disposable bare repository. Existing objects are available read-only.
  const isolated = (args: string[], input?: string) =>
    execFileSync("git", args, {
      cwd: scratch,
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        GIT_ALTERNATE_OBJECT_DIRECTORIES: objects,
        GIT_CONFIG_NOSYSTEM: "1",
      },
      input,
    })
  isolated(["init", "--quiet", "--bare"])
  let parent = base
  for (const range of ranges) {
    const stream = source(
      "fast-export",
      "--no-data",
      "--reference-excluded-parents",
      range,
    )
      .replace(/^commit [a-f0-9]{40}$/gm, "commit refs/heads/replay")
      .replace(/^from [a-f0-9]{40}$/m, `from ${parent}`)
      .replace(/^author (.+)\ncommitter .+$/gm, "author $1\ncommitter $1")
    isolated(["fast-import", "--quiet"], stream)
    parent = isolated(["rev-parse", "refs/heads/replay"]).trim()
  }
  // Even a tree with identical interpreter blobs is insufficient. Require
  // the exact original Git commit, including its history and metadata.
  if (parent !== frozen)
    throw new Error(`Historical replay commit mismatch: ${parent}`)
}

if (
  expect.getState().testPath ===
  join(root, "packages/replay/src/historical-v1-4.test.ts")
) {
  // The negative manifest cases alone spawn over 100 independent Git reads.
  vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })
  const original = process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES
  let scratch: string | undefined
  beforeAll(() => {
    scratch = mkdtempSync(join(tmpdir(), "cowards-replay-"))
    rebuildFrozenCommit(scratch)
    process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES = [
      join(scratch, "objects"),
      original,
    ]
      .filter(Boolean)
      .join(delimiter)
  })
  afterAll(() => {
    if (original === undefined)
      delete process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES
    else process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES = original
    if (scratch) rmSync(scratch, { recursive: true, force: true })
  })
}
