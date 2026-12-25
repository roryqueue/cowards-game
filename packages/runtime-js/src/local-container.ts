import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { Worker } from "node:worker_threads"
import {
  DEFAULT_RUNTIME_LIMITS,
  StrategyRuntimeRequestEnvelopeSchema,
  AuthorRuntimeRequestSchema,
  CoveredAuthorRuntimeRequestSchema,
  revisionCallbacks,
  revisionVisibility,
  CoveredRuntimeRequestV1Schema,
  StrategyRuntimeResponseEnvelopeSchema,
  type StrategyRevision,
} from "@cowards/spec"
import type { StrategyExecutionAdapter } from "./adapter.js"
import { DEFAULT_CONTAINER_SUBPROCESS_IMAGE } from "./container-subprocess-adapter.js"
import { SUBPROCESS_HARNESS_SOURCE } from "./subprocess-harness.js"
import {
  encodeSubprocessIpcRequest,
  parseSubprocessIpcResponse,
  SUBPROCESS_STDOUT_BYTES,
} from "./subprocess-ipc.js"

// The trusted relay receives at most one entrant's Strategy. Each call starts
// a new guest process with no environment, shared guest heap or host mounts.
// Wasmtime receives no preopened directories, argv or environment.
const relay = (language: string) => `
import { spawnSync } from "node:child_process"
import { createInterface } from "node:readline"
import { writeFileSync } from "node:fs"
const language = ${JSON.stringify(language)}
const wasm = language === "rust" || language === "zig"
const harness = ${JSON.stringify(SUBPROCESS_HARNESS_SOURCE)}
const binary = wasm ? "/usr/local/bin/wasmtime" : language === "python" ? "/usr/local/bin/python3" : process.execPath
const args = wasm ? [
  "run", "-C", "compiler=winch,parallel-compilation=n,cache=n",
  "-O", "memory-reservation=1048576,memory-reservation-for-growth=0,memory-guard-size=0",
  "-W","fuel=10000000,max-memory-size=67108864,max-wasm-stack=1048576,trap-on-grow-failure=y",
  "/tmp/strategy.wasm"
] : language === "python" ? [
  "-I", "-S", "-B", "/provider/python_runtime_host.py"
] : [
  "--permission", "--max-old-space-size=32", "--input-type=module", "--eval", harness
]
const send = text => process.stdout.write(text + "\\n")
const fail = type => send(JSON.stringify({ok:false,violation:{type,message:"Strategy exceeded a runtime limit or produced invalid output."}}))
setTimeout(() => process.exit(1), 180000).unref()
let initialized = !wasm
if (initialized) send("ready")
for await (const input of createInterface({ input: process.stdin })) {
  if(!initialized){
    writeFileSync("/tmp/strategy.wasm", Buffer.from(input,"base64"),{flag:"wx",mode:0o400})
    initialized=true
    send("ready")
    continue
  }
  const result = spawnSync(binary,args, {
    input, encoding: "utf8", env: {}, timeout: ${DEFAULT_RUNTIME_LIMITS.timeoutMs},
    killSignal: "SIGKILL", maxBuffer: ${SUBPROCESS_STDOUT_BYTES}
  })
  if (result.error?.code === "ETIMEDOUT") fail("TIMEOUT")
  else if (result.error?.code === "ENOBUFS" || Buffer.byteLength(result.stderr ?? "") > ${DEFAULT_RUNTIME_LIMITS.stderrBytes}) fail("OVERSIZED_OUTPUT")
  else if (result.error || result.signal) process.exit(1)
  else if (wasm && result.status !== 0 && result.stderr.includes("all fuel consumed")) fail("TIMEOUT")
  else if (wasm && result.status !== 0 && result.stderr.includes("wasm trap:")) fail("THROWN_EXCEPTION")
  else if (result.status !== 0) process.exit(1)
  else if (result.stderr || !result.stdout) fail("INVALID_OUTPUT")
  else if (language === "typescript") {
    if (result.stdout.includes("\\n")) process.exit(1)
    send(result.stdout)
  } else {
    // The external adapter owns failure attribution, never the WASM guest.
    try {
      const response = JSON.stringify({ok:true,value:JSON.parse(result.stdout)})
      if (Buffer.byteLength(response) > ${SUBPROCESS_STDOUT_BYTES}) fail("OVERSIZED_OUTPUT")
      else send(response)
    }
    catch { fail("INVALID_OUTPUT") }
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
child.on("close", () => {
  wake(-1)
  parentPort.close()
})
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
parentPort.on("message", input => {
  if (input === null) return fail()
  child.stdin.write(input + "\\n")
})
`

export interface PracticeContainer {
  adapter: StrategyExecutionAdapter
  close(): void
}

// Optional operator labels identify only this supervised job. Never
// forward the host environment or author files to a Strategy guest.
export function practiceGuestLabels(): string[] {
  const session = process.env.CG_AUTHOR_SESSION
  const job = process.env.CG_AUTHOR_JOB
  if (session === undefined && job === undefined) {
    const key = process.env.CG_MATCH_KEY
    if (key === undefined) return []
    if (!/^[a-f0-9]{64}$/.test(key)) throw new Error("Invalid Match label")
    return ["--label", "cg.match=" + key]
  }
  const id = /^[a-f0-9-]{36}$/
  if (!session || !job || !id.test(session) || !id.test(job))
    throw new Error("Invalid practice supervision")
  return ["--label", "cg.author=" + session, "--label", "cg.job=" + job]
}

