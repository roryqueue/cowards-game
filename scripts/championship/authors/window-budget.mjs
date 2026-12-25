import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"

export const limits = Object.freeze({
  input: 32768,
  output: 4096,
  bytes: 24576,
})
export const version = "window-v1"
const dollar = 1_000_000_000
export const policy = Object.freeze({
  attemptLimit: 20,
  entrants: 8,
  days: 12,
  cupPlaces: 4,
  minutes: 15,
  calls: 32,
  windowCents: 30,
  computeCents: 2000,
  contingencyCents: 1500,
})

export function forecast() {
  const {
    attemptLimit,
    entrants,
    days,
    cupPlaces,
    windowCents,
    computeCents,
    contingencyCents,
  } = policy
  const windows = {
    trials: 2 * attemptLimit,
    identity: entrants,
    opening: 2 * entrants,
    revisions: (days - 1) * entrants,
    semifinals: cupPlaces,
    final: 2,
    midFinal: 2,
    technicalReserve: entrants,
  }
  const units = Object.values(windows).reduce((a, b) => a + b, 0)
  const inferenceCents = units * windowCents
  const totalCents = inferenceCents + computeCents + contingencyCents
  return {
    windows,
    units,
    inferenceCents,
    computeCents,
    contingencyCents,
    totalCents,
  }
}

// One integer unit is $0.000000001. Include the fixed per-request charge and
// allocate the 5.5% purchase fee once. No cache savings or unpriced extras.
export function charge(rate, input, output) {
  const scaled =
    (input * rate.inputNano + output * rate.outputNano + rate.fixedNano) * 1055
  assert(Number.isSafeInteger(scaled) && scaled >= 0, "Unsafe request price")
  return Math.ceil(scaled / 1000)
}

export function validateRate(rate) {
  assert.deepEqual(Object.keys(rate).sort(), [
    "fixedNano",
    "inputNano",
    "outputNano",
  ])
  for (const n of Object.values(rate)) assert(Number.isSafeInteger(n) && n >= 0)
  assert(rate.inputNano && rate.outputNano)
  charge(rate, limits.input, limits.output)
  return { ...rate }
}

export function windowEstimate(plan, profiles) {
  // Only the simulated transports implement this version until Session 2.
  assert(
    plan.version === version &&
      plan.fixture === true &&
      profiles.every((p) => p.fixture),
  )
  assert(
    [2, policy.days].includes(plan.days) && profiles.length <= policy.entrants,
  )
  assert(plan.days === 2 || profiles.length === policy.entrants)
  assert.deepEqual(
    Object.keys(plan)
      .sort()
      .filter((k) => k !== "policy"),
    ["days", "entries", "fixture", "version"],
  )
  assert((plan.policy ?? "A") === "A")
  const f = forecast()
  return {
    version,
    profiles,
    days: plan.days,
    calls: policy.calls,
    openingCalls: policy.calls * 2,
    cup: 3,
    windowNano: policy.windowCents * (dollar / 100),
    ceilingNano: f.totalCents * (dollar / 100),
    ceilingUsd: f.totalCents / 100,
    admit: f.totalCents < 10000,
  }
}

export function metered(budget) {
  if (budget?.version === undefined) return false
  assert.equal(budget.version, version, "Unknown budget version")
  return true
}

const ordinary = policy.windowCents * (dollar / 100)
const multiplier = (turn) => (turn.day === 1 ? 2 : 1)

// Only concurrent requests in this process may coexist. A loaded reservation
// has no in-flight owner and must be reconciled, even on a different seat.
const inFlight = new WeakSet()
export function requireIdle(turn) {
  assert(
    !turn.usage.some((row) => inFlight.has(row)),
    "Provider dispatch still running",
  )
}
export function startDispatch(row) {
  assert(row.status === "outstanding" && !inFlight.has(row))
  inFlight.add(row)
  return () => inFlight.delete(row)
}

export function bindWindows(season, budget) {
  assert(
    metered(budget) &&
      season.s.stage === "ready" &&
      season.config.rehearsal &&
      season.config.openingMinutes === 30 &&
      budget.days === season.config.days,
  )
  assert.deepEqual(
    budget.profiles.map((p) => p.model),
    season.config.roster.map((r) => r.model),
  )
  const config = { budget, policy: "A" }
  if (season.s.authors) assert.deepEqual(season.s.authors, config)
  else {
    season.s.authors = config
    season.save()
  }
}

