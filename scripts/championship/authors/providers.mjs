import assert from "node:assert/strict"
import { Buffer } from "node:buffer"
import process from "node:process"
import { setTimeout, clearTimeout } from "node:timers"

import {
  limits,
  metered,
  validateRate,
  windowEstimate,
  windowBalance,
  hold,
  startDispatch,
  settleHold,
} from "./window-budget.mjs"

export const hosted = "gpt-5-mini-2025-08-07"
export const candidate = "gpt-5.4-mini-2026-03-17"
export { limits }
export const prices = {
  date: "2026-12-18",
  model: hosted,
  input: 0.25,
  cached: 0.025,
  output: 2,
}
const currentPrices = {
  date: "2026-12-18",
  model: candidate,
  input: 0.75,
  cached: 0.075,
  output: 4.5,
}
const count = (n) => Number.isSafeInteger(n) && n >= 0
const money = (n) => Number.isFinite(n) && n >= 0
export function profile(entry, fixture = false) {
  const { model, transport, digest } = entry
  assert(
    typeof model === "string" && /^[a-z0-9][a-z0-9._:/-]{0,95}$/i.test(model),
  )
  assert(["responses", "ollama"].includes(transport))
  if (!fixture) {
    if (transport === "responses") assert([hosted, candidate].includes(model))
    else assert(/^[0-9a-f]{64}$/.test(digest) && !/cloud/i.test(model))
  }
  return {
    model,
    transport,
    ...(transport === "ollama"
      ? { digest, think: false, context: 40960 }
      : { effort: "low", context: 400000 }),
    ...limits,
    fixture,
  }
}
export function usage(input, cached, output, reasoning) {
  assert(
    count(input) &&
      count(output) &&
      input <= limits.input &&
      output <= limits.output,
  )
  assert(cached == null || (count(cached) && cached <= input))
  assert(reasoning == null || (count(reasoning) && reasoning <= output))
  return {
    inputTokens: input,
    cachedTokens: cached ?? null,
    uncachedTokens: cached == null ? null : input - cached,
    outputTokens: output,
    reasoningTokens: reasoning ?? null,
    cacheWrites: null,
  }
}
export function cost(p, u) {
  if (p.fixture) return 0
  if (p.transport === "ollama") return 0 // API fee only. Local compute is budgeted separately.
  assert([hosted, candidate].includes(p.model))
  const rate = p.model === candidate ? currentPrices : prices
  if (!u || u.cachedTokens == null) return null
  return (
    (u.uncachedTokens * rate.input +
      u.cachedTokens * rate.cached +
      u.outputTokens * rate.output) /
    1e6
  )
}
const maximum = (p) => cost(p, usage(limits.input, 0, limits.output, null))
export function estimate(plan) {
  const {
    days,
    calls,
    qualification,
    cup,
    identity,
    computeUsd,
    contingencyUsd,
    entries,
    workload,
  } = plan
  assert(
    [2, 10, 12].includes(days) && entries.length >= 2 && entries.length <= 16,
  )
  if (metered(plan)) {
    assert(
      new Set(entries.map((e) => e.model.toLowerCase())).size ===
        entries.length,
    )
    return windowEstimate(
      plan,
      entries.map((e) => {
        assert(
          Object.keys(e).every((k) =>
            ["transport", "model", "digest", "rate"].includes(k),
          ),
        )
        if (e.transport === "ollama")
          assert(typeof e.digest === "string" && e.digest.length > 0)
        return { ...profile(e, true), rate: validateRate(e.rate) }
      }),
    )
  }
  assert(
    [calls, qualification, cup, identity].every((n) => count(n) && n > 0) &&
      cup >= (entries.length >= 12 ? 4 : 3),
  )
  assert(money(computeUsd) && money(contingencyUsd) && contingencyUsd > 0)
  assert(
    new Set(entries.map((p) => p.model.toLowerCase())).size === entries.length,
  )
  const profiles = entries.map((entry) => profile(entry, plan.fixture === true))
  const sessions = days + qualification + cup + identity + (days === 2 ? 1 : 0)
  const { openingCalls = calls, retryCalls = 0 } = plan
  assert(count(openingCalls) && openingCalls >= calls && count(retryCalls))
  const totalCalls = (sessions - 1) * calls + openingCalls + retryCalls
  const worst = profiles.reduce((s, p) => s + maximum(p) * totalCalls, 0)
  const assumed =
    workload && usage(workload.input, workload.cached, workload.output, null)
  const projected = (u) =>
    u && u.cachedTokens != null
      ? profiles.reduce(
          (s, p) => s + cost(p, u) * totalCalls,
          computeUsd + contingencyUsd,
        )
      : null
  const ceilingUsd = worst + computeUsd + contingencyUsd
  return {
    profiles,
    prices: profiles.some((p) => !p.fixture && p.model === candidate)
      ? currentPrices
      : prices,
    ...(profiles.some(
      (p) => !p.fixture && p.transport === "responses" && p.model === hosted,
    )
      ? { unavailable: [hosted] }
      : {}),
    ...(openingCalls !== calls ? { openingCalls } : {}),
    ...(retryCalls ? { retryCalls } : {}),
    calls,
    days,
    qualification,
    cup,
    identity,
    computeUsd,
    contingencyUsd,
    expectedUsd: projected(assumed),
    cacheMissUsd: projected(
      assumed && usage(workload.input, 0, workload.output, null),
    ),
    ceilingUsd,
    admit: ceilingUsd < 100,
  }
}

