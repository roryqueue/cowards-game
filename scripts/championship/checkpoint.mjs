// Local, private director data only. Never copy executables, locks or exports.
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statfsSync,
} from "node:fs"
import process from "node:process"
import { gzipSync, gunzipSync } from "node:zlib"
import { digest, hash, rules } from "./format.mjs"
import { read, write } from "./runner.mjs"
import { Season } from "./season.mjs"

const paths = {
  objects: /^[a-f0-9]{64}$/,
  fielded: /^[1-9][0-9]*-[a-z][a-z0-9-]*\.ts$/,
  matches: /^[a-f0-9]{64}\.(json|gz|public\.gz)$/,
  releases: /^(day|tie|cup)-[a-z0-9-]+\.json$/,
}
function directory(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 })
  assert(lstatSync(dir).isDirectory())
}
export function requireSpace(dir, bytes) {
  const { bavail, bsize } = statfsSync(dir)
  assert(
    Number.isSafeInteger(bytes) && bytes >= 0 && bavail * bsize >= bytes,
    "Insufficient local space",
  )
}
function metadata() {
  const run = (program, ...args) =>
    execFileSync(program, args, {
      encoding: "utf8",
      timeout: 15000,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  const images = [
    process.env.COWARDS_PRACTICE_COMPILER_ID ??
      "cowards-practice-compiler:v4.0.0",
    "cowards-practice-runtime:v4.0.0",
    "cowards-author:4.0.0",
  ]
  const [compiler, runtime, author] = run(
    "docker",
    "image",
    "inspect",
    "--format={{.Id}}",
    ...images,
  ).split(/\s+/)
  for (const id of [compiler, runtime, author])
    assert(/^sha256:[a-f0-9]{64}$/.test(id))
  return {
    node: process.version,
    pnpm: run("pnpm", "--version"),
    go: run("go", "version"),
    commit: run("git", "rev-parse", "HEAD"),
    dirty: Boolean(run("git", "status", "--porcelain")),
    compiler,
    runtime,
    author,
  }
}
function validate(name) {
  if (name === "plan.json" || name === "state.json") return
  const [folder, file, ...rest] = name.split("/")
  assert(
    !rest.length && Object.hasOwn(paths, folder) && paths[folder].test(file),
    "Unexpected director path",
  )
}
function unpack(root, entry) {
  assert(/^[a-f0-9]{64}$/.test(entry.hash))
  const file = root + "/blobs/" + entry.hash
  assert(lstatSync(file).isFile())
  const bytes = gunzipSync(readFileSync(file), {
    maxOutputLength: Math.max(1, entry.bytes),
  })
  assert(
    bytes.length === entry.bytes && hash(bytes) === entry.hash,
    "Damaged checkpoint",
  )
  return bytes
}
export function checkpoint(season, root, toolchain) {
  const { dir, s } = season
  assert(["ready", "released"].includes(s.stage), "Checkpoint between windows")
  assert(!s.support?.some((t) => t.locked === undefined))
  toolchain ??= metadata()
  const names = ["plan.json", "state.json"]
  for (const key of Object.keys(paths)) {
    assert(lstatSync(dir + "/" + key).isDirectory())
    for (const file of readdirSync(dir + "/" + key).sort())
      names.push(key + "/" + file)
  }
  for (const name of names) {
    validate(name)
    assert(lstatSync(dir + "/" + name).isFile(), "Expected regular file")
  }
  season.audit()
  directory(root)
  directory(root + "/blobs")
  let added = 0,
    storedBytes = 0,
    sourceBytes = 0
  const files = names.map((name) => {
    const data = readFileSync(dir + "/" + name)
    const entry = { name, hash: hash(data), bytes: data.length }
    const file = root + "/blobs/" + entry.hash
    sourceBytes += data.length
    if (!existsSync(file)) {
      const packed = gzipSync(data)
      requireSpace(root, packed.length)
      write(file, packed)
      added++
      storedBytes += packed.length
    }
    unpack(root, entry)
    return entry
  })
  const manifest = {
    version: 1,
    toolchain,
    rules,
    stage: s.stage,
    day: season.day,
    files,
  }
  const id = digest(manifest)
  assert.deepEqual(read(dir + "/state.json"), s)
  write(root + "/" + id + ".json", manifest)
  return { id, files: files.length, sourceBytes, added, storedBytes }
}

// Restore into a fresh private directory outside the live director namespace.
export function restore(root, id, destination) {
  assert(/^[0-9a-f]{64}$/.test(id))
  assert(
    lstatSync(root).isDirectory() && lstatSync(root + "/blobs").isDirectory(),
  )
  const manifest = read(root + "/" + id + ".json")
  assert(digest(manifest) === id && manifest.version === 1)
  assert.deepEqual(manifest.rules, rules)
  directory(destination)
  requireSpace(
    destination,
    manifest.files.reduce((total, f) => total + f.bytes, 0),
  )
  const base = mkdtempSync(destination + "/restore-")
  const temp = base + "/pending"
  try {
    directory(temp)
    for (const key of Object.keys(paths)) directory(temp + "/" + key)
    for (const entry of manifest.files) {
      validate(entry.name)
      const file = temp + "/" + entry.name
      assert(!existsSync(file))
      write(file, unpack(root, entry))
      assert.equal(hash(readFileSync(file)), entry.hash)
    }
    const restored = new Season(temp)
    restored.audit()
    assert(restored.s.stage === manifest.stage && restored.day === manifest.day)
    renameSync(temp, base + "/director")
    return {
      dir: base + "/director",
      stage: manifest.stage,
      day: manifest.day,
      toolchain: manifest.toolchain,
    }
  } catch (error) {
    rmSync(base, { recursive: true, force: true })
    throw error
  }
}
