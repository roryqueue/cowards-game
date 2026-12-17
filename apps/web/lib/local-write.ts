// One Workshop server per installation. This budget covers expensive writes,
// never replay, status reads or sign-out. The queue also checks active jobs in SQL.
const policies = {
  preview: { bytes: 512 * 1024, total: 180, player: 60 },
  coach: { bytes: 4096, total: 180, player: 60 },
  account: { bytes: 4096, total: 30, player: 0 },
  compiler: { bytes: 512 * 1024, total: 60, player: 15 },
  match: { bytes: 4096, total: 60, player: 12 },
  sprite: { bytes: 8192, total: 90, player: 30 },
  room: { bytes: 4096, total: 60, player: 12 },
}
type Work = keyof typeof policies
const minute = 60_000
export class WriteBudget {
  private windows = new Map<string, number[]>()
  admit(kind: Work, owner: string, now: number) {
    // Prune expired account keys. Global admission bounds the live key count.
    for (const [key, times] of this.windows) {
      while (times.length && times[0]! <= now - minute) times.shift()
      if (!times.length) this.windows.delete(key)
    }
    const policy = policies[kind]
    const all = this.windows.get(kind) ?? []
    const key = kind + ":" + owner
    const player = this.windows.get(key) ?? []
    if (
      all.length >= policy.total ||
      (policy.player && player.length >= policy.player)
    )
      return false
    all.push(now)
    this.windows.set(kind, all)
    if (policy.player) {
      player.push(now)
      this.windows.set(key, player)
    }
    return true
  }
}
const state = globalThis as typeof globalThis & {
  cowardsLocalWrites?: WriteBudget
}

export async function readWriteBody(
  request: Request,
  kind: Work,
  owner: string,
): Promise<Record<string, unknown> | Response> {
  const bad = () =>
    Response.json({ error: "Expected a JSON object." }, { status: 400 })
  try {
    let body: unknown
    if (process.env.COWARDS_LOCAL_WORKSHOP !== "1") body = await request.json()
    else {
      const budget = (state.cowardsLocalWrites ??= new WriteBudget())
      if (!budget.admit(kind, owner, Date.now()))
        return Response.json(
          { error: "Too many requests. Try again in a minute." },
          { status: 429, headers: { "Retry-After": "60" } },
        )
      const max = policies[kind].bytes
      const tooLarge = () =>
        Response.json({ error: "Request is too large." }, { status: 413 })
      if (Number(request.headers.get("content-length")) > max) return tooLarge()
      const reader = request.body?.getReader()
      if (!reader) return bad()
      let bytes = 0
      let text = ""
      const decoder = new TextDecoder("utf-8", { fatal: true })
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > max) {
          void reader.cancel().catch(() => {})
          return tooLarge()
        }
        text += decoder.decode(value, { stream: true })
      }
      body = JSON.parse(text + decoder.decode())
    }
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : bad()
  } catch {
    return bad()
  }
}
