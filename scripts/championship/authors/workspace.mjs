import { setTimeout, clearTimeout } from "node:timers"
import assert from "node:assert/strict"
import { execFile, spawn } from "node:child_process"
import { once } from "node:events"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { setTimeout as wait } from "node:timers/promises"
import { tmpdir } from "node:os"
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
export async function cleanup(session) {
  assert(/^[a-f0-9-]{36}$/.test(session))
  const list = async () =>
    (await docker("ps", "-aq", "--filter", "label=cg.author=" + session)).stdout
      .trim()
      .split(/\s+/)
      .filter(Boolean)
  // Docker's --rm can race an explicit removal. Wait for daemon confirmation.
  for (let i = 0; i < 12; i++) {
    const ids = await list()
    if (!ids.length) return
    await docker("rm", "-f", ...ids).catch(() => {})
    await wait(100)
  }
  assert.equal((await list()).length, 0, "Author cleanup failed")
}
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
    // Label the compiler and both practice guests without changing the runtime.
    this.bin = mkdtempSync(tmpdir() + "/cg-author-")
    writeFileSync(
      this.bin + "/docker",
      `#!/bin/sh
PATH="\${PATH#*:}"
if [ "$1" = run ]; then
  shift
  exec docker run --label cg.author=${this.session} "$@"
fi
exec docker "$@"
`,
      { mode: 0o700 },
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
  job(data) {
    this.signal.throwIfAborted()
    assert(this.deadline > Date.now())
    return new Promise((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ["--import", "tsx", import.meta.dirname + "/worker.mjs"],
        {
          detached: true,
          env: { PATH: this.bin + ":" + env.PATH },
          stdio: ["pipe", "pipe", "ignore"],
        },
      )
      const watch = spawn(
        process.execPath,
        [import.meta.dirname + "/watch.mjs", this.session, String(child.pid)],
        { env, detached: true, stdio: ["pipe", "ignore", "ignore"] },
      )
      watch.stdin.on("error", () => {})
      watch.on("error", () => this.controller.abort())
      this.jobs.add(child)
      let result = ""
      child.stdout.setEncoding("utf8").on("data", (part) => (result += part))
      child.on("error", reject)
      child.on("close", (code) => {
        watch.stdin.end("settled")
        this.jobs.delete(child)
        if (code !== 0) return reject(Error("Official worker failed"))
        try {
          resolve(JSON.parse(result))
        } catch {
          reject(Error("Broken worker response"))
        }
      })
      child.stdin.on("error", () => {})
      child.stdin.end(JSON.stringify(data))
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
      const close = once(child, "close", {
        signal: globalThis.AbortSignal.timeout(5000),
      })
      try {
        process.kill(-child.pid, "SIGKILL")
      } catch (error) {
        // macOS can report EPERM for a group whose leader is exiting.
        // Require observed process exit and daemon cleanup either way.
        if (!["ESRCH", "EPERM"].includes(error.code)) throw error
      }
      await close
    })
    await Promise.all([cleanup(this.session), ...stopped])
    if (this.bin) rmSync(this.bin, { recursive: true, force: true })
  }
}
export function supervised(workspaces) {
  return {
    ...runner,
    validate: (source, session) =>
      workspaces.get(session).job({ kind: "compile", source }),
    execute: (dir, row, board, sources, clock, session) =>
      workspaces
        .get(session)
        .job({ kind: "practice", dir, row, board, sources }),
  }
}
