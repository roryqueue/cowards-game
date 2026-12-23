// Operator-only recovery in a fresh checkout. The key stays outside Git.
import { createDecipheriv, createHash } from "node:crypto"
import { mkdirSync, readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import process from "node:process"

process.umask(0o077)
if (process.argv.length !== 3) {
  throw new Error("Usage: node .planning/atlas/restore.mjs /path/to/operator-key")
}
const data = readFileSync(
  new URL("boards-2026-12-22.tar.xz.enc", import.meta.url),
)
const digest = createHash("sha256").update(data).digest("hex")
if (
  digest !== "a28f2fb225f1f6a13dd1876dd9471221c6d5680e224c3f602bd4c2e86dd24576"
) {
  throw new Error("Unexpected archive. No files restored.")
}
const key = readFileSync(process.argv[2])
const decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12))
decipher.setAuthTag(data.subarray(-16))
// Authenticate the entire archive before creating the destination.
const input = Buffer.concat([
  decipher.update(data.subarray(12, -16)),
  decipher.final(),
])
const cwd = fileURLToPath(new URL("../../.strategy-lab", import.meta.url))
mkdirSync(cwd, { mode: 0o700 })
execFileSync("tar", ["-xJf", "-"], { cwd, input })
