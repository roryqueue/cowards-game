import { metrics } from "./metrics.mjs"
// Operator-only accounting. Never include these records in public releases.
import { seats, state, read, turnPath } from "./store.mjs"
export function usage(dir) {
  const st = state(dir)
  return Array.from({ length: st.day }, (_, i) =>
    seats.map((s) => {
      const t = read(turnPath(dir, i + 1, s))
      const stats = metrics(turnPath(dir, i + 1, s))
      return {
        day: i + 1,
        team: st.teams[s].name,
        seconds: t.finished
          ? Math.round((t.finished - t.started - (t.paused ?? 0)) / 1000)
          : null,
        saved: !!t.entry,
        carried: t.entry?.carried ?? false,
        requests: stats?.calls ?? t.calls,
        tools: stats?.byTool,
        failures: stats?.failures,
        launches: t.practice.filter((p) => p.id).length,
        reviewed: t.practice.filter((p) => p.matchId).length,
        unconfirmed: t.practice.filter((p) => !p.id && !p.failed).length,
        scoutReads: stats
          ? (stats.byTool.scout?.calls ?? 0)
          : (t.actions?.scout ?? null),
        replayReads: stats
          ? (stats.byTool.replay?.calls ?? 0)
          : (t.actions?.replay ?? null),
      }
    }),
  ).flat()
}
