import { setTimeout, clearTimeout } from "node:timers"
import assert from "node:assert/strict"
import { execFile, spawn } from "node:child_process"
import { once } from "node:events"
import { Buffer } from "node:buffer"
import { randomUUID } from "node:crypto"
import { cleanup, stopGroup, killGroup } from "./supervision.mjs"
export { cleanup } from "./supervision.mjs"
import process from "node:process"
import { promisify } from "node:util"
import * as runner from "../runner.mjs"

const env = { PATH: process.env.PATH }
const command = promisify(execFile)
const docker = (...args) => command("docker", args, { env, timeout: 15000 })
export async function imageId() {
  const { stdout } = await docker(
    "image",
    "inspect",
    "--format={{.Id}}",
    "cowards-author:4.0.0",
  )
  assert(/^sha256:[a-f0-9]{64}$/.test(stdout.trim()))
  return stdout.trim()
}

// No host mounts or archives. Read only bounded regular files. A link, pipe,
// socket or concurrent change cannot make the operator follow a guest path.
const transfer = String.raw`
import sys,json,os,stat,re
def valid(name):
    return re.fullmatch(r'[a-zA-Z0-9_-][a-zA-Z0-9._-]{0,95}',name)
if sys.argv[1]=='restore':
    for name,content in json.load(sys.stdin).items():
        assert valid(name)
        with open(name,'x',encoding='utf8') as f: f.write(content)
else:
    files={}
    size=0
    for name in sorted(os.listdir('.')):
        if not valid(name) or not stat.S_ISREG(os.lstat(name).st_mode): continue
        fd=os.open(name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        with os.fdopen(fd,'rb') as f:
            if not stat.S_ISREG(os.fstat(fd).st_mode): continue
            data=f.read(1048577)
        if len(data)>1048576: continue
        try: value=data.decode('utf8')
        except UnicodeError: continue
        size+=len(data)
        if size>4194304 or len(files)>=256: sys.exit(2)
        files[name]=value
    print(json.dumps(files,ensure_ascii=False))
`
// PID 1 exits at the deadline even if the host event loop stalls. EOF on
// the operator's pipe also shuts down the namespace, including orphan jobs.
const guard = `import sys,select,time
print("ready",flush=True)
if select.select([sys.stdin],[],[],60)[0]:
    deadline=sys.stdin.readline().strip()
    if deadline: select.select([sys.stdin],[],[],max(0,int(deadline)/1000-time.time()))
`
export class Workspace {
  controller = new globalThis.AbortController()
  jobs = new Set()
  constructor(session, image) {
    assert(
      /^[a-f0-9-]{36}$/.test(session) && /^sha256:[a-f0-9]{64}$/.test(image),
    )
    this.session = session
    this.image = image
    this.name = "cg-author-" + session
    this.signal = this.controller.signal
  }
  async ready(files) {
    await cleanup(this.session)
    const child = (this.child = spawn(
      "docker",
      [
        "run",
        "-i",
        "--rm",
        "--pull=never",
        "--name",
        this.name,
        "--label",
        "cg.author=" + this.session,
        "--network=none",
        "--read-only",
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--user=65534:65534",
        "--cpus=1",
        "--memory=768m",
        "--memory-swap=768m",
        "--pids-limit=64",
        "--ulimit=core=0",
        "--shm-size=8m",
        "--log-driver=none",
        "--tmpfs=/work:rw,nosuid,nodev,noexec,size=128m,mode=1777",
        "--tmpfs=/tmp:rw,nosuid,nodev,noexec,size=16m,mode=1777",
        this.image,
        "python",
        "-I",
        "-S",
        "-c",
        guard,
      ],
      { env, stdio: ["pipe", "pipe", "ignore"] },
    ))
    child.stdin.on("error", () => {})
    child.on("close", () => this.controller.abort())
    await Promise.race([
      once(child.stdout, "data", {
        signal: globalThis.AbortSignal.timeout(30000),
      }),
      once(child, "close").then(() => {
        throw Error("Image unavailable")
      }),
    ])
    await this.exec(
      ["python", "-I", "-S", "-c", transfer, "restore"],
      JSON.stringify(files),
    )
  }
  arm(deadline) {
    assert(Number.isSafeInteger(deadline) && deadline > Date.now())
    this.deadline = deadline
    this.child.stdin.write(deadline + "\n")
    this.timer = setTimeout(
      () => this.controller.abort(),
      Math.max(0, deadline - Date.now()),
    )
    this.signal.addEventListener(
      "abort",
      () => {
        void this.stop()
      },
      { once: true },
    )
    this.signal.throwIfAborted()
  }
  exec(args, input = "") {
    this.signal.throwIfAborted()
    return new Promise((resolve, reject) => {
      const child = execFile(
        "docker",
        ["exec", "-i", this.name, ...args],
        { env, signal: this.signal, maxBuffer: 5 * 1024 * 1024 },
        (error, stdout, stderr) => {
          if (error && (args[0] !== "sh" || typeof error.code !== "number"))
            return reject(Error("Workspace command failed"))
          resolve({ code: error?.code ?? 0, stdout, stderr })
        },
      )
      child.stdin.on("error", () => {})
      child.stdin.end(input)
    })
  }
  async snapshot() {
    return JSON.parse(
      (await this.exec(["python", "-I", "-S", "-c", transfer, "save"])).stdout,
    )
  }
  job(data, onStart) {
    this.signal.throwIfAborted()
    assert(this.deadline > Date.now())
    const job = randomUUID()
    const input = JSON.stringify(data)
    return new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--import", "tsx", import.meta.dirname + "/worker.mjs"],
        {
          detached: true,
          env: {
            ...env,
            CG_AUTHOR_SESSION: this.session,
            CG_AUTHOR_JOB: job,
            COWARDS_PRACTICE_COMPILER_ID:
              process.env.COWARDS_PRACTICE_COMPILER_ID,
          },
          stdio: ["pipe", "pipe", "ignore"],
        },
      )
      child.stdin.on("error", () => {})
      child.on("error", () => {}) // close also follows spawn failures
      if (!child.pid) return reject(Error("Worker unavailable"))
      const watch = spawn(
        process.execPath,
        [
          import.meta.dirname + "/watch.mjs",
          this.session,
          String(child.pid),
          String(this.deadline),
        ],
        { env, detached: true, stdio: ["pipe", "ignore", "ignore"] },
      )
      watch.stdin.on("error", () => {})
      watch.on("error", () => this.controller.abort())
      const watched = new Promise((done) => watch.once("close", done))
      let result = ""
      let overflow = false
      child.stdout.setEncoding("utf8").on("data", (part) => {
        if (result.length + part.length > 65536) overflow = true
        else result += part
      })
      this.jobs.add(child)
      child.done = new Promise((done) => child.once("close", done)).then(
        async (code) => {
          // A dead worker can leave its Go child, Docker clients and guests.
          // Reap just this group even when a sibling practice is still active.
          try {
            await stopGroup(child.pid)
            await cleanup(this.session, job, code !== 0)
          } catch {
            this.controller.abort()
            throw Object.assign(Error("Worker cleanup uncertain"), {
              code: "UNCERTAIN",
            })
          } finally {
            watch.stdin.end("settled")
            await watched
            this.jobs.delete(child)
          }
          if (code !== 0 || overflow)
            throw Object.assign(Error("Official worker failed"), {
              workerExit: overflow
                ? "overflow"
                : child.signalCode
                  ? "signal"
                  : "exit",
            })
          const answer = JSON.parse(result)
          assert(
            data.kind === "compile"
              ? typeof answer === "boolean"
              : answer.matchId === data.row.matchId,
          )
          if (data.kind === "practice")
            assert.deepEqual(answer, runner.evidence(data.dir, data.row))
          return answer
        },
      )
      child.done.then(resolve, reject)
      // No private input or side effect before the owner is durable.
      try {
        onStart?.({ group: child.pid, job, bytes: Buffer.byteLength(input) })
        child.stdin.end(input)
      } catch {
        child.stdin.end()
      }
    })
  }
  stop() {
    if (!this.stopped) {
      this.stopped = this.shutdown()
      this.stopped.catch(() => {})
    }
    return this.stopped
  }
  async shutdown() {
    clearTimeout(this.timer)
    this.child?.stdin.end()
    const stopped = Array.from(this.jobs, async (child) => {
      killGroup(child.pid)
      await child.done.catch((error) => {
        if (error.code === "UNCERTAIN") throw error
      })
    })
    await Promise.all([cleanup(this.session), ...stopped])
  }
}
export function supervised(workspaces) {
  return {
    ...runner,
    validate: (source, session, onStart) =>
      workspaces.get(session).job({ kind: "compile", source }, onStart),
    execute: (dir, row, board, sources, clock, session, onStart) =>
      workspaces
        .get(session)
        .job({ kind: "practice", dir, row, board, sources }, onStart),
  }
}
