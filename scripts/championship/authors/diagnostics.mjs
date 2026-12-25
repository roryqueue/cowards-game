// A projection for the operator. Never include free text, payloads or IDs.
const integer = (n) => (Number.isSafeInteger(n) ? n : null)
const reasons = new Set([
  "malformed-json",
  "schema",
  "strategy-invalid",
  "transport",
  "compiler",
  "deadline",
  "refusal",
  "resource-limit",
  "evidence-mismatch",
  "unknown",
])
const exits = new Set([
  "success",
  "exit",
  "signal",
  "launch",
  "interrupted",
  "rejected",
  "unknown",
])

export function toolFailure(error, parsed) {
  if (!parsed && error instanceof SyntaxError) return "malformed-json"
  if (error.message === "Strategy rejected") return "strategy-invalid"
  if (error.code === "ERR_ASSERTION" || error.message === "Unsupported tool")
    return "schema"
  if (error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
    return "resource-limit"
  return "unknown"
}

function providerReason(row) {
  switch (row.failure) {
    case "expired":
      return "deadline"
    case "transport":
      return "transport"
    case "refusal":
      return "refusal"
    case "billing":
    case "identity":
      return "evidence-mismatch"
    default:
      return row.status === "received" && !row.failure ? null : "unknown"
  }
}
function workerReason(event) {
  if (event.status === "expired") return "deadline"
  if (event.status === "quarantined") return "evidence-mismatch"
  if (event.disposition === "invalid") return "strategy-invalid"
  if (event.status === "rejected") return "schema"
  if (event.status === "ok") return null
  if (event.workerExit === "overflow") return "resource-limit"
  if (event.workerExit === "exit" && event.action !== "practice")
    return "compiler"
  return "unknown"
}

export function diagnostics(state) {
  const rows = []
  function session(t, day, seat) {
    function add(
      phase,
      attempt,
      reason,
      bytes,
      start,
      elapsed,
      exit,
      returned,
    ) {
      const remaining =
        integer(t.deadline) !== null && integer(start) !== null
          ? Math.max(0, t.deadline - start)
          : null
      rows.push({
        day,
        seat,
        phase,
        attempt,
        reason: reason === null || reasons.has(reason) ? reason : "unknown",
        requestBytes: integer(bytes),
        elapsedMs: integer(elapsed),
        remainingAtStartMs: remaining,
        exit: exits.has(exit) ? exit : "unknown",
        returned: typeof returned === "boolean" ? returned : null,
      })
    }
    let number = 0
    for (const row of t.usage ?? []) {
      if (!row.provider) continue
      const reason = providerReason(row)
      add(
        "provider",
        ++number,
        reason,
        row.requestBytes,
        row.at,
        row.latencyMs,
        reason ? "unknown" : "success",
        row.status === "received" ? true : null,
      )
      if (row.toolStatus) {
        const failure =
          row.toolStatus === "quarantined"
            ? "evidence-mismatch"
            : (row.toolReason ??
              (row.toolError || row.toolStatus !== "settled"
                ? "unknown"
                : null))
        add(
          "tool",
          number,
          failure,
          row.responseBytes,
          row.toolStarted,
          row.toolMs,
          failure ? "rejected" : "success",
          row.toolStatus === "settled" ? true : null,
        )
      }
    }
    const attempts = { compile: 0, practice: 0 }
    for (const e of t.activity ?? []) {
      if (!["candidate", "submit", "practice"].includes(e.action)) continue
      const phase = e.action === "practice" ? "practice" : "compile"
      add(
        phase,
        ++attempts[phase],
        workerReason(e),
        e.worker?.bytes,
        e.started,
        e.ended - e.started,
        e.workerExit ?? (e.status === "ok" ? "success" : e.status),
        e.returned,
      )
    }
  }
  state.days.forEach((d, i) =>
    Object.values(d).forEach((t, j) => session(t, i + 1, j + 1)),
  )
  state.support?.forEach((t, j) => session(t, 0, j + 1))
  return rows
}
