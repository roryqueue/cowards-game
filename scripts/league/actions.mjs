import {
  soloPracticeCondition,
  revisionCallbacks,
  revisionCoordinates,
  revisionOrders,
  revisionVisibility,
} from "@cowards/spec"
import { measured } from "./metrics.mjs"
import { readFileSync } from "node:fs"
import { setTimeout as wait } from "node:timers/promises"
import {
  Problem,
  readActivation,
  readDiagnostics,
  readSetup,
  compactComparison,
  readQuery,
} from "../../apps/mcp/workshop.ts"
import * as c from "../../apps/mcp/contracts.ts"
import { day, parseArgs, scout, tools } from "../../apps/mcp/league.mjs"
import {
  seats,
  account,
  allowance,
  read,
  write,
  state,
  turnPath,
  locked,
  releasePath,
} from "./store.mjs"

function check(ok, msg) {
  if (!ok) throw new Problem(msg)
}
// Count only recorded starts. A reserved or failed slot still costs a launch.
function coverage(slots) {
  const counts = {
    bottom: { first: 0, second: 0 },
    top: { first: 0, second: 0 },
  }
  for (const slot of slots)
    if (slot.id && slot.matchId && !slot.failed)
      counts[slot.startingSide ?? "bottom"][slot.initialInitiative ?? "first"]++
  return counts
}

function inspectable(slot, training) {
  return (
    slot?.id &&
    slot.matchId &&
    !slot.failed &&
    slot.opponentRevisionId &&
    slot.seed &&
    ["top", "bottom"].includes(slot.startingSide) &&
    ["first", "second"].includes(slot.initialInitiative) &&
    ["smoke", "standard-cross"].includes(slot.arena) &&
    slot.seed ===
      soloPracticeCondition(slot.startingSide, slot.initialInitiative).seed &&
    (slot.local
      ? training && slot.id === slot.matchId
      : slot.matchId === "match:" + slot.id + ":0")
  )
}