// Reserve every future session before the first dispatch. Mutations are
// synchronous under the single director lock, including while peers await I/O.
export function callLimit(budget, day) {
  return day === 1 ? (budget.openingCalls ?? budget.calls) : budget.calls
}
export function reserve(season, team, p) {
  const { budget } = season.s.authors
  assert(budget.admit && budget.ceilingUsd < 100)
  assert.deepEqual(p, budget.profiles[season.teams.indexOf(team)])
  assert(
    season.s.stage === "open" &&
      season.day <= budget.days + (season.config?.edition ? budget.cup : 0),
  )
  const turn = season.current[team]
  season.writable(turn)
  if (metered(budget)) return hold(season, turn, p)
  assert(
    !turn.providerStop &&
      !turn.usage.some(
        (u) =>
          u.provider &&
          (u.status === "outstanding" ||
            u.status === "uncertain" ||
            u.costUsd === null),
      ),
    "Provider turn stopped or billing unresolved",
  )
  const calls = turn.usage.filter((u) => u.provider)
  assert(
    calls.length < callLimit(budget, season.day),
    "Call allowance exhausted",
  )
  const row = {
    requestId: turn.session + "/" + (turn.usage.length + 1),
    at: season.clock(),
    provider: p.transport,
    model: p.model,
    reservedUsd: maximum(p),
    costUsd: null,
    status: "outstanding",
  }
  turn.usage.push(row)
  season.save()
  return row
}
export function balance(s) {
  const b = s.authors.budget
  if (metered(b)) return windowBalance(s)
  const rows = s.days.flatMap((d) =>
    Object.values(d).flatMap((t) => t.usage.filter((u) => u.provider)),
  )
  const spent = rows.reduce((n, r) => n + (r.costUsd ?? 0), 0)
  const held = rows.filter((r) => r.costUsd === null)
  const future = b.ceilingUsd - rows.reduce((n, r) => n + r.reservedUsd, 0)
  const uncertain = held.reduce((n, r) => n + r.reservedUsd, 0)
  return {
    knownFeesUsd: spent,
    uncertainRequests: held.length,
    heldUsd: uncertain,
    remainingReserveUsd: future,
    upperUsd: future + spent + uncertain,
  }
}