// All windows live in state.json, including pre-season work. Only the
// director can create a support slot. Reopening a slot never renews it.
export function supportWindow(season, kind, slot, profile) {
  const { s } = season
  const capacities = {
    trial: policy.attemptLimit * 2,
    identity: policy.entrants,
    technical: policy.entrants,
  }
  assert(
    Object.hasOwn(capacities, kind) &&
      Number.isSafeInteger(slot) &&
      slot >= 1 &&
      slot <= capacities[kind],
  )
  assert(metered(s.authors.budget) && profile.fixture === true)
  assert(s.stage === "ready" || (kind === "technical" && s.stage === "open"))
  validateRate(profile.rate)
  const windows = (s.support ??= [])
  const prior = windows.find((w) => w.kind === kind && w.slot === slot)
  if (prior) {
    assert.deepEqual(prior.profile, profile)
    return prior
  }
  if (kind === "trial") {
    // Consecutive odd/even slots are the two sessions of one attempt.
    if (slot % 2 === 0) {
      const first = windows.find((w) => w.kind === kind && w.slot === slot - 1)
      assert(first?.locked !== undefined)
      assert.deepEqual(first.profile, profile)
    }
  }
  if (kind === "identity")
    assert.deepEqual(s.authors.budget.profiles[slot - 1], profile)
  requireSettled(s)
  const started = season.clock()
  const turn = {
    kind,
    slot,
    profile: globalThis.structuredClone(profile),
    session: randomUUID(),
    started,
    deadline: started + policy.minutes * 60000,
    usage: [],
  }
  windows.push(turn)
  season.save()
  return turn
}

export function closeSupport(season, turn) {
  assert(season.s.support.includes(turn) && turn.locked === undefined)
  requireSettled(season.s)
  turn.locked = Math.min(turn.deadline, season.clock())
  season.save()
}

function turns(s) {
  return [...(s.support ?? []), ...s.days.flatMap((day) => Object.values(day))]
}

function totals(turn) {
  let spent = 0,
    held = 0
  for (const row of turn.usage) {
    assert(Number.isSafeInteger(row.reservedNano) && row.reservedNano > 0)
    if (row.costNano === null) {
      assert(["outstanding", "uncertain"].includes(row.status))
      held += row.reservedNano
    } else {
      assert(
        ["received", "not-billed"].includes(row.status) &&
          Number.isSafeInteger(row.costNano) &&
          row.costNano >= 0 &&
          row.costNano <= row.reservedNano,
      )
      spent += row.costNano
    }
  }
  const remainingNano = multiplier(turn) * ordinary - spent - held
  assert(
    Number.isSafeInteger(remainingNano) &&
      remainingNano >= 0 &&
      turn.usage.length <= policy.calls * multiplier(turn),
    "Invalid window totals",
  )
  return { spent, held, remainingNano }
}

// Other seats may have live requests. A reservation left by a dead
// director has no owner and blocks recovery until its receipt is verified.
export function requireReconciled(s) {
  if (!metered(s.authors?.budget)) return
  windowBalance(s)
  for (const t of turns(s)) {
    assert(
      !t.usage.some(
        (r) =>
          r.costNano === null &&
          (r.status !== "outstanding" || !inFlight.has(r)),
      ),
      "Reconcile provider holds first",
    )
  }
}

// Reserve the entire 32,768-token input envelope (including framing).
// A transport must guarantee this bound. Never estimate from average usage.
export function allowance(turn, rate) {
  const { remainingNano, held } = totals(turn)
  const remainingCalls = policy.calls * multiplier(turn) - turn.usage.length
  let output = 0
  if (remainingCalls && !held && turn.locked === undefined) {
    let high = limits.output
    while (output < high) {
      const mid = Math.ceil((output + high) / 2)
      if (charge(rate, limits.input, mid) <= remainingNano) output = mid
      else high = mid - 1
    }
  }
  return { remainingCalls, remainingNano, maxOutputTokens: output }
}