function matched(slot, prior) {
  return (
    revisionCallbacks(prior.revision ?? "") ===
      revisionCallbacks(slot.revision ?? "") &&
    revisionCoordinates(prior.revision ?? "") ===
      revisionCoordinates(slot.revision ?? "") &&
    revisionOrders(prior.revision ?? "") ===
      revisionOrders(slot.revision ?? "") &&
    revisionVisibility(prior.revision ?? "") ===
      revisionVisibility(slot.revision ?? "") &&
    prior.local === slot.local &&
    prior.opponent === slot.opponent &&
    prior.opponentRevisionId === slot.opponentRevisionId &&
    prior.arena === slot.arena &&
    prior.startingSide === slot.startingSide &&
    prior.initialInitiative === slot.initialInitiative &&
    prior.seed === slot.seed
  )
}
export const rules = {
  callbacks: "author-v1",
  coordinateMode: "relative-v1",
  sourceFormat: "typescript",
  orderContract: "structured-v1",
  visibility: "stone-cover-v1",
}
export function author(dir, s, n, api, now = Date.now) {
  check(seats.includes(s) && day.safeParse(n).success, "Invalid seat or day")
  api ??= account(dir, s)
  const path = turnPath(dir, n, s)
  const reads = new Set([
    "read_packet",
    "status",
    "scout",
    "standings",
    "get_example",
    "replay",
    "query_replay",
    "practice_diagnostics",
    "inspect_activation",
    "practice_setup",
    "validate",
  ])
  return (name, input = {}) => measured(path, name, () => invoke(name, input))
  async function invoke(name, input) {
    check(Object.hasOwn(tools, name), "Unknown league action. See start.tools.")
    let args
    try {
      args = parseArgs(name, input)
    } catch (e) {
      const issue = e.issues?.[0]
      throw new Problem(
        "Invalid " +
          name +
          " request. " +
          (issue?.path.join(".") || "arguments") +
          " — " +
          (issue?.message ?? "Check fields."),
        { code: "invalid_request" },
      )
    }
    // A lost or invalid acknowledgement cannot establish whether a remote
    // write took effect. Never resend it or present it as a validation error.
    const dispatch = async (route, schema, body) => {
      try {
        return await api.requestData(route, schema, body)
      } catch (e) {
        const status = e instanceof Problem && e.details.status
        if (status >= 400 && status < 500 && status !== 408) throw e
        throw new Problem(
          "Write outcome unknown. Do not repeat. Check status and ask the operator to reconcile.",
          { code: "ambiguous_write" },
        )
      }
    }
    const run = async () => {
      const st = state(dir)
      const settings = {
        ...rules,
        callbacks: st.callbacks ?? "classic",
        coordinateMode: st.coordinateMode ?? "global-v1",
      }
      if (st.day !== n || st.stage !== "open")
        throw new Problem("This matchday is closed.", { code: "closed" })
      const turn = read(path)
      const reviewing = st.challenge && n > 1
      const previous = () => read(turnPath(dir, n - 1, s))
      const save = () => write(path, turn)
      // Re-read under lock only to merge successful review evidence. A slow
      // public projection must never overwrite a newer selection or reopen a turn.
      const record = (update) =>
        locked(
          path,
          async () => {
            const latest = read(path)
            if (
              latest.finished ||
              latest.started === null ||
              now() >= latest.started + allowance(latest)
            )
              throw new Problem(
                "Turn expired or locked during review. Check status.",
                { code: latest.finished ? "locked" : "expired" },
              )
            if (update(latest)) write(path, latest)
          },
          true,
        )
      const left = () =>
        turn.finished
          ? 0
          : turn.started === null
            ? allowance(turn)
            : Math.max(0, turn.started + allowance(turn) - now())
      // Only accepted submissions for this seat in this season qualify. Keep
      // superseded entries private, including revisions replaced on the same day.
      const personal = new Map(),
        names = new Map(),
        missing = new Set(),
        starts = []
      // Keep practice identities separate from mutable labels and entry selection.
      if (!reads.has(name) || name === "status" || args.revisionId) {
        for (let d = 1; d <= n; d++) {
          const history = d === n ? turn : read(turnPath(dir, d, s))
          for (const entry of [...(history.submissions ?? []), history.entry]) {
            if (entry)
              personal.set(entry.id, { ...personal.get(entry.id), ...entry })
          }
          for (const [id, label] of Object.entries(history.names ?? {}))
            names.set(id, label)
          for (const [i, p] of (history.practice ?? []).entries())
            if (inspectable(p, st.training)) {
              starts.push({
                day: d,
                slot: i + 1,
                revisionId: p.revision,
                matchId: p.matchId,
                coordinateMode: revisionCoordinates(p.revision ?? ""),
                opponentCoordinates: revisionCoordinates(p.opponentRevisionId),
                opponentRevisionId: p.opponentRevisionId,
                seed: p.seed,
                repeat: {
                  arena: p.arena,
                  opponent: p.opponent,
                  startingSide: p.startingSide,
                  initialInitiative: p.initialInitiative,
                },
              })
            } else if (p.matchId || p.failed) missing.add(p.revision)
        }
      }
      const status = () => ({
        day: n,
        callbacks: settings.callbacks,
        coordinateMode: settings.coordinateMode,
        seat: s,
        started: turn.started !== null,
        secondsLeft: Math.ceil(left() / 1000),
        locked: !!turn.finished,
        expired: !turn.finished && turn.started !== null && left() === 0,
        selectedTested:
          !!turn.entry && starts.some((p) => p.revisionId === turn.entry.id),
        candidateCount: personal.size,
        ...(args.index &&
          name === "status" && {
            index: [...personal.keys()].map((revisionId) => ({
              revisionId,
              label: names.get(revisionId) ?? null,
              tests: starts.filter((p) => p.revisionId === revisionId).length,
            })),
          }),
        practiceRemaining: 4 - turn.practice.length,
        deadline:
          turn.started === null
            ? null
            : new Date(turn.started + allowance(turn)).toISOString(),
        ...(reviewing && {
          review: {
            day: n - 1,
            standings: !!turn.readStandings,
            reviewed: (turn.reviewed ?? []).map((r) => r.matchId),
            replaysRemaining: Math.max(0, 2 - (turn.reviewed?.length ?? 0)),
            changedPracticeRequired:
              !st.training &&
              !turn.practice.some((p) => p.changed && p.outcome),
            finishFields: ["weakness", "test", "decision"],
          },
        }),
        ...(name === "status" &&
          args.draft !== undefined && {
            draftMatches: [...personal.values()]
              .filter((e) => e.source === args.draft)
              .map((e) => e.id),
          }),
        ...(name === "status" &&
          (args.history || args.revisionId) && {
            candidates: [...personal.values()]
              .filter((e) => !args.revisionId || e.id === args.revisionId)
              .map((e) => ({
                revisionId: e.id,
                label: names.get(e.id) ?? null,
                selected: e.id === turn.entry?.id,
                missingEvidence: missing.has(e.id),
                tested: starts.some((p) => p.revisionId === e.id),
                starts: starts.filter((p) => p.revisionId === e.id),
                ...(name === "status" &&
                  args.draft !== undefined && {
                    draftMatches: e.source === args.draft,
                  }),
                sameSourceIds: [...personal.values()]
                  .filter(
                    (other) => other.id !== e.id && other.source === e.source,
                  )
                  .map((other) => other.id),
              })),

            revisionIds: args.revisionId
              ? [args.revisionId]
              : [...personal.keys()],
          }),
        saved: !!turn.entry,
        revisionId: turn.entry?.id ?? null,
        carried: turn.entry?.carried ?? false,
        playground: {
          limit: st.playgroundLimit ?? 0,
          used: turn.evaluations ?? 0,
          remaining: (st.playgroundLimit ?? 0) - (turn.evaluations ?? 0),
        },
        practiceUsed: turn.practice.length,
        practiceCoverage: coverage(turn.practice),
        slots: turn.practice.map((p, i) => ({
          slot: i + 1,
          arena: p.arena,
          startingSide: p.startingSide ?? "bottom",
          initialInitiative: p.initialInitiative ?? "first",
          coordinateMode: revisionCoordinates(p.revision ?? ""),
          revisionId: p.revision,
          opponentRevisionId: p.opponentRevisionId,
          seed: p.seed,
          matchId: p.matchId,
          opponent: p.opponent,
          status: p.failed
            ? "failed"
            : !p.id
              ? "unconfirmed"
              : p.matchId
                ? "complete"
                : "poll result",
        })),
      })
      if (name === "status") {
        check(
          (!args.history &&
            !args.index &&
            !args.revisionId &&
            args.draft === undefined) ||
            turn.started !== null,
          "Start before checking candidates or drafts.",
        )
        if (args.revisionId)
          check(
            personal.has(args.revisionId),
            "Choose your own accepted revision.",
          )
        return status()
      }
      if (name === "start" && turn.started === null) turn.started = now()
      check(turn.started !== null, "Call start first.")
      if (turn.finished)
        throw new Problem("Turn locked. Check status.", { code: "locked" })
      function withinClock() {
        if (left() <= 0)
          throw new Problem(
            "Deadline passed. Turn expired. Prior entry retained.",
            { code: "expired" },
          )
      }
      withinClock()
      if (name === "start") save()
      function released(d) {
        check(d >= 1 && d < n, "Only prior released days are available.")
        return read(releasePath(dir, d))
      }
      if (name === "get_example") {
        const item = st.examples?.find((e) => e.id === args.id)
        check(item, "Choose an example from this packet.")
        return {
          ...item,
          source: readFileSync(dir + "/brief/" + args.id + ".ts", "utf8"),
        }
      }
      if (name === "start" || name === "read_packet") {
        const load = (file) => readFileSync(dir + "/brief/" + file, "utf8")
        const entry = args.revisionId
          ? personal.get(args.revisionId)
          : turn.entry
        if (args.revisionId)
          check(
            entry && ["source", "notebook", "entry"].includes(args.section),
            "Choose source, notebook or entry with your own accepted revision.",
          )
        const brief = () =>
          st.extended
            ? load("brief.md").replace(
                "over three matchdays.",
                "over six matchdays. All earlier points count.",
              )
            : load("brief.md")
        const sections = {
          brief,
          interface: () => load("interface.d.ts"),
          source: () => entry?.source ?? "",
          notebook: () => entry?.notebook ?? "",
          priorReview: () => (reviewing ? (previous().review ?? null) : null),
          reference: () =>
            brief() + "\n## TypeScript interface\n" + sections.interface(),
          entry: () => ({
            revisionId: entry?.id ?? null,
            source: sections.source(),
            notebook: sections.notebook(),
            priorReview: sections.priorReview(),
          }),
          tools: () =>
            Object.fromEntries(
              Object.entries(tools).map(([key, [help]]) => [key, help]),
            ),
        }
        if (name === "read_packet") {
          const { section, offset, limit } = args
          const raw = sections[section]()
          const text = typeof raw === "string" ? raw : JSON.stringify(raw ?? "")
          check(
            offset <= text.length,
            "Offset past section end. Restart at offset 0.",
          )
          const end = Math.min(offset + limit, text.length)
          return {
            section,
            offset,
            length: text.length,
            text: text.slice(offset, end),
            nextOffset: end < text.length ? end : null,
            ...(["entry", "source", "notebook"].includes(section) && {
              revisionId: entry?.id ?? null,
            }),
          }
        }
        return {
          ...status(),
          read_packet:
            "Read section reference for rules and interface, entry for your selected source, notebook and prior review. Follow nextOffset until null. Use status with index:true for IDs or history:true for tests.",
          sections: Object.keys(sections),
          tools: Object.keys(tools),
          arenas: ["smoke", "standard-cross"],
          opponents: st.training
            ? [
                "cautious",
                "reckless",
                "relay",
                "vice",
                "pincer",
                "haven",
                "contest",
              ]
            : ["cautious", "reckless"],
          ...(st.examples
            ? { examples: st.examples }
            : { example: load("example.ts") }),
          ...(args.full
            ? {
                roster: st.teams,
                brief: brief(),
                interface: sections.interface(),
                source: entry?.source ?? null,
                notebook: sections.notebook(),
                priorReview: sections.priorReview(),
              }
            : {
                roster: Object.fromEntries(
                  Object.entries(st.teams).map(([k, v]) => [k, v.name]),
                ),
              }),
        }
      }
      if (name === "standings") {
        const { standings, table, statements } = released(args.day)
        if (reviewing && args.day === n - 1) {
          if (!turn.readStandings)
            await record((latest) => {
              latest.readStandings = true
              return true
            })
        }
        return st.training
          ? { standings, table }
          : { standings, table, statements }
      }
      if (name === "scout") {
        const games = released(args.day).games.filter((g) =>
          [args.team, args.rival].every(
            (k) => !k || [g.blue, g.orange].includes(k),
          ),
        )
        return {
          total: games.length,
          nextOffset:
            !args.index && args.offset + 8 < games.length
              ? args.offset + 8
              : null,
          games: args.index
            ? games.map(({ id, arena, blue, orange, first, winner }) => ({
                id,
                arena,
                blue,
                orange,
                first,
                winner,
              }))
            : games.slice(args.offset, args.offset + 8).map((game) => ({
                perspective: "spectator",
                coordinateModes: { bottom: "global-v1", top: "global-v1" },
                ...game,
              })),
        }
      }
      if (name === "finish") {
        check(turn.entry, "Submit a valid Strategy first.")
        if (reviewing) {
          check(turn.readStandings, "Read the previous day's standings.")
          check(
            turn.reviewed?.length >= 2,
            "Replay two different Matches you played on the previous day.",
          )
          check(
            st.training || turn.practice.some((p) => p.changed && p.outcome),
            "Test changed source in practice and read the result.",
          )
          check(
            args.weakness && args.test && args.decision,
            "Supply weakness, test and decision in finish.",
          )
          if (args.keepPrevious)
            turn.entry = { ...previous().entry, carried: true, statement: "" }
          turn.review = args
        } else check(!Object.keys(args).length, "Finish without arguments.")
        withinClock()
        turn.finished = now()
        save()
        return status()
      }
      if (name === "playground") {
        check(
          st.playgroundLimit !== undefined,
          "Playground requires a fresh packet.",
        )
        if ("matchId" in args.setup) {
          const recorded = await setupFor(args.setup)
          args.setup = recorded.setup
          if (!args.source && !args.revisionId)
            args.revisionId = recorded.revisionId
        }
        check(
          !!args.source !== !!args.revisionId,
          "Choose source or one owned revision.",
        )
        const source = args.source ?? personal.get(args.revisionId)?.source
        check(source, "Choose your own accepted revision.")
        const draft = c.PlaygroundDraft.parse({ ...settings, source })
        // Validate before reserving. The turn lock covers CLI and MCP, and a
        // durable reservation survives disconnection or ambiguous transport.
        const { playgroundInput } = await import("@cowards/engine")
        try {
          playgroundInput(args.setup, draft)
        } catch {
          throw new Problem(
            "Invalid playground setup. Check positions, memory, objective and cell edits.",
          )
        }
        const other =
          args.compareRevisionId && personal.get(args.compareRevisionId)
        if (args.compareRevisionId)
          check(
            other && args.revisionId && !args.preview,
            "Compare two owned revisions without preview.",
          )
        const second =
          other &&
          c.PlaygroundDraft.parse({ ...settings, source: other.source })
        if (!args.preview)
          check(
            (turn.evaluations ?? 0) + (second ? 2 : 1) <= st.playgroundLimit,
            second
              ? "Comparison requires two playground evaluations."
              : "No playground evaluations left.",
          )
        const evaluate = async (draft) => {
          if (!args.preview) {
            withinClock()
            turn.evaluations = (turn.evaluations ?? 0) + 1
            save()
          }
          return (args.preview ? api.requestData.bind(api) : dispatch)(
            "workshop/playground" + (args.preview ? "?preview=1" : ""),
            c.PlaygroundResult,
            { draft, setup: args.setup, preview: args.preview },
          )
        }
        const first = await evaluate(draft)
        const result = second
          ? {
              first: { revisionId: args.revisionId, result: first },
              second: {
                revisionId: other.id,
                result: await evaluate(second),
              },
            }
          : first
        const { playground, secondsLeft } = status()
        return { ...result, playground, secondsLeft }
      }
      if (name === "validate") {
        const report = await api.requestData("workshop/validate", c.checked, {
          ...settings,
          source: args.source,
        })
        if (!["ready", "invalid"].includes(report.checker.status))
          throw new Problem("Checker unavailable.", {
            code: "infrastructure",
          })
        return {
          secondsLeft: Math.ceil(left() / 1000),
          validation: report.validation,
        }
      }
      function rememberEntry() {
        turn.submissions ??= []
        if (
          turn.entry &&
          !turn.entry.carried &&
          !turn.submissions.some((e) => e.id === turn.entry.id)
        )
          turn.submissions.push({ ...turn.entry })
      }
      function rename(id, label) {
        names.set(id, label)
        turn.names = { ...turn.names, [id]: label }
      }
      if (name === "name_candidate" || name === "select_candidate") {
        const e = personal.get(args.revisionId)
        check(e, "Choose your own accepted revision.")
        withinClock()
        if (name === "name_candidate") rename(e.id, args.label)
        else {
          rememberEntry()
          turn.entry = {
            id: e.id,
            sourceHash: e.sourceHash,
            source: e.source,
            accepted: now(),
            carried: false,
            statement: st.training ? "" : (args.statement ?? e.statement ?? ""),
            notebook: args.notebook ?? e.notebook ?? "",
          }
        }
        save()
        return status()
      }
      if (name === "submit" || name === "save_candidate") {
        if (st.training) {
          args.statement = ""
        }
        withinClock()
        const { revision, validation } = await dispatch(
          "workshop/revisions",
          c.saved,
          { ...settings, source: args.source },
        )
        check(
          revision.valid &&
            validation.valid &&
            Object.entries(settings).every(([k, v]) => revision[k] === v),
          "Invalid entry",
        )
        withinClock()
        if (st.training) turn.proposal ??= args.notebook
        rememberEntry()
        const entry = {
          source: args.source,
          statement: args.statement,
          notebook: args.notebook,
          id: revision.id,
          sourceHash: revision.sourceHash,
          carried: false,
          accepted: now(),
        }
        if (!personal.has(entry.id)) turn.submissions.push(entry)
        personal.set(entry.id, entry)
        if (name === "save_candidate") rename(entry.id, args.label)
        else turn.entry = entry
        save()
        return { acceptedRevisionId: entry.id, ...status() }
      }
      if (name === "practice") {
        const baseline = args.repeatSlot && turn.practice[args.repeatSlot - 1]
        if (args.repeatSlot)
          check(
            inspectable(baseline, st.training),
            "Choose a completed repeatSlot from this turn.",
          )
        check(
          !args.expectedSlot || args.expectedSlot === turn.practice.length + 1,
          "Stale expectedSlot. Check status before another launch.",
        )
        args = {
          arena: args.arena ?? baseline?.arena,
          opponent: args.opponent ?? baseline?.opponent,
          startingSide: args.startingSide ?? baseline?.startingSide ?? "bottom",
          initialInitiative:
            args.initialInitiative ?? baseline?.initialInitiative ?? "first",
          revisionId: args.revisionId ?? baseline?.revision,
          repeatSlot: args.repeatSlot,
        }
        check(
          args.arena && args.opponent,
          "Supply arena and opponent or a completed repeatSlot.",
        )
        const candidate = args.revisionId
          ? personal.get(args.revisionId)
          : turn.entry
        check(candidate, "Submit first. Choose your own accepted revision.")
        check(turn.practice.length < 4, "Four practice slots used.")
        if (turn.practice.some((p) => !p.id && !p.failed))
          throw new Problem(
            "Unconfirmed practice launch. Do not repeat. Ask the operator to reconcile the reserved slot.",
            { code: "ambiguous_write" },
          )
        const pending = turn.practice.findIndex(
          (slot) => slot.id && !slot.matchId && !slot.failed,
        )
        check(
          pending < 0,
          "Read result for practice slot " +
            (pending + 1) +
            " before launching another. No slot consumed.",
        )
        const own = c.revisionId.safeParse(args.opponent).success
        const opponent = own ? personal.get(args.opponent) : undefined
        check(
          own
            ? !!opponent
            : st.training || ["cautious", "reckless"].includes(args.opponent),
          "Opponent unavailable in this season",
        )
        const slot = {
          ...args,
          revision: candidate.id,
          opponentRevisionId: opponent?.id,
          seed: soloPracticeCondition(args.startingSide, args.initialInitiative)
            .seed,
        }
        if (st.challenge) {
          slot.changed =
            reviewing && candidate.source !== previous().entry.source
        }
        withinClock()
        turn.practice.push(slot)
        save() // Reserve before launch, including uncertain writes.
        if (st.training) {
          const start = now()
          let r
          try {
            const { runSolo } = await import("./solo.mjs")
            r = runSolo(dir, candidate, slot, opponent)
            slot.id = slot.matchId = r.matchId
            slot.outcome = { result: r.result, finalActive: r.finalActive }
            slot.local = true
          } catch (e) {
            slot.failed = true
            throw e
          } finally {
            turn.paused += now() - start
            save()
          }
          return {
            slot: turn.practice.length,
            completed: await summaryFor(r, slot),
            ...status(),
          }
        }
        let run
        try {
          run = await dispatch("workshop/tests", c.run, {
            revisionId: candidate.id,
            presetId: args.arena === "smoke" ? "smoke-v1" : "standard-v1",
            opponentId: opponent?.id ?? "opponent:" + args.opponent,
            startingSide: slot.startingSide,
            initialInitiative: slot.initialInitiative,
          })
        } catch (e) {
          if (e.details?.code !== "ambiguous_write") {
            slot.failed = true
            save()
          }
          throw e
        }
        slot.opponentRevisionId ??= run.opponentRevisionId
        slot.id = c.matchSetId.parse(run.matchSetId)
        save()
        return { ...status(), slot: turn.practice.length }
      }
      if (name === "result") {
        const slot = turn.practice[args.slot - 1]
        check(slot, "Choose an existing practice slot from status.")
        if (slot.failed)
          throw new Problem(
            "Practice failed. Check status before starting another.",
            { code: "infrastructure" },
          )
        if (!slot.id)
          throw new Problem(
            "No confirmed launch. Ask the operator to reconcile this slot.",
            { code: "ambiguous_write" },
          )
        if (slot.local)
          return summaryFor(
            (await import("./solo.mjs")).soloWindow(dir, slot.matchId, 0),
            slot,
          )
        const run = await api.requestData(
          "workshop/tests/" + encodeURIComponent(slot.id),
          c.run,
        )
        if (run.matchSetId !== slot.id || run.matchCount !== 1)
          throw new Problem(
            "Mismatched result. Check status and contact the operator.",
            { code: "infrastructure" },
          )
        if (
          (run.startingSide ?? "bottom") !== (slot.startingSide ?? "bottom") ||
          (run.initialInitiative ?? "first") !==
            (slot.initialInitiative ?? "first") ||
          (slot.seed &&
            (run.seed !== slot.seed ||
              run.revisionId !== slot.revision ||
              run.arenaVariantId !== "arena:" + slot.arena + ":v1" ||
              !slot.opponentRevisionId ||
              run.opponentRevisionId !== slot.opponentRevisionId))
        ) {
          slot.failed = true
          save()
          throw new Problem(
            "Practice result has mismatched conditions or revisions.",
            { code: "infrastructure" },
          )
        }
        if (
          !["complete", "pending", "running"].includes(run.status) ||
          (run.status === "complete" &&
            (!run.scoring.complete || run.scoring.degraded))
        ) {
          slot.failed = true
          save()
        }
        if (
          run.status !== "complete" ||
          !run.scoring.complete ||
          run.scoring.degraded
        )
          return {
            status:
              slot.failed && run.status === "complete"
                ? "failed_system"
                : run.status,
          }
        const match = run.matches[0]
        if (
          match?.matchId !== "match:" + slot.id + ":0" ||
          match.status !== "complete" ||
          !match.outcome ||
          match.outcome.type === "FAILED"
        ) {
          slot.failed = true
          save()
          throw new Problem(
            "Invalid practice result. Ask the operator to check the recording.",
            { code: "infrastructure" },
          )
        }
        slot.matchId = c.matchId.parse(match.matchId)
        save()
        const r = await replay(api, slot.matchId, 0, true)
        if (st.challenge) {
          slot.outcome = { result: r.result, finalActive: r.finalActive }
          save()
        }
        return summaryFor(r, slot)
      }
      function completed(id) {
        const slot = turn.practice.find((x) => x.matchId === id)
        check(
          inspectable(slot, st.training),
          "Choose a completed practice from this turn.",
        )
        return slot
      }
      function verify(trace, slot) {
        check(
          trace &&
            trace.matchId === slot.matchId &&
            trace.startingSide === slot.startingSide &&
            trace.revisionId === slot.revision &&
            trace.opponentRevisionId === slot.opponentRevisionId &&
            trace.arena === "arena:" + slot.arena + ":v1" &&
            trace.seed === slot.seed,
          "Practice inspection unavailable. Check the slot, Soldier and Cycle against the Activation index.",
        )
      }
      async function summaryFor(r, slot) {
        const summary = practiceSummary(r, slot, turn.practice, st.training)
        const before = summary.followUps.find(
          (f) => f.tool === "practice_diagnostics" && f.args.before,
        )?.args.before
        if (!before) return summary
        try {
          const comparison = compactComparison(
            await diagnostics({ matchId: slot.matchId, before }),
          )
          return { comparison, ...summary }
        } catch {
          // A missing older recording must never invalidate the completed start.
          return { comparisonUnavailable: true, ...summary }
        }
      }
      if (name === "practice_setup") return setupFor(args)
      async function setupFor(args) {
        const slot = completed(args.matchId)
        const setup = slot.local
          ? (await import("./solo.mjs")).soloSetup(dir, slot, args)
          : await readSetup(api, args)
        check(
          setup &&
            setup.revisionId === slot.revision &&
            setup.setup.side === slot.startingSide &&
            setup.setup.initialInitiative === slot.initialInitiative,
          "Choose an own recorded Cycle with complete evidence.",
        )
        return setup
      }
      if (name === "practice_diagnostics") return diagnostics(args)
      async function diagnostics(args) {
        const slot = completed(args.matchId)
        const prior = args.before && completed(args.before)
        if (prior) {
          check(slot !== prior, "Choose two distinct practice Matches.")
          const fields = [
            "opponentRevisionId",
            "arena",
            "startingSide",
            "initialInitiative",
            "seed",
          ]
          const mismatch = fields.filter((k) => slot[k] !== prior[k])
          check(
            matched(slot, prior),
            "Choose matched practice. Differences include " +
              (mismatch.join(", ") || "Strategy settings or opponent") +
              ".",
          )
        }
        const report = slot.local
          ? (await import("./solo.mjs")).soloDiagnostics(dir, slot, prior)
          : await readDiagnostics(api, args)
        verify(report?.current, slot)
        if (prior) verify(report.earlier, prior)
        return report
      }
      if (name === "inspect_activation") {
        const slot = completed(args.matchId)
        const trace = slot.local
          ? (await import("./solo.mjs")).soloInspection(dir, slot, args)
          : await readActivation(api, args)
        verify(trace, slot)
        return trace
      }
      if (name === "replay" || name === "query_replay") {
        check(
          args.through === undefined || args.through >= args.sequence,
          "through must be at least sequence.",
        )
        const options = { recover: !args.exact, through: args.through }
        const format = (window) => {
          if (!args.eventsOnly) return window
          const {
            matchId,
            perspective,
            sequence,
            navigation,
            events,
            nextSequence,
            playgroundPreview,
          } = window
          return {
            matchId,
            perspective,
            sequence,
            navigation,
            events,
            nextSequence,
            playgroundPreview,
          }
        }
        const own = turn.practice.find((x) => x.matchId === args.matchId)
        if (name === "query_replay" && own) completed(args.matchId)
        if (own?.local && name === "query_replay") {
          const page = (await import("./solo.mjs")).soloQuery(dir, own, args)
          check(page, "Replay unavailable.")
          return page
        }
        if (own?.local)
          return format(
            withPreview(
              own,
              (await import("./solo.mjs")).soloWindow(
                dir,
                args.matchId,
                args.sequence,
                args.perspective,
                options,
              ),
            ),
          )
        let allowed = !!own
        for (let d = n - 1; d >= 1 && !allowed; d--)
          allowed = released(d).games.some((g) => g.id === args.matchId)
        check(
          allowed,
          "Only released Matches and your own completed practice are available. Use scout with index:true or status.slots for matchId.",
        )
        if (name === "query_replay") return readQuery(api, args)
        const window = await replay(
          api,
          args.matchId,
          args.sequence,
          false,
          args.perspective,
          options,
        )
        if (
          !own &&
          reviewing &&
          released(n - 1).games.some(
            (g) => g.id === args.matchId && [g.blue, g.orange].includes(s),
          )
        ) {
          if (!turn.reviewed?.some((r) => r.matchId === args.matchId))
            await record((latest) => {
              latest.reviewed ??= []
              if (latest.reviewed.some((r) => r.matchId === args.matchId))
                return false
              latest.reviewed.push({
                matchId: args.matchId,
                sequence: window.sequence,
                perspective: args.perspective,
              })
              return true
            })
        }
        return format(own ? withPreview(own, window) : window)
      }
    }
    try {
      return await (reads.has(name) || (name === "playground" && args.preview)
        ? run()
        : locked(path, run, name === "start"))
    } catch (e) {
      if (e instanceof Problem) throw e
      throw new Problem(
        "League service or recording unavailable. Check status and ask the operator.",
        { code: "infrastructure" },
      )
    }
  }
}
// A suggestion contains only a public event reference and the explicit
// disclosure flags. Private evidence is fetched only on a separate request.
function withPreview(slot, window) {
  const event = window.events?.[0]
  if (
    !event?.soldier?.startsWith(slot.startingSide + "-soldier-") ||
    ![
      "CYCLE_STARTED",
      "ACTION_EMITTED",
      "MOVE_ADVANCED",
      "MOVE_BLOCKED",
      "PUSH_BLOCKED",
      "TURN_RESOLVED",
    ].includes(event.type)
  )
    return window
  return {
    playgroundPreview: {
      setup: {
        matchId: window.matchId,
        sequence: event.sequence,
        includeMemory: true,
        includeObjective: true,
      },
      preview: true,
    },
    ...window,
  }
}
export async function replay(
  api,
  id,
  sequence,
  summary = false,
  perspective = "spectator",
  options = {},
) {
  const r = await api.requestData(
    "workshop/replay?match=" +
      encodeURIComponent(id) +
      "&sequence=" +
      sequence +
      "&perspective=" +
      perspective +
      (summary ? "&scout=1" : "") +
      (options.recover ? "&recover=1" : "") +
      (options.through === undefined ? "" : "&through=" + options.through),
    summary ? scout : c.replay,
  )
  check(
    r.matchId === id &&
      (!r.perspective || r.perspective === perspective) &&
      (r.sequence === sequence ||
        (options.recover &&
          r.navigation?.requested === sequence &&
          (r.sequence > sequence || r.sequence === r.navigation.last))) &&
      (options.through === undefined ||
        r.events.every(
          (e) => e.sequence >= sequence && e.sequence <= options.through,
        )),
    "Unexpected replay",
  )
  return r
}
function practiceSummary(r, slot, slots, training) {
  const {
    startingSide = "bottom",
    initialInitiative = "first",
    seed,
    opponent,
    opponentRevisionId,
    revision: revisionId,
    arena,
  } = slot
  const team = startingSide === "top" ? "Orange" : "Blue"
  const { matchId } = r
  const coordinateMode = revisionCoordinates(revisionId ?? "")
  const perspective =
    coordinateMode === "relative-v1" ? startingSide : "spectator"
  const frame = coordinateMode === "relative-v1" ? { perspective } : {}
  const followUps = []
  if (inspectable(slot, training)) {
    // A re-read of an old result must never suggest a later slot as its baseline.
    const earlier = slots.slice(0, slots.indexOf(slot))
    const prior = (
      slot.repeatSlot
        ? earlier.slice(slot.repeatSlot - 1, slot.repeatSlot)
        : earlier
    ).findLast(
      (p) =>
        p.matchId !== matchId && inspectable(p, training) && matched(slot, p),
    )
    if (prior)
      followUps.push({
        tool: "practice_diagnostics",
        args: { matchId, before: prior.matchId },
      })
    followUps.push(
      { tool: "practice_diagnostics", args: { matchId } },
      {
        tool: "query_replay",
        args: { matchId, ...frame, team, action: "MOVE", outcome: "failed" },
      },
    )
    if (r.scouting?.sides[team].losses.noAdvance)
      followUps.push({
        tool: "query_replay",
        args: { matchId, ...frame, team, eventType: "SOLDIER_STONED" },
        lookFor: "NO_ADVANCE",
      })
    const first = r.events?.find(
      (e) =>
        [
          "MOVE_ADVANCED",
          "MOVE_BLOCKED",
          "PUSH_BLOCKED",
          "TURN_RESOLVED",
        ].includes(e.type) && e.soldier?.startsWith(startingSide + "-soldier-"),
    )
    const focus = first
      ? { phase: first.phase, round: first.round, soldier: first.soldier }
      : {}
    followUps.push({ tool: "inspect_activation", args: { matchId, ...focus } })
    if (first)
      followUps.push({
        tool: "replay",
        args: { matchId, ...frame, sequence: first.sequence },
      })
  }
  return {
    status: "complete",
    slot: slots.indexOf(slot) + 1,
    ...(slot.repeatSlot && {
      repeatSlot: slot.repeatSlot,
      matched: !!followUps[0]?.args.before,
    }),
    matchId,
    practiceCoverage: coverage(slots),
    followUps,
    coordinateMode,
    perspective,
    startingSide,
    initialInitiative,
    seed,
    opponent,
    opponentRevisionId,
    revisionId,
    arena,
    team,
    result: r.result,
    finalActive: r.finalActive,
    stats: r.stats,
    ...r.scouting,
  }
}
export async function practice(call, args) {
  const { slot, completed } = await call("practice", args)
  if (completed) return completed
  for (let i = 0; i < 60; i++) {
    await wait(2000)
    const result = await call("result", { slot })
    if (!["pending", "running"].includes(result.status)) return result
  }
  return { slot, status: "poll with result" }
}