const local = "http://127.0.0.1:11434/api"
export async function connect(p, signal, double) {
  assert.equal(p.fixture, !!double)
  const request = double ?? globalThis.fetch
  if (!double) {
    if (p.transport === "responses")
      assert.equal(p.model, candidate, "Retired hosted snapshot")
    assert(
      process.env.CG_AUTHORIZED_MODEL?.split(",").includes(p.model),
      "Explicit live model authorization required",
    )
    if (p.transport === "ollama") {
      const response = await request(local + "/tags", {
        signal,
        redirect: "error",
      })
      assert(response.ok)
      const tag = (await response.json()).models.find((m) => m.name === p.model)
      assert(
        tag && tag.digest === p.digest && !tag.remote_host && !tag.remote_model,
      )
    } else assert(process.env.OPENAI_API_KEY)
  }
  return async (messages, outputLimit = limits.output) => {
    assert(
      count(outputLimit) && outputLimit > 0 && outputLimit <= limits.output,
    )
    assert(Buffer.byteLength(JSON.stringify(messages)) <= limits.bytes)
    const remote = p.transport === "responses"
    const body = remote
      ? {
          model: p.model,
          input: messages,
          store: false,
          reasoning: { effort: p.effort },
          max_output_tokens: outputLimit,
          text: { format: { type: "json_object" } },
        }
      : {
          model: p.model,
          messages,
          stream: false,
          think: p.think,
          format: "json",
          options: { num_ctx: p.context, num_predict: outputLimit },
        }
    const headers = { "Content-Type": "application/json" }
    if (remote && !double)
      headers.Authorization = "Bearer " + process.env.OPENAI_API_KEY
    const response = await request(
      remote ? "https://api.openai.com/v1/responses" : local + "/chat",
      {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
        redirect: "error",
      },
    )
    if (!response.ok) throw failure("provider")
    const r = await response.json()
    if (r.model !== p.model) throw failure("identity")
    if (
      r.done_reason === "content_filter" ||
      r.incomplete_details?.reason === "content_filter" ||
      r.output?.some(
        (item) =>
          item.type === "message" &&
          item.content?.some((part) => part.type === "refusal"),
      )
    ) {
      // Refusal ends the turn even when the receipt is absent or invalid.
      // Only a fully validated charge may release a reservation.
      let receipt = null
      if (remote && r.usage) {
        try {
          receipt = responseUsage(r, p.rate)
        } catch {
          // An uncertain charge stays held until a verified receipt arrives.
        }
      }
      return { refused: true, usage: receipt }
    }
    if (remote) {
      assert(r.status === "completed")
      const text = r.output
        .flatMap((x) => (x.type === "message" ? x.content : []))
        .filter((c) => c.type === "output_text")
      assert(text.length === 1)
      try {
        return { text: text[0].text, usage: responseUsage(r, p.rate) }
      } catch {
        throw failure("billing")
      }
    }
    if (p.rate)
      assert(
        Object.keys(r).every((k) =>
          [
            "model",
            "done",
            "done_reason",
            "message",
            "prompt_eval_count",
            "prompt_eval_cached_count",
            "eval_count",
          ].includes(k),
        ),
      )
    assert(
      r.done === true &&
        r.done_reason === "stop" &&
        typeof r.message.content === "string",
    )
    return {
      text: r.message.content,
      usage: usage(
        r.prompt_eval_count,
        r.prompt_eval_cached_count,
        r.eval_count,
        null,
      ),
    }
  }
}

function responseUsage(r, meteredProfile) {
  const u = r.usage
  if (meteredProfile) {
    assert(
      Object.keys(r).every((k) =>
        ["model", "status", "output", "usage"].includes(k),
      ),
    )
    assert(
      Object.keys(u).every((k) =>
        [
          "input_tokens",
          "output_tokens",
          "input_tokens_details",
          "output_tokens_details",
          "total_tokens",
        ].includes(k),
      ),
    )
    assert(
      Object.keys(u.input_tokens_details ?? {}).every(
        (k) => k === "cached_tokens",
      ),
    )
    assert(
      Object.keys(u.output_tokens_details ?? {}).every(
        (k) => k === "reasoning_tokens",
      ),
    )
    if (u.total_tokens !== undefined)
      assert.equal(u.total_tokens, u.input_tokens + u.output_tokens)
  }
  return usage(
    u.input_tokens,
    u.input_tokens_details?.cached_tokens,
    u.output_tokens,
    u.output_tokens_details?.reasoning_tokens,
  )
}

function failure(reason) {
  const message =
    reason === "expired"
      ? "Locked or expired"
      : reason === "identity"
        ? "Unexpected model or turn identity"
        : reason === "refusal"
          ? "Provider refusal"
          : "Provider interrupted or incompatible"
  return Object.assign(Error(message), { reason })
}