export function windowBalance(s) {
  const b = s.authors.budget
  const f = forecast()
  assert(
    metered(b) &&
      b.admit &&
      b.ceilingNano === f.totalCents * 10_000_000 &&
      b.ceilingUsd === b.ceilingNano / dollar &&
      b.windowNano === ordinary &&
      b.calls === policy.calls &&
      b.openingCalls === policy.calls * 2,
  )
  const pending = []
  let spent = 0,
    held = 0,
    released = 0,
    allocated = 0
  for (const t of turns(s)) {
    const v = totals(t)
    allocated += ordinary * multiplier(t)
    spent += v.spent
    held += v.held
    if (t.locked !== undefined) released += v.remainingNano
    for (const r of t.usage) {
      if (r.costNano === null)
        pending.push({
          requestId: r.requestId,
          status: r.status,
          reservedNano: r.reservedNano,
        })
    }
  }
  assert(
    allocated <= f.inferenceCents * 10_000_000,
    "Edition allocation exhausted",
  )
  const upper = b.ceilingNano - released
  return {
    version,
    simulated: true,
    knownFeesUsd: spent / dollar,
    heldUsd: held / dollar,
    uncertainRequests: pending.length,
    pending,
    remainingReserveUsd: (upper - spent - held) / dollar,
    upperUsd: upper / dollar,
  }
}

export function requireSettled(s) {
  if (metered(s.authors?.budget))
    assert(
      !windowBalance(s).uncertainRequests,
      "Reconcile provider holds first",
    )
}

export function hold(season, turn, p) {
  const { s } = season
  assert(metered(s.authors.budget) && p.fixture === true)
  season.writable(turn)
  if (turn.kind) {
    assert(s.support.includes(turn))
    assert.deepEqual(turn.profile, p)
  } else {
    assert.equal(s.stage, "open")
    const team = season.active.find((id) => season.current[id] === turn)
    assert(
      team &&
        turn.day === season.day &&
        season.day <= s.authors.budget.days + 3,
    )
    assert.deepEqual(s.authors.budget.profiles[season.teams.indexOf(team)], p)
  }
  assert.equal(
    turn.deadline - turn.started,
    policy.minutes * 60000 * multiplier(turn),
  )
  requireReconciled(s)
  assert(!turn.providerStop, "Provider turn stopped")
  const { maxOutputTokens } = allowance(turn, p.rate)
  assert(maxOutputTokens > 0, "Window exhausted or request pending")
  const row = {
    requestId: turn.session + "/" + (turn.usage.length + 1),
    at: season.clock(),
    provider: p.transport,
    model: p.model,
    rate: validateRate(p.rate),
    maxOutputTokens,
    reservedNano: charge(p.rate, limits.input, maxOutputTokens),
    costNano: null,
    status: "outstanding",
  }
  assert(row.at < turn.deadline)
  turn.usage.push(row)
  season.save()
  return row
}

// A normalized receipt contains total input and output, including any cached
// and reasoning subsets. Only confirmed non-dispatch may release a whole hold.
export function settleHold(row, receipt) {
  assert(
    row.costNano === null && ["outstanding", "uncertain"].includes(row.status),
    "Duplicate settlement",
  )
  assert.equal(receipt.requestId, row.requestId, "Wrong request")
  if (receipt.notBilled === true) {
    assert.deepEqual(Object.keys(receipt).sort(), ["notBilled", "requestId"])
    Object.assign(row, { status: "not-billed", costNano: 0, costUsd: 0 })
    return
  }
  assert.deepEqual(Object.keys(receipt).sort(), [
    "inputTokens",
    "outputTokens",
    "requestId",
  ])
  const { inputTokens: i, outputTokens: o } = receipt
  assert(Number.isSafeInteger(i) && i > 0 && i <= limits.input)
  assert(Number.isSafeInteger(o) && o >= 0 && o <= row.maxOutputTokens)
  const costNano = charge(validateRate(row.rate), i, o)
  assert(costNano <= row.reservedNano, "Charge exceeds reservation")
  Object.assign(row, {
    inputTokens: i,
    outputTokens: o,
    costNano,
    costUsd: costNano / dollar,
    status: "received",
  })
}

export function reconcileHold(season, receipt) {
  assert(metered(season.s.authors.budget))
  const rows = turns(season.s)
    .flatMap((t) => t.usage)
    .filter((r) => r.requestId === receipt.requestId)
  assert(rows.length === 1, "Unknown or ambiguous request")
  const [row] = rows
  assert(!inFlight.has(row))
  assert(
    row.status === "uncertain" ||
      (row.status === "outstanding" &&
        season.s.support?.some((t) => t.usage.includes(row))),
    "Reconcile interrupted work first",
  )
  settleHold(row, receipt)
  row.reconciledAt = season.clock()
  season.save()
  return windowBalance(season.s)
}
