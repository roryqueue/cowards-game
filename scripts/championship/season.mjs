import { cupRelease, cupSchedule, nextCup, participants } from "./cup.mjs"
import { releaseProof, verifyOpening } from "./atlas/commit.mjs"
import { URL } from "node:url"
import assert from "node:assert/strict"
import { Buffer } from "node:buffer"
import { existsSync, mkdirSync, readFileSync } from "node:fs"
import { randomUUID } from "node:crypto"
import {
  bind,
  configuration,
  digest,
  format,
  hash,
  matrix,
  points,
  resolution,
  revision,
  rules,
  schedule,
  standings,
} from "./format.mjs"
import {
  metered,
  requireSettled,
  requireIdle,
  requireReconciled,
} from "./authors/window-budget.mjs"
import { groupAlive, sessionIdle } from "./authors/supervision.mjs"
import * as runner from "./runner.mjs"

const { read, write } = runner
const text = (s, n) =>
  typeof s === "string" && s.isWellFormed() && Buffer.byteLength(s) <= n
const unique = (ids) => [...new Set(ids)]
const control = readFileSync(
  new URL("../league/example.txt", import.meta.url),
  "utf8",
)

// Keep the serial CLI synchronous. Wave workers return promises, but only
// this director may reserve work and commit results in the private store.
function settle(work, success, failure) {
  let value
  try {
    value = work()
  } catch (error) {
    return failure(error)
  }
  return value instanceof Promise
    ? value.then(success, failure)
    : success(value)
}

function workerError(status) {
  const error = Error(
    status === "late" ? "Locked or expired" : "Author worker failed",
  )
  error.code = status === "quarantined" ? "UNCERTAIN" : "AUTHOR_WORKER"
  return error
}

export function prepare(dir, input) {
  const config = configuration(input)
  const plan = { id: randomUUID(), config, schedule: schedule(config) }
  mkdirSync(dir, { mode: 0o700 })
  for (const name of ["matches", "objects", "releases", "fielded"])
    mkdirSync(dir + "/" + name, { mode: 0o700 })
  write(dir + "/plan.json", plan)
  write(dir + "/state.json", {
    format,
    plan: digest(plan),
    stage: "ready",
    days: [],
    releases: [],
    interventions: [],
  })
}

