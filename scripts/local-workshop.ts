// Start a private practice stack, or run the browser suite against that same stack.
import { execFileSync, spawn, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { setupWorkshopDatabase } from "./local-workshop-db.js"
import { runPreflight } from "./preflight.js"

if (process.env.NODE_ENV === "production")
  throw new Error("Local practice only")
const testing = process.argv.includes("--test")
const runtimeOrigin = "http://127.0.0.1:3107"
const goOrigin = "http://127.0.0.1:8087"
const secret = () => randomBytes(32).toString("hex")
const env = {
  ...process.env,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    "postgresql://cowards:cowards@127.0.0.1:55432/cowards_workshop",
  COWARDS_GO_BACKEND_DATA_MODE: "local-workshop",
  COWARDS_GO_BACKEND_ADDR: new URL(goOrigin).host,
  COWARDS_GO_BACKEND_URL: goOrigin,
  COWARDS_GO_ORCHESTRATION: "1",
  COWARDS_GO_BACKEND_INTERNAL_TOKEN: secret(),
  COWARDS_LOCAL_WORKSHOP: "1",
  COWARDS_RUNTIME_SERVICE_URL: runtimeOrigin,
  COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN: secret(),
  COWARDS_PROVIDER_VALIDATION_SECRET: secret(),
  RUNTIME_SERVICE_PORT: new URL(runtimeOrigin).port,
}
const temp = mkdtempSync(join(tmpdir(), "cowards-workshop-"))
const children = new Set<ChildProcess>()
let stopping = false
let stop: (reason?: Error) => void
const done = new Promise<void>((resolve, reject) => {
  stop = (error) => {
    stopping = true
    if (error) reject(error)
    else resolve()
  }
})
function start(
  command: string,
  args: string[],
  cwd = ".",
  childEnv: Record<string, string | undefined> = env,
  oneShot = false,
) {
  const child = spawn(command, args, {
    cwd,
    env: childEnv,
    stdio: "inherit",
    detached: true,
  })
  children.add(child)
  child.on("error", stop)
  child.on("exit", (code) => {
    children.delete(child)
    if (!stopping)
      stop(
        oneShot && code === 0
          ? undefined
          : new Error(`${command} stopped (exit ${code})`),
      )
  })
}

async function ready(origin: string) {
  for (let i = 0; i < 120 && !stopping; i++) {
    const result = await globalThis
      .fetch(origin + "/health", {
        redirect: "error",
        signal: AbortSignal.timeout(1000),
      })
      .catch(() => null)
    if (result?.ok) return
    await sleep(500)
  }
  if (!stopping) throw new Error("Service failed to start on " + origin)
}

async function run() {
  try {
    execFileSync("docker", ["image", "inspect", "node:24-alpine"], {
      stdio: "ignore",
    })
  } catch {
    execFileSync("docker", ["pull", "node:24-alpine"], { stdio: "inherit" })
  }
  const binary = join(temp, "workshop-go")
  execFileSync("go", ["build", "-tags", "localworkshop", "-o", binary, "."], {
    cwd: "apps/go-backend",
    stdio: "inherit",
  })
  await setupWorkshopDatabase(env.DATABASE_URL)
  if (stopping) return
  const {
    DATABASE_URL: _db,
    COWARDS_GO_BACKEND_INTERNAL_TOKEN: _token,
    ...runtimeEnv
  } = env
  start(
    process.execPath,
    ["--import", "tsx", "apps/runtime-service/src/local.ts"],
    ".",
    runtimeEnv,
  )
  await ready(runtimeOrigin)
  if (stopping) return
  start(binary, [], "apps/go-backend")
  await ready(goOrigin)
  if (stopping) return
  const args = process.argv.includes("--skip-redis") ? ["--skip-redis"] : []
  const status = await runPreflight(["--skip-web", ...args], {
    environment: env,
  })
  if (status) throw new Error("Local preflight failed")
  if (stopping) return
  if (testing) {
    start(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "--project=desktop",
        "--workers=1",
        "workshop-to-replay.spec.ts",
      ],
      ".",
      {
        ...env,
        PLAYWRIGHT_TEST: "1",
        RUN_SERVICE_E2E: "1",
        PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3187",
      },
      true,
    )
  } else {
    console.log("Local practice · http://127.0.0.1:3000/workshop")
    start("pnpm", [
      "--filter",
      "@cowards/web",
      "exec",
      "next",
      "dev",
      "--hostname",
      "127.0.0.1",
    ])
  }
}
process.on("SIGINT", () => stop())
process.on("SIGTERM", () => stop())
try {
  await Promise.race([run().then(() => done), done])
} finally {
  stopping = true
  for (const child of children)
    if (child.pid) {
      try {
        process.kill(-child.pid, "SIGTERM")
      } catch {
        /* already closed */
      }
    }
  rmSync(temp, { recursive: true, force: true })
}