export const openPracticeContainer = (
  revision?: StrategyRevision,
): PracticeContainer => {
  const language = revision?.runtime.language.id ?? "typescript"
  if (!["typescript", "python", "rust", "zig"].includes(language))
    throw new Error("Unsupported practice language")
  const wasm = language === "rust" || language === "zig"
  const artifact = revision?.metadata.compiledArtifact?.bytesBase64
  if (wasm && !artifact) throw new Error("Practice artifact missing")
  const name = `cowards-practice-${randomUUID()}`
  const shared = new SharedArrayBuffer(SUBPROCESS_STDOUT_BYTES + 5)
  const signal = new Int32Array(shared, 0, 1)
  const args = [
    "run",
    ...practiceGuestLabels(),
    "--pull=never",
    "--rm",
    "--name",
    name,
    "-i",
    "--user",
    "65534:65534",
    "--network",
    "none",
    "--read-only",
    "--memory",
    "128m",
    "--memory-swap=128m",
    "--ulimit=core=0",
    "--cpus",
    "1",
    "--pids-limit",
    "32",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    ...(wasm ? ["--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=8m"] : []),
    ...(!revision
      ? [DEFAULT_CONTAINER_SUBPROCESS_IMAGE]
      : ["--platform=linux/amd64", "cowards-practice-runtime:v4.0.0"]),
    "node",
    "--input-type=module",
    "--eval",
    relay(language),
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
  const transportTimeout = new Error("Practice transport timed out")
  const read = (timeout: number) => {
    const wait = Atomics.wait(signal, 0, 0, timeout)
    const length = Atomics.load(signal, 0)
    if (wait === "timed-out") throw transportTimeout
    if (length <= 0) throw new Error("Practice transport unavailable")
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
    // Let the transport reap its Docker child. Terminating the Worker here
    // can strand an exited CLI process for the lifetime of the service.
    worker.postMessage(null)
    if (result.error || result.status !== 0) {
      console.error("practice-container cleanup_failed")
      throw new Error("Practice cleanup failed")
    }
  }
  try {
    if (wasm) worker.postMessage(artifact)
    if (read(15000) !== "ready") throw new Error("Practice startup failed")
  } catch (error) {
    // Cleanup can also fail. Preserve the startup signal without logging
    // exception details, commands, guest output or revision identifiers.
    console.error(
      error === transportTimeout
        ? "practice-container startup_timeout"
        : "practice-container startup_failed",
    )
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
          "One Docker container per player, one fresh guest subprocess per call.",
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
            ...(wasm
              ? ["64 MiB WASM memory", "10 million fuel"]
              : language === "typescript"
                ? ["32 MiB guest old space"]
                : []),
          ],
        },
      },
      execute(request) {
        const input =
          revision && language !== "typescript"
            ? JSON.stringify(
                (revisionCallbacks(revision.id) === "author-v1"
                  ? revisionVisibility(revision.id) === "clear-v1"
                    ? AuthorRuntimeRequestSchema
                    : CoveredAuthorRuntimeRequestSchema
                  : revisionVisibility(revision.id) === "clear-v1"
                    ? StrategyRuntimeRequestEnvelopeSchema
                    : CoveredRuntimeRequestV1Schema
                ).parse({
                  abiVersion: revision.runtime.abiVersion,
                  runtime: revision.runtime,
                  methodName: request.methodName,
                  input: request.input,
                  source: {
                    hash: revision.sourceHash,
                    bytes: revision.sourceBytes,
                    entrypoint: revision.runtime.package.entrypoint,
                    ...(wasm ? {} : { text: revision.source }),
                  },
                }),
              )
            : encodeSubprocessIpcRequest({
                source: request.source,
                methodName: request.methodName,
                input: request.input,
                outputByteLimit: request.outputByteLimit,
              })
        if (Atomics.exchange(signal, 0, 0) <= 0)
          throw new Error("Practice transport closed")
        worker.postMessage(input)
        const result = parseSubprocessIpcResponse(
          read(5000),
          request.outputByteLimit,
        )
        if (!result.ok)
          return {
            ok: false,
            violation: {
              type: result.violation.type,
              message: "Strategy runtime violation.",
            },
          }
        if (language === "typescript") return { ok: true, value: result.value }
        const envelope = StrategyRuntimeResponseEnvelopeSchema.safeParse(
          result.value,
        )
        // Keep the original JSON keys (including __proto__) for strict order
        // validation. A reconstructed generic record can lose unknown keys.
        if (envelope.success && envelope.data.ok)
          return {
            ok: true,
            value: (result.value as { value: typeof envelope.data.value })
              .value,
          }
        if (language === "python" && envelope.success && !envelope.data.ok) {
          if (envelope.data.failureKind === "systemFailure")
            throw new Error("Practice host failed")
          return {
            ok: false,
            violation: {
              type: envelope.data.violation.code,
              message: envelope.data.violation.publicMessage,
            },
          }
        }
        return {
          ok: false,
          violation: {
            type: "INVALID_OUTPUT",
            message: "Invalid Strategy runtime response",
          },
        }
      },
    },
  }
}