// Single-operator director. Only the seat-bound return values of author()
// cross the development boundary. The store and all filesystem paths are private.
export class Season {
  #inFlight = new WeakSet()
  constructor(dir, { clock = Date.now, backend = runner } = {}) {
    this.dir = dir
    this.clock = clock
    this.backend = backend
    this.s = read(dir + "/state.json")
    this.plan = read(dir + "/plan.json")
    assert.equal(digest(this.plan), this.s.plan)
    this.config = this.plan.config
    assert.deepEqual(
      this.config.rules,
      rules,
      "Incompatible edition. Start a fresh v4 season.",
    )
    if (this.config.atlas) {
      const {
        roster: teams,
        atlas,
        days,
        openingMinutes,
        cutoff,
        rehearsal,
      } = this.config
      assert.deepEqual(
        configuration({
          format,
          teams,
          atlas,
          days,
          openingMinutes,
          cutoff,
          rehearsal,
          edition: this.config.edition,
        }),
        this.config,
      )
      assert.deepEqual(schedule(this.config), this.plan.schedule)
    }
    this.teams = this.config.roster.map((t) => t.id)
  }
  save() {
    write(this.dir + "/state.json", this.s)
  }
  get day() {
    return this.s.days.length
  }
  get current() {
    return this.s.days.at(-1)
  }
  get active() {
    return Object.keys(this.current)
  }
  get boards() {
    return [
      this.config.practice,
      ...this.config.regular,
      ...this.config.reserves,
      ...(this.config.atlas?.openings
        .slice(this.config.days + 2)
        .map((o) => o.board) ?? []),
    ]
  }
  blob(value) {
    const id = hash(value)
    const path = this.dir + "/objects/" + id
    if (!existsSync(path)) write(path, value)
    assert.equal(this.load(id), value)
    return id
  }
  load(id) {
    assert(/^[a-f0-9]{64}$/.test(id))
    const data = readFileSync(this.dir + "/objects/" + id, "utf8")
    assert.equal(hash(data), id, "Damaged private evidence")
    return data
  }
  status() {
    const { stage, releases } = this.s
    return {
      stage,
      day: this.day,
      releases: releases.map((r) => r.id),
      decision: this.latest()?.decision,
      cup: this.latest()?.cup,
      seats:
        this.current &&
        this.active.map((team) => {
          const t = this.current[team]
          return {
            team,
            started: t.started,
            deadline: t.deadline,
            locked: t.locked,
            selected: t.selected?.id,
            expired: this.clock() >= t.deadline,
          }
        }),
    }
  }
  open() {
    assert(this.s.comparison !== "split", "Use the two pilot branches")
    assert(
      ["ready", "released"].includes(this.s.stage) &&
        this.day < this.config.days,
      "Release required",
    )
    for (const ref of this.s.releases) this.checkRelease(ref)
    this.#openSeats()
  }
  cup() {
    assert.equal(this.s.stage, "released")
    const previous = this.latest()
    const plan = nextCup(this.config, previous)
    for (const ref of this.s.releases) this.checkRelease(ref)
    if (!plan.reserve) return this.#openSeats(participants(plan))
    const { id, rows } = cupSchedule(this.config, plan, this.day)
    this.lockBatch(id, rows, this.entries())
  }
  entries() {
    return Object.fromEntries(
      this.active.map((team) => [team, this.current[team].selected]),
    )
  }
  #openSeats(seats) {
    requireSettled(this.s)
    assert(
      !this.s.support?.some((t) => t.locked === undefined),
      "Close support windows first",
    )
    const prior = this.current
    const day = this.day + 1
    const empty = this.blob("{}")
    this.s.days.push(
      Object.fromEntries(
        (seats ? Object.keys(seats) : this.teams).map((team) => {
          const old = prior?.[team]
          return [
            team,
            {
              day,
              ...(seats ? { cup: seats[team] } : {}),
              session: randomUUID(),
              workspace: old?.workspace ?? empty,
              notebook: old?.notebook ?? "",
              priorReview: old?.review ?? "",
              incumbent: old?.selected,
              selected: old?.selected,
              statement: "",
              choice: old ? "automatic retention" : "missing",
              activity: [],
              submissions: [],
              selections: [],
              snapshots: [],
              practice: [],
              usage: [],
            },
          ]
        }),
      ),
    )
    this.s.stage = "open"
    this.save()
  }
  candidates(team) {
    return this.s.days.flatMap((d) =>
      (d[team]?.submissions ?? [])
        .filter((x) => x.status === "valid")
        .map((x) => x.revision),
    )
  }
  owned(team, id) {
    const found = this.candidates(team).find((x) => x.id === id)
    assert(found, "Unknown owned candidate")
    return found
  }
  writable(t, at = this.clock()) {
    assert(
      !t.activity?.some(
        (e) =>
          e.status === "quarantined" || (!e.status && !this.#inFlight.has(e)),
      ),
      "Unresolved author operation",
    )
    assert(
      t.originalDeadline === undefined || t.deadline === t.originalDeadline,
      "Deadline changed",
    )
    assert(
      !t.usage.some((row) => row.toolStatus === "quarantined"),
      "Unresolved tool reply",
    )
    assert(t.locked === undefined && at < t.deadline, "Locked or expired")
  }
  select(t, entry, choice, at = this.clock()) {
    this.writable(t, at)
    t.selected = entry
    t.choice = choice
    t.selections.push({ id: entry.id, choice, at })
  }
  author(team, day, action, args = {}, requestId) {
    assert(
      this.s.stage === "open" && this.day === day && this.active.includes(team),
      "Closed session",
    )
    const t = this.current[team]
    const started = this.clock()
    const operations = [
      "start",
      "submit",
      "candidate",
      "select",
      "retain",
      "notes",
      "workspace",
      "practice",
      "review",
      "replay",
      "source",
      "finish",
      "status",
    ]
    assert(operations.includes(action), "Unknown action")
    const event = { action, started }
    if (["submit", "candidate", "practice"].includes(action)) {
      requestId ??= t.session + "/tool-" + (t.activity.length + 1)
      assert(
        typeof requestId === "string" &&
          requestId.startsWith(t.session + "/") &&
          !t.activity.some((e) => e.requestId === requestId),
        "Duplicate or foreign operation",
      )
      Object.assign(event, {
        requestId,
        session: t.session,
        deadline: t.deadline,
      })
    }
    this.#inFlight.add(event)
    t.activity.push(event)
    const complete = (status) => {
      this.#inFlight.delete(event)
      event.status = status
      event.ended = this.clock()
      if (event.requestId) {
        event.accepted = t.selected?.id ?? null
        // The clock can expire before the bridge regains control. Record
        // terminal work atomically without assuming a reply was delivered.
        for (const row of t.usage) {
          if (
            row.toolStatus === "running" &&
            (row.waitFor ?? row.requestId) === event.requestId
          )
            row.toolStatus =
              status === "quarantined" ? "quarantined" : "recorded"
        }
      }
      this.save()
    }
    return settle(
      () => {
        if (action === "start" && t.started === undefined) {
          t.started = started
          t.originalDeadline = t.deadline =
            started + 60000 * (day === 1 ? this.config.openingMinutes : 15)
        }
        assert(
          !t.providerStop && !t.usage.some((row) => row.status === "uncertain"),
          "Provider turn stopped or billing unresolved",
        )
        this.writable(t)
        return this.perform(t, team, action, args, event)
      },
      (value) => {
        complete("ok")
        return value
      },
      (error) => {
        complete(
          error.code === "UNCERTAIN"
            ? "quarantined"
            : event.disposition === "late"
              ? "expired"
              : error.code === "ERR_ASSERTION"
                ? "rejected"
                : "technical",
        )
        throw error
      },
    )
  }
  // Resolve from a committed release, never a mutable seat or a caller's revision ID.
  rival(team, request) {
    assert(
      !this.config.edition &&
        this.s.authors?.policy === "C" &&
        request.team !== team,
    )
    const row = this.releasedRow(request.matchId)
    assert(row.day < this.day && row.stage === "league")
    assert([row.bottom, row.top].includes(request.team))
    return request.team === row.bottom ? row.bottomRevision : row.topRevision
  }
  perform(t, team, action, args, event) {
    const recordExit = (error) => {
      if (["signal", "exit", "overflow"].includes(error.workerExit))
        event.workerExit = error.workerExit
    }
    const onStart = (owner) => {
      event.worker = owner
      this.save()
    }
    switch (action) {
      case "start":
      case "status":
        return {
          session: t.session,
          ...(t.cup ? { cup: t.cup } : {}),
          started: t.started,
          deadline: t.deadline,
          practiceBoard: this.config.practice,
          workspace: JSON.parse(this.load(t.workspace)),
          notebook: t.notebook,
          priorReview: t.priorReview,
          review: t.review,
          selected: t.selected?.id,
          source: t.selected && this.load(t.selected.sourceHash),
          candidates: unique(this.candidates(team).map((c) => c.id)),
          practice: t.practice.map((p) => ({
            status: p.status,
            result: p.result,
          })),
          released: this.s.releases.map((ref) => this.releaseData(ref)),
        }
      case "source":
        return this.load(this.owned(team, args.id).sourceHash)
      case "submit":
      case "candidate": {
        assert(
          text(args.source, 65536) && args.source.length > 0,
          "Invalid source size",
        )
        const entry = revision(this.plan.id, team, this.blob(args.source))
        event.evidence = entry.sourceHash
        const submission = {
          requestId: event.requestId,
          revision: entry,
          at: this.clock(),
          status: "pending",
        }
        this.writable(t)
        t.submissions.push(submission)
        this.save()
        return settle(
          () => this.backend.validate(args.source, t.session, onStart),
          (valid) => {
            submission.checked = this.clock()
            if (submission.checked >= t.deadline || t.locked !== undefined) {
              event.disposition = submission.status = "late"
              throw Error("Locked or expired")
            }
            event.disposition = submission.status =
              valid === true ? "valid" : "invalid"
            assert(valid === true, "Strategy rejected")
            if (action === "submit")
              this.select(t, entry, "submit", submission.checked)
            return entry
          },
          (error) => {
            recordExit(error)
            submission.checked = this.clock()
            event.disposition = submission.status =
              error.code === "UNCERTAIN"
                ? "quarantined"
                : submission.checked >= t.deadline
                  ? "late"
                  : "technical"
            throw workerError(submission.status)
          },
        )
      }
      case "select":
        this.select(t, this.owned(team, args.id), "select")
        return t.selected
      case "retain":
        assert(t.incumbent, "No incumbent")
        this.select(t, t.incumbent, "retain")
        return t.selected
      case "notes": {
        const { notebook = t.notebook, statement = t.statement } = args
        assert(text(notebook, 32000) && text(statement, 500))
        event.notebook = this.blob(notebook)
        this.writable(t)
        Object.assign(t, { notebook, statement })
        event.statement = statement
        return true
      }
      case "workspace": {
        assert(
          args.files &&
            typeof args.files === "object" &&
            !Array.isArray(args.files),
        )
        const entries = Object.entries(args.files)
        assert(
          entries.length <= 256 &&
            entries.every(
              ([name, value]) =>
                /^[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,95}$/.test(name) &&
                text(value, 1024 * 1024),
            ),
        )
        const data = JSON.stringify(
          Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b))),
        )
        assert(text(data, 4 * 1024 * 1024))
        const snapshot = this.blob(data)
        this.writable(t)
        if (snapshot !== t.workspace)
          t.snapshots.push({ snapshot, at: this.clock() })
        t.workspace = snapshot
        return snapshot
      }
      case "review":
        assert(text(args.observation, 8000))
        event.selfReport = this.blob(args.observation)
        this.writable(t)
        t.review = args.observation
        return true
      case "replay": {
        const row =
          t.practice.find(
            (p) =>
              p.result?.matchId === args.matchId && p.status === "verified",
          )?.row ?? this.releasedRow(args.matchId)
        event.matchId = row.matchId
        return this.backend.publicReplay(this.dir, row)
      }
      case "practice": {
        assert(
          !t.practice.some((p) => p.status === "running"),
          "Reconcile interrupted practice first",
        )
        const entry = this.owned(team, args.id ?? t.selected?.id)
        assert(!(args.rival && args.opponent))
        const opponent = args.rival
          ? this.rival(team, args.rival)
          : args.opponent
            ? this.owned(team, args.opponent)
            : revision(this.plan.id, "practice:control", this.blob(control))
        assert(entry.id !== opponent.id, "Choose a distinct practice opponent")
        const rival = team + "-practice"
        assert(Number.isInteger(args.ordinal ?? 0))
        const condition = matrix(
          [team, rival],
          this.config.practice,
          "practice",
          this.day,
        )[args.ordinal ?? 0]
        assert(condition && Number.isInteger(condition.ordinal))
        const row = bind(
          this.plan.id,
          { ...condition, slot: t.practice.length + 1 },
          { [team]: entry, [rival]: opponent },
        )
        event.evidence = row.key
        const pending = {
          requestId: event.requestId,
          row,
          status: "running",
          started: this.clock(),
        }
        if (args.rival)
          pending.rival = { team: args.rival.team, matchId: args.rival.matchId }
        this.writable(t)
        t.practice.push(pending)
        this.save()
        const finish = (result, failure) => {
          pending.ended = this.clock()
          pending.status = event.disposition =
            failure === "quarantined"
              ? failure
              : pending.ended >= t.deadline || t.locked !== undefined
                ? "late"
                : (failure ?? "verified")
          if (pending.status !== "verified") throw workerError(pending.status)
          pending.result = result
          return result
        }
        return settle(
          () => this.run(row, t.session, onStart),
          (result) => finish(result),
          (error) => {
            recordExit(error)
            if (error.code === "UNCERTAIN") return finish(null, "quarantined")
            let result
            try {
              result = runner.recoverPractice(
                this.dir,
                row,
                this.config.practice,
                this.clock,
              )
            } catch {
              return finish(null, "quarantined")
            }
            return finish(result, result ? undefined : "technical")
          },
        )
      }
      case "finish":
        assert(t.selected, "Select a valid opening entry")
        this.writable(t)
        t.locked = this.clock()
        return t.selected
    }
  }
  // A crash during a private launch must not grant extra practice after expiry.
  reconcile(team) {
    assert(this.s.stage === "open" && this.active.includes(team))
    const t = this.current[team]
    requireIdle(t)
    const before = digest(t)
    const unfinished = t.activity.filter(
      (e) => !e.status || e.status === "quarantined",
    )
    for (const event of unfinished) {
      assert(!this.#inFlight.has(event), "Author operation still running")
      if (event.worker) {
        assert(!groupAlive(event.worker.group), "Author worker still running")
        assert(sessionIdle(t.session), "Confirm guest cleanup first")
      }
    }
    for (const event of unfinished) {
      const { requestId } = event
      if (!requestId) {
        event.status = "interrupted"
        event.ended = this.clock()
        continue
      }
      assert(event.session === t.session && event.deadline === t.deadline)
      const practice = event.action === "practice"
      const item = (practice ? t.practice : t.submissions).find(
        (x) => x.requestId === requestId,
      )
      assert(
        item &&
          event.evidence ===
            (practice ? item.row.key : item.revision.sourceHash),
      )
      let result
      try {
        if (practice)
          result = runner.recoverPractice(
            this.dir,
            item.row,
            this.config.practice,
            this.clock,
          )
        else this.load(item.revision.sourceHash)
      } catch {
        event.status = item.status = event.disposition = "quarantined"
        event.accepted = t.selected?.id ?? null
        continue
      }
      const ended = this.clock()
      const late = ended >= t.deadline || t.locked !== undefined
      if (result && !late) item.result = result
      item[practice ? "ended" : "checked"] = ended
      event.disposition = item.status = late
        ? "late"
        : result
          ? "verified"
          : "interrupted"
      event.status = late ? "expired" : result ? "ok" : "interrupted"
      event.accepted = t.selected?.id ?? null
      event.ended = ended
    }
    for (const launch of t.launches ?? [])
      if (!launch.ended) {
        launch.status = "fault"
        launch.ended = this.clock()
      }
    for (const row of t.usage) {
      if (row.status === "outstanding") row.status = "uncertain"
      if (row.toolStatus === "running" || row.toolStatus === "quarantined") {
        const event = t.activity.find(
          (e) => e.requestId && e.requestId === (row.waitFor ?? row.requestId),
        )
        row.toolStatus =
          event?.status && event.status !== "quarantined"
            ? "recorded"
            : "quarantined"
      }
    }
    if (digest(t) !== before) this.intervene("restart")
  }
  // A bridge can claim a lost answer from this seat exactly once. No tool,
  // inference, practice or selection is invoked by the read.
  recoverAnswer(team, session, requestId) {
    const t = this.current[team]
    assert(
      this.s.stage === "open" &&
        this.active.includes(team) &&
        t.session === session,
    )
    this.writable(t)
    requireIdle(t)
    requireReconciled(this.s)
    assert(
      !t.providerStop && !t.usage.some((u) => u.provider && u.costUsd === null),
      "Provider turn stopped or billing unresolved",
    )
    const event = t.activity.find((e) => e.requestId === requestId)
    assert(
      event &&
        event.session === session &&
        event.deadline === t.deadline &&
        event.status &&
        !event.returned &&
        event.disposition,
      "No recoverable answer",
    )
    let answer
    if (event.disposition === "verified") {
      const p = t.practice.find((p) => p.requestId === requestId)
      assert.equal(p.row.key, event.evidence)
      assert.deepEqual(p.result, this.backend.evidence(this.dir, p.row))
      answer = { verified: p.result }
    } else if (event.disposition === "valid") {
      const item = t.submissions.find((s) => s.requestId === requestId)
      assert.equal(item.revision.sourceHash, event.evidence)
      this.load(event.evidence)
      answer = { id: this.owned(team, item.revision.id).id }
    } else
      answer = {
        error:
          event.disposition === "invalid"
            ? "strategy_rejected"
            : "technical_failure",
      }
    this.writable(t)
    event.returned = true
    this.save()
    return answer
  }
  remedy(team, ms) {
    assert(!metered(this.s.authors?.budget), "Fixed window deadline")
    assert(this.s.stage === "open" && this.active.includes(team))
    const t = this.current[team]
    assert(t.originalDeadline === undefined, "Fixed window deadline")
    const fault = t.launches?.find((l) => l.status === "fault" && !l.remedy)
    assert(
      fault &&
        t.started !== undefined &&
        !t.locked &&
        Number.isSafeInteger(ms) &&
        ms > 0 &&
        ms <= fault.ended - fault.preparing,
    )
    const before = t.deadline
    t.deadline += ms
    fault.remedy = { at: this.clock(), before, ms, after: t.deadline }
    this.s.interventions.push({
      reason: "infrastructure",
      team,
      day: this.day,
      ...fault.remedy,
    })
    this.save()
  }
  // Operator accounting is numeric and optional. Never persist provider envelopes.
  observe(team, usage) {
    assert(!metered(this.s.authors?.budget), "Use a request receipt")
    assert(this.teams.includes(team) && this.current)
    const allowed = [
      "inputTokens",
      "outputTokens",
      "cachedTokens",
      "reasoningTokens",
      "costUsd",
      "queueMs",
      "latencyMs",
    ]
    assert(
      Object.keys(usage).every(
        (k) =>
          allowed.includes(k) && Number.isFinite(usage[k]) && usage[k] >= 0,
      ),
    )
    this.current[team].usage.push({ at: this.clock(), ...usage })
    this.save()
  }
  intervene(reason) {
    assert(
      [
        "restart",
        "technical-retry",
        "evidence-restored",
        "abort-missing-opening",
      ].includes(reason),
    )
    if (reason === "abort-missing-opening") {
      assert(
        this.day === 1 &&
          this.s.stage === "open" &&
          this.teams.some((team) => !this.current[team].selected),
      )
      this.s.stage = "aborted"
    }
    this.s.interventions.push({ reason, at: this.clock(), day: this.day })
    this.save()
  }
  freeze() {
    requireSettled(this.s)
    assert(
      !this.s.support?.some((t) => t.locked === undefined),
      "Close support windows first",
    )
    assert.equal(this.s.stage, "open")
    if (this.config.edition && !this.config.rehearsal)
      assert(
        this.s.authors?.policy === "A" &&
          this.active.every((team) => this.current[team].launches?.length),
        "Managed authors required",
      )
    const now = this.clock()
    for (const team of this.active) {
      const t = this.current[team]
      assert(t.locked !== undefined || now >= t.deadline, "Open window")
      assert(
        t.originalDeadline === undefined || t.originalDeadline === t.deadline,
        "Deadline changed",
      )
      assert(
        !["identity", "transport", "provider", "billing"].includes(
          t.providerStop,
        ) &&
          !t.launches?.some((l) => !l.ended) &&
          !t.activity.some((e) => !e.status || e.status === "quarantined") &&
          !t.usage.some(
            (u) =>
              ["running", "quarantined"].includes(u.toolStatus) ||
              u.status === "outstanding" ||
              u.status === "uncertain" ||
              (u.provider && u.costUsd === null),
          ),
        "Reconcile interrupted author work first",
      )
      assert(
        !t.practice.some((p) => p.status === "running") &&
          !t.submissions.some((c) => c.status === "pending"),
        "Reconcile interrupted author work first",
      )
      for (const p of t.practice)
        if (p.status === "verified")
          assert.deepEqual(p.result, this.backend.evidence(this.dir, p.row))
      assert(t.selected, "Missing opening entry. Restore evidence or abort.")
      assert.deepEqual(this.owned(team, t.selected.id), t.selected)
      this.load(t.selected.sourceHash)
      this.load(t.workspace)
    }
    const entries = {}
    for (const team of this.active) {
      const t = this.current[team]
      t.locked ??= t.deadline
      entries[team] = t.selected
      write(
        this.dir + "/fielded/" + this.day + "-" + team + ".ts",
        this.load(t.selected.sourceHash),
      )
    }
    if (this.day > this.config.days) {
      const plan = nextCup(this.config, this.latest())
      assert(!plan.reserve)
      const { id, rows } = cupSchedule(this.config, plan, this.day)
      return this.lockBatch(id, rows, entries)
    }
    const rows = this.plan.schedule[this.day]
    this.lockBatch(
      "day-" + this.day,
      this.day === 1 ? [...this.plan.schedule[0], ...rows] : rows,
      entries,
    )
  }
  lockBatch(id, rows, entries) {
    const jobs = rows.map((row) => bind(this.plan.id, row, entries))
    assert.equal(new Set(jobs.map((r) => r.matchId)).size, rows.length)
    this.s.batch = { id, jobs, locked: this.clock() }
    this.s.stage = "frozen"
    this.save()
  }
  run(row, session, onStart, permit) {
    const board = this.boards.find((b) => b.id === row.arena)
    assert.equal(board.geometry, row.geometry)
    return this.backend.execute(
      this.dir,
      row,
      board,
      {
        bottom: this.load(row.bottomRevision.sourceHash),
        top: this.load(row.topRevision.sourceHash),
      },
      this.clock,
      session,
      onStart,
      permit,
    )
  }
  checkBatch() {
    const { id, jobs } = this.s.batch
    const entries = this.entries()
    const index = this.s.releases.length - this.config.days
    let expected
    if (this.day > this.config.days) {
      const previous = this.latest()
      const plan = nextCup(this.config, previous)
      assert.equal(this.day, previous.day + Number(!plan.reserve))
      const batch = cupSchedule(this.config, plan, this.day)
      assert.equal(id, batch.id)
      expected = batch.rows
    } else if (index < 0) {
      assert.equal(id, "day-" + this.day)
      expected =
        this.day === 1
          ? this.plan.schedule.slice(0, 2).flat()
          : this.plan.schedule[this.day]
    } else {
      assert.equal(id, "tie-" + (index + 1))
      expected = matrix(
        this.latest().decision.next.teams,
        this.config.reserves[index],
        "tiebreak",
        this.day,
      )
    }
    assert.deepEqual(
      jobs,
      expected.map((row) => bind(this.plan.id, row, entries)),
    )
  }
  play(limit = Infinity) {
    assert(["frozen", "verified"].includes(this.s.stage))
    this.checkBatch()
    for (const row of this.s.batch.jobs) {
      if (limit-- <= 0) return
      if (this.s.stage === "verified") this.backend.evidence(this.dir, row)
      else this.run(row)
    }
    this.s.stage = "verified"
    this.save()
  }
  verifyBatch() {
    assert(["frozen", "verified"].includes(this.s.stage))
    this.checkBatch()
    requireSettled(this.s)
    for (const row of this.s.batch.jobs) {
      if (this.backend.checkRecording)
        this.backend.checkRecording(
          this.dir,
          row,
          this.boards.find((b) => b.id === row.arena),
        )
      this.backend.evidence(this.dir, row)
    }
    if (this.s.stage === "frozen") {
      this.s.stage = "verified"
      this.save()
    }
  }
  releaseData(ref) {
    const data = read(this.dir + "/releases/" + ref.id + ".json")
    assert.equal(digest(data), ref.hash)
    if (ref.id.startsWith("cup-")) {
      const atlas = this.config.atlas
      for (const proof of data.openings)
        verifyOpening(atlas.root, atlas.commitment, proof)
    } else if (this.config.atlas)
      assert.deepEqual(data.opening, releaseProof(this.config.atlas, ref.id))
    return data
  }
  latest() {
    return this.s.releases.length
      ? this.releaseData(this.s.releases.at(-1))
      : null
  }
  checkRelease(ref) {
    const data = this.releaseData(ref)
    assert.deepEqual(
      data.games,
      ref.jobs.map((row) => this.backend.evidence(this.dir, row)),
    )
  }
  feed(team, matchId) {
    assert(this.teams.includes(team), "Unknown seat")
    if (matchId)
      return this.backend.publicReplay(this.dir, this.releasedRow(matchId))
    return this.s.releases.map((ref) => this.releaseData(ref))
  }
  releasedRow(matchId) {
    for (const ref of this.s.releases) {
      const row = ref.jobs.find((j) => j.matchId === matchId)
      if (row) {
        const game = this.releaseData(ref).games.find(
          (g) => g.matchId === matchId,
        )
        assert.deepEqual(game, this.backend.evidence(this.dir, row))
        return row
      }
    }
    assert.fail("No released replay")
  }
  release() {
    if (this.s.stage === "released") {
      this.checkRelease(this.s.releases.at(-1))
      return this.latest()
    }
    assert.equal(this.s.stage, "verified", "Incomplete batch")
    const { id, jobs } = this.s.batch
    this.verifyBatch()
    const games = jobs.map((row) => this.backend.evidence(this.dir, row))
    for (const team of this.active) {
      const t = this.current[team]
      assert.equal(
        hash(
          readFileSync(this.dir + "/fielded/" + this.day + "-" + team + ".ts"),
        ),
        t.selected.sourceHash,
      )
      this.load(t.selected.sourceHash)
      this.load(t.workspace)
    }
    if (this.day > this.config.days) {
      const { data } = cupRelease(
        this,
        this.latest(),
        this.s.batch,
        games,
        this.day,
      )
      return this.commitRelease(data)
    }
    const prior = this.s.releases.map((ref) => this.releaseData(ref))
    const all = [...prior.flatMap((d) => d.games), ...games]
    const table = standings(
      this.teams,
      all.filter((g) => g.stage === "league"),
    )
    const series = [...prior.map((r) => r.games), games].filter(
      (g) => g[0].stage === "tiebreak",
    )
    const decision =
      this.day === this.config.days
        ? resolution(
            table,
            this.config.cutoff,
            series,
            this.config.reserves.length,
          )
        : null
    const statements = id.startsWith("day-")
      ? Object.fromEntries(
          this.teams.map((team) => [team, this.current[team].statement]),
        )
      : {}
    const data = {
      format,
      id,
      day: this.day,
      games,
      statements,
      ...(this.config.atlas
        ? { opening: releaseProof(this.config.atlas, id) }
        : {}),
      table,
      decision,
    }
    return this.commitRelease(data)
  }
  commitRelease(data) {
    const { id, jobs, locked } = this.s.batch
    write(this.dir + "/releases/" + id + ".json", data)
    this.s.releases.push({
      id,
      hash: digest(data),
      jobs,
      locked,
      at: this.clock(),
    })
    delete this.s.batch
    this.s.stage = "released"
    // This one atomic write makes every replay and the table readable together.
    this.save()
    return data
  }
  tiebreak() {
    assert.equal(this.s.stage, "released")
    this.checkRelease(this.s.releases.at(-1))
    const decision = this.latest().decision
    assert(
      decision?.next && !decision.exhausted,
      "No available consequential tiebreak",
    )
    const index = this.s.releases.length - this.config.days
    const entries = this.entries()
    this.lockBatch(
      "tie-" + (index + 1),
      matrix(
        decision.next.teams,
        this.config.reserves[index],
        "tiebreak",
        this.day,
      ),
      entries,
    )
  }
  firstChangedLine(t) {
    if (!t.incumbent || !t.selected || t.incumbent.id === t.selected.id)
      return null
    const before = this.load(t.incumbent.sourceHash).split("\n")
    const after = this.load(t.selected.sourceHash).split("\n")
    let n = 0
    while (before[n] === after[n] && n < before.length) n++
    return n + 1
  }
  audit() {
    const releases = this.s.releases.map((ref) => {
      this.checkRelease(ref)
      return this.releaseData(ref)
    })
    return {
      format,
      interventions: this.s.interventions,
      authors: this.s.authors,
      rounds: this.s.days.flatMap((day, i) =>
        Object.keys(day).map((team) => {
          const t = day[team]
          this.load(t.workspace)
          for (const submission of t.submissions)
            this.load(submission.revision.sourceHash)
          for (const p of t.practice)
            if (p.status === "verified")
              assert.deepEqual(p.result, this.backend.evidence(this.dir, p.row))
          if (t.selected && releases.some((r) => r.day === i + 1))
            assert.equal(
              hash(
                readFileSync(
                  this.dir + "/fielded/" + (i + 1) + "-" + team + ".ts",
                ),
              ),
              t.selected.sourceHash,
            )
          for (const { snapshot } of t.snapshots) this.load(snapshot)
          for (const event of t.activity)
            for (const key of ["notebook", "selfReport"])
              if (event[key]) this.load(event[key])
          const results = releases
            .flatMap((d) => d.games)
            .filter((g) => g.day === i + 1 && [g.bottom, g.top].includes(team))
            .map((g) => ({
              matchId: g.matchId,
              stage: g.stage,
              terrain: g.terrain,
              stones: g.stones,
              formation: g.formation,
              side: g.bottom === team ? "bottom" : "top",
              initiative: g.first === team ? "first" : "second",
              points: g.stage === "league" ? points(g.winner, team) : null,
              winner: g.winner,
            }))
          return {
            team,
            day: i + 1,
            choice: t.choice,
            cup: t.cup,
            selected: t.selected,
            retained: !!t.selected && t.selected.id === t.incumbent?.id,
            previous: t.incumbent,
            firstChangedLine: this.firstChangedLine(t),
            matchedPractice: matchedPractice(team, t),
            submissions: t.submissions,
            selections: t.selections,
            workspace: t.workspace,
            practiceAttempts: t.practice.length,
            practiceVerified: t.practice.filter((p) => p.status === "verified")
              .length,
            started: t.started,
            deadline: t.deadline,
            locked: t.locked,
            elapsedMs: t.locked === undefined ? null : t.locked - t.started,
            tools: t.activity.length,
            errors: t.activity.filter((a) => a.status !== "ok"),
            usage: t.usage,
            launches: t.launches,
            selfReport: t.review,
            results,
          }
        }),
      ),
    }
  }
}

// Compare only existing observations in this session. Require an identical
// rival revision, geometry, settings, seed and both physical conditions.
function matchedPractice(team, turn) {
  const earlier = new Map()
  const pairs = []
  for (const { row, result, status } of turn.practice) {
    if (status !== "verified") continue
    const bottom = row.bottom === team
    const own = bottom ? row.bottomRevision : row.topRevision
    const other = bottom ? row.topRevision : row.bottomRevision
    const condition = digest([
      other,
      row.geometry,
      row.rules,
      row.seed,
      bottom,
      row.first === team,
    ])
    const before = earlier.get(condition)
    const after = {
      matchId: row.matchId,
      revision: own.id,
      points: points(result.winner, team),
    }
    if (before && before.revision !== after.revision)
      pairs.push({ before, after, delta: after.points - before.points })
    earlier.set(condition, after)
  }
  return pairs
}