// Adapter boundary for an authenticated stream. The adapter owns the
// connection and verifies identity outside model output. No prompt, dispatch
// capability or replacement turn is passed to reconnect.
export async function receiveTurn(season, team, binding, stream) {
  const turn = season.current[team]
  const { session, thread, turnId, model, isolation } = binding
  const expected = { session, thread, turnId, model, isolation }
  const check = () => {
    if (
      !thread ||
      !turnId ||
      !isolation ||
      turn !== season.current[team] ||
      turn.session !== session ||
      turn.providerStop ||
      model !==
        season.s.authors.budget.profiles[season.teams.indexOf(team)].model ||
      isolation !== season.s.authors.image ||
      stream.authenticated !== true ||
      !Object.keys(expected).every(
        (key) => stream.identity[key] === expected[key],
      )
    )
      throw failure("identity")
    season.writable(turn)
  }
  check()
  let result = await stream.receive()
  check()
  if (result.refused) return result
  if (result.retryableDisconnect === true) {
    await stream.reconnect(Object.freeze(expected))
    check()
    result = await stream.receive()
    check()
    if (result.retryableDisconnect && !result.refused)
      throw failure("transport")
  }
  return result
}

function recordUsage(row, p, receipt, windowed) {
  const { inputTokens, cachedTokens, outputTokens, reasoningTokens } = receipt
  const checked = usage(
    inputTokens,
    cachedTokens,
    outputTokens,
    reasoningTokens,
  )
  if (windowed) {
    assert.deepEqual(receipt, checked)
    settleHold(row, {
      requestId: row.requestId,
      inputTokens,
      outputTokens,
    })
    Object.assign(row, checked)
  } else {
    const fee = cost(p, checked)
    assert(fee === null || fee <= row.reservedUsd)
    Object.assign(row, checked, { costUsd: fee, status: "received" })
  }
}

function failureReason(error, refused, expired) {
  if (refused) return "refusal"
  if (
    ["refusal", "identity", "provider", "billing", "expired"].includes(
      error?.reason,
    )
  )
    return error.reason
  return expired ? "expired" : "transport"
}

export async function infer(season, team, p, send, messages) {
  const bytes = Buffer.byteLength(JSON.stringify(messages))
  assert(bytes <= limits.bytes)
  const windowed = metered(season.s.authors.budget)
  const turn = typeof team === "string" ? season.current[team] : team
  const row =
    typeof team === "string" ? reserve(season, team, p) : hold(season, team, p)
  const endDispatch = startDispatch(row)
  let timer,
    refused = false
  try {
    row.requestBytes = bytes
    season.save()
    // Even an adapter that loses its callback must leave a durable hold at
    // expiry. Never redispatch on a missing response.
    const remaining = turn.deadline - season.clock()
    if (remaining <= 0) throw failure("expired")
    const result = await Promise.race([
      send(messages, row.maxOutputTokens),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(failure("expired")), remaining)
      }),
    ])
    refused = result.refused === true
    if (!refused) {
      assert(typeof result.text === "string")
      row.responseBytes = Buffer.byteLength(result.text)
    }
    if (result.usage) {
      try {
        recordUsage(row, p, result.usage, windowed)
      } catch {
        throw failure("billing")
      }
    }
    if (refused) throw failure("refusal")
    if ((windowed ? row.costNano : row.costUsd) === null)
      throw failure("billing")
    if (season.clock() >= turn.deadline) throw failure("expired")
    return result.text
  } catch (error) {
    if (row.status === "outstanding") row.status = "uncertain"
    const reason = failureReason(
      error,
      refused,
      season.clock() >= turn.deadline,
    )
    // Verified settlement can resolve a disputed charge. It cannot reopen
    // a refused, expired, disconnected or misidentified turn.
    row.failure = reason
    if (!windowed || reason !== "billing") turn.providerStop = reason
    throw failure(reason)
  } finally {
    endDispatch()
    clearTimeout(timer)
    row.latencyMs = season.clock() - row.at
    row.providerQueueMs = null
    season.save()
  }
}
