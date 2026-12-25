import { Buffer } from "node:buffer"
import { TextDecoder } from "node:util"
import { STRATEGY_SOURCE_BYTES } from "@cowards/spec/constants"

// One JSON escape can cost six bytes per source byte. Match envelopes
// include two revisions and board metadata under the existing Go limit.
export const compilerBytes = 6 * STRATEGY_SOURCE_BYTES + 1024
export const matchBytes = 2 << 20

export function source(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.isWellFormed() &&
    Buffer.byteLength(value) <= STRATEGY_SOURCE_BYTES
  )
}

export function fields(value, names) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((key) => Object.hasOwn(value, key))
  )
}

export function sources(pair) {
  return (
    fields(pair, ["bottom", "top"]) && source(pair.bottom) && source(pair.top)
  )
}

// Read through EOF, including when a UTF-8 scalar spans writes. The parent
// owns the deadline. Never include JSON parser context in diagnostics.
export async function readJob(input, limit, accepts) {
  const bytes = Buffer.alloc(limit)
  let length = 0
  try {
    for await (const chunk of input) {
      if (length + chunk.length > limit) throw Error()
      bytes.set(chunk, length)
      length += chunk.length
    }
    const job = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        bytes.subarray(0, length),
      ),
    )
    if (accepts(job)) return job
  } catch {
    throw Error("Invalid job input")
  }
  throw Error("Invalid job input")
}
