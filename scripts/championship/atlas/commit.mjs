import { randomBytes, createHash } from "node:crypto"
import assert from "node:assert/strict"
import { checkUnique, screen } from "./geometry.mjs"
import practice from "./practice.json" with { type: "json" }

// Commit the ordered, labelled list. Each opening needs only one secret.
// Values are plain JSON with ASCII keys and integer numbers.
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, canonical(value[k])]),
    )
  assert(
    value === null ||
      ["boolean", "string"].includes(typeof value) ||
      Number.isSafeInteger(value),
  )
  return value
}
export const fingerprint = (value) =>
  createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex")
export function allocation(days, edition) {
  assert([2, 10, 12].includes(days))
  return Object.entries({
    league: days,
    "league-reserve": 2,
    ...(days === 2 && !edition
      ? {}
      : {
          quarter: 3,
          "quarter-reserve": 2,
          semi: 5,
          "semi-reserve": 2,
          "final-a": 3,
          "final-b": 4,
          "final-reserve": 2,
        }),
  }).flatMap(([stage, count]) =>
    Array.from({ length: count }, (_, i) => stage + "/" + (i + 1)),
  )
}
export function settings({
  rules,
  days,
  openingMinutes = 30,
  cutoff,
  practice,
  roster,
  edition,
}) {
  return {
    version: "atlas-v1",
    ...(edition
      ? {
          edition,
          seeding:
            "shared places by ascending SHA256 JSON [year, number, team]",
          scouting: "A",
          cupMinutes: 15,
        }
      : {}),
    rules,
    days,
    openingMinutes,
    cutoff,
    practice,
    roster,
    revisionMinutes: 15,
    points: [3, 1, 0],
    starts: "duel-v1-all-four",
    leagueReserve: "next consequential group, then stop unresolved",
    cupReserve: "two additional boards per stage in order, then higher seed",
    cupRelease: "all parallel ties together; one revision after final-a",
  }
}
function leaf(settings, slot, { salt, board }) {
  assert(/^[0-9a-f]{64}$/.test(salt))
  return fingerprint(["atlas-board-v1", settings, slot, salt, board])
}
export function seal(settings, boards) {
  const slots = allocation(settings.days, settings.edition)
  assert.equal(boards.length, slots.length)
  checkUnique([...practice, ...boards])
  boards.forEach(screen)
  const openings = boards.map((board, i) => ({
    slot: slots[i],
    salt: randomBytes(32).toString("hex"),
    board,
  }))
  const commitment = {
    settings,
    entries: openings.map((o) => ({
      slot: o.slot,
      digest: leaf(settings, o.slot, o),
    })),
  }
  return {
    commitment,
    root: fingerprint(["atlas-root-v1", commitment]),
    openings,
  }
}
export function verifyOpening(root, commitment, opening) {
  assert.equal(
    fingerprint(["atlas-root-v1", commitment]),
    root,
    "Wrong Atlas root",
  )
  assert.deepEqual(Object.keys(opening).sort(), ["board", "salt", "slot"])
  const { entries, settings } = commitment
  assert.deepEqual(
    entries.map((e) => e.slot),
    allocation(settings.days, settings.edition),
  )
  const entry = entries.find((e) => e.slot === opening.slot)
  assert(
    entry && entry.digest === leaf(settings, entry.slot, opening),
    "Wrong opening",
  )
  checkUnique([opening.board])
  return true
}
export function catalog(atlas, config) {
  const { root, commitment, openings } = atlas
  assert.deepEqual(commitment.settings, settings(config))
  assert.deepEqual(
    openings.map((o) => o.slot),
    allocation(config.days, config.edition),
  )
  for (const o of openings) verifyOpening(root, commitment, o)
  const boards = openings.map((o) => o.board)
  checkUnique([...practice, ...boards])
  boards.forEach(screen)
  return {
    regular: boards.slice(0, config.days),
    reserves: boards.slice(config.days, config.days + 2),
    atlas,
  }
}
export function releaseProof(atlas, id) {
  const slot = id.replace("day-", "league/").replace("tie-", "league-reserve/")
  const proof = atlas.openings.find((o) => o.slot === slot)
  assert(proof && /^(day|tie)-[1-9][0-9]*$/.test(id))
  verifyOpening(atlas.root, atlas.commitment, proof)
  return proof
}
