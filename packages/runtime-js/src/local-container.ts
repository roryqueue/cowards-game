import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { Worker } from "node:worker_threads"
import { DEFAULT_RUNTIME_LIMITS } from "@cowards/spec"
import type { StrategyExecutionAdapter } from "./adapter.js"
import { DEFAULT_CONTAINER_SUBPROCESS_IMAGE } from "./container-subprocess-adapter.js"
import { SUBPROCESS_HARNESS_SOURCE } from "./subprocess-harness.js"
import {
  encodeSubprocessIpcRequest,
  parseSubprocessIpcResponse,
  SUBPROCESS_STDOUT_BYTES,
} from "./subprocess-ipc.js"

// One container per entrant per practice Match. Only this trusted relay
// survives between calls. Each invocation starts an empty Node process with
// the same harness and JSON protocol as the single-call subprocess adapter.
const relay = `
import { spawnSync } from "node:child_process"
import { createInterface } from "node:readline"
const harness = ${JSON.stringify(SUBPROCESS_HARNESS_SOURCE)}
const send = (text) => process.stdout.write(text + "\\n")
setTimeout(() => process.exit(1), 180000).unref()
send("ready")
for await (const input of createInterface({ input: process.stdin })) {
  const result = spawnSync(process.execPath, [
    "--permission", "--max-old-space-size=32", "--input-type=module", "--eval", harness
  ], {
    input, encoding: "utf8", env: {}, timeout: ${DEFAULT_RUNTIME_LIMITS.timeoutMs},
    killSignal: "SIGKILL", maxBuffer: ${SUBPROCESS_STDOUT_BYTES}
  })
  if (result.error?.code === "ETIMEDOUT") {
    send(JSON.stringify({ok:false,violation:{type:"TIMEOUT",message:"Strategy execution timed out"}}))
  } else if (result.error || result.status !== 0 || result.stderr || !result.stdout || result.stdout.includes("\\n")) {
    process.exit(1)
  } else {
    send(result.stdout)
  }
}
`

// The kernel is synchronous. A trusted host Worker handles asynchronous
// Docker transport only. No Strategy code runs in the host Worker.
const transport = `
import { parentPort, workerData } from "node:worker_threads"
import { spawn } from "node:child_process"
const { args, shared } = workerData
const signal = new Int32Array(shared, 0, 1)
const output = Buffer.from(shared, 4)
const child = spawn("docker", args, {
  stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env.PATH }
})
function wake(status) {
  Atomics.store(signal, 0, status)
  Atomics.notify(signal, 0)
}
function fail() {
  wake(-1)
  child.kill("SIGKILL")
  parentPort.close()
}
let length = 0
child.on("error", fail)
child.on("close", () => wake(-1))
child.stdin.on("error", fail)
child.stdout.on("data", chunk => {
  const end = chunk.indexOf(10)
  if (length + chunk.length > output.length || (end !== -1 && end !== chunk.length - 1)) return fail()
  chunk.copy(output, length)
  length += chunk.length
  if (end !== -1) {
    if (length <= 1) return fail()
    wake(length - 1)
    length = 0
  }
})
parentPort.on("message", input => child.stdin.write(input + "\\n"))
`

export interface PracticeContainer {
  adapter: StrategyExecutionAdapter
  close(): void
}

export const openPracticeContainer = (): PracticeContainer => {
  const name = `cowards-practice-${randomUUID()}`
  const shared = new SharedArrayBuffer(SUBPROCESS_STDOUT_BYTES + 5)
  const signal = new Int32Array(shared, 0, 1)
  const args = [
    "run",
    "--pull=never",
    "--rm",
    "--name",
    name,
    "-i",
    "--user",
    "node",
    "--network",
    "none",
    "--read-only",
    "--memory",
    "128m",
    "--cpus",
    "1",
    "--pids-limit",
    "32",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    DEFAULT_CONTAINER_SUBPROCESS_IMAGE,
    "node",
    "--input-type=module",
    "--eval",
    relay,
  ]
  const worker = new Worker(
    new URL(
      "data:text/javascript;charset=utf-8," + encodeURIComponent(transport),
    ),
    {
      workerData: { args, shared },
      env: { PATH: process.env.PATH },
      execArgv: [],
    },
  )
  worker.on("error", () => {
    Atomics.store(signal, 0, -1)
    Atomics.notify(signal, 0)
  })
  const read = (timeout: number) => {
    const wait = Atomics.wait(signal, 0, 0, timeout)
    const length = Atomics.load(signal, 0)
    if (wait === "timed-out" || length <= 0)
      throw new Error("Practice transport unavailable")
    return new TextDecoder("utf-8", { fatal: true }).decode(
      new Uint8Array(shared, 4, length),
    )
  }
  const close = () => {
    const result = spawnSync("docker", ["rm", "--force", name], {
      env: { PATH: process.env.PATH },
      timeout: 10000,
      stdio: "ignore",
    })
    void worker.terminate()
    if (result.error || result.status !== 0)
      throw new Error("Practice cleanup failed")
  }
  try {
    if (read(15000) !== "ready") throw new Error("Practice startup failed")
  } catch (error) {
    close()
    throw error
  }
  return {
    close,
    adapter: {
      metadata: {
        id: "practice-container",
        label: "Local Workshop practice",
        default: false,
        productionReadiness: "prototype",
        isolationBoundary:
          "One Docker container per player, one Node subprocess per call.",
        notes: ["Practice only. No counted execution or host fallback."],
        runtimeControls: {
          timeout: true,
          timeoutMs: DEFAULT_RUNTIME_LIMITS.timeoutMs,
          outputByteLimit: true,
          stdoutBytes: SUBPROCESS_STDOUT_BYTES,
          stderrBytes: SUBPROCESS_STDOUT_BYTES,
          environment: "empty",
          execArgv: "empty",
          filesystem: "read-only-root",
          network: "disabled",
          shell: "disabled",
          resourceLimits: [
            "128 MiB",
            "1 CPU",
            "32 processes",
            "32 MiB guest old space",
          ],
        },
      },
      execute(request) {
        const input = encodeSubprocessIpcRequest({
          source: request.source,
          methodName: request.methodName,
          input: request.input,
          outputByteLimit: request.outputByteLimit,
        })
        if (Atomics.exchange(signal, 0, 0) <= 0)
          throw new Error("Practice transport closed")
        worker.postMessage(input)
        return parseSubprocessIpcResponse(read(5000), request.outputByteLimit)
      },
    },
  }
}
