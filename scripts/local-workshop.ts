// Start a private practice stack, or run the browser suite against that same stack.
import { execFileSync, spawn, type ChildProcess } from "node:child_process"
import { randomBytes } from "node:crypto"
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { createDatabasePool } from "@cowards/persistence/db"
import { checkWorkshopDatabase } from "@cowards/persistence/local-workshop"
import { workshopConnection } from "./workshop-credentials.js"
import { setupWorkshopDatabase } from "./local-workshop-db.js"
import { runPreflight } from "./preflight.js"

if (process.env.NODE_ENV === "production")
  throw new Error("Local practice only")
const testing = process.argv.includes("--test")
const serve = process.argv.includes("--serve")
if (serve && process.env.COWARDS_REQUIRE_ACCOUNT !== "1")
  throw new Error("The compiled friends server requires accounts.")
const league = process.argv.includes("--league")
if (
  league &&
  (testing ||
    !serve ||
    process.env.DATABASE_URL ||
    process.env.COMPOSE_PROJECT_NAME !== "cowards-model-league")
)
  throw new Error("Use pnpm league:serve for the separate local league.")
const playtest = process.argv.includes("--playtest")
if (playtest && (!testing || !serve || !process.env.DATABASE_URL))
  throw new Error("Use pnpm playtest with the temporary database.")
const benchmark = testing && process.argv.includes("--benchmark")
const runtimeOrigin = league
  ? "http://127.0.0.1:3130"
  : testing
    ? "http://127.0.0.1:3108"
    : "http://127.0.0.1:3107"
const goOrigin = league
  ? "http://127.0.0.1:8130"
  : testing
    ? "http://127.0.0.1:8088"
    : "http://127.0.0.1:8087"
const composeDatabase = process.env.DATABASE_URL ?? workshopConnection().href
const database = checkWorkshopDatabase(composeDatabase)
if (testing) database.pathname = "/cowards_workshop_test"
const secret = () => randomBytes(32).toString("hex")
const env = {
  ...process.env,
  ...(benchmark
    ? { COWARDS_LOCAL_TIMING: "1", COWARDS_LOCAL_BENCHMARK: "1" }
    : {}),
  DATABASE_URL: database.href,
  COWARDS_GO_BACKEND_DATA_MODE: "local-workshop",
  COWARDS_GO_BACKEND_ADDR: new URL(goOrigin).host,
  COWARDS_GO_BACKEND_URL: goOrigin,
  COWARDS_GO_ORCHESTRATION: "1",
  COWARDS_GO_AUTH_SESSION: "1",
  COWARDS_GO_ACCOUNT_REVISIONS: "1",
  COWARDS_GO_BACKEND_INTERNAL_TOKEN: secret(),
  COWARDS_LOCAL_WORKSHOP: "1",
  COWARDS_RUNTIME_SERVICE_URL: runtimeOrigin,
  COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN: secret(),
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
  const startTime = globalThis.performance.now()
  if (testing && !process.env.DATABASE_URL) {
    // Service tests submit real revisions and queue work. Keep them separate
    // from the operator's Workshop even when both stacks run concurrently.
    const admin = createDatabasePool({ connectionString: composeDatabase })
    try {
      const exists = await admin.query(
        "select 1 from pg_database where datname='cowards_workshop_test'",
      )
      if (!exists.rowCount)
        await admin.query("create database cowards_workshop_test")
    } finally {
      await admin.end()
    }
  }
  // A parallel playtest uses the already installed images without rebuilding
  // tags used by a running friends server.
  if (playtest || league) {
    execFileSync(
      "docker",
      [
        "image",
        "inspect",
        "cowards-practice-compiler:v1.39.2",
        "cowards-practice-runtime:v1.39.2",
      ],
      { stdio: "ignore" },
    )
  } else
    execFileSync("bash", ["scripts/build-practice-images.sh"], {
      stdio: "inherit",
    })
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
  if (benchmark)
    console.log(
      "practice-ms startup",
      Math.round(globalThis.performance.now() - startTime),
    )
  if (serve) {
    // Keep a running friends server's compiled assets intact.
    let webDir = "apps/web"
    if (league || playtest) {
      mkdirSync(".strategy-lab", { recursive: true })
      webDir = mkdtempSync(
        playtest ? ".strategy-lab/playtest-web-" : ".strategy-lab/league-web-",
      )
      for (const item of [
        "app",
        "lib",
        "package.json",
        "tsconfig.json",
        "next-dynamic.d.ts",
        "next.config.mjs",
        "friends-server.mjs",
      ])
        cpSync(join("apps/web", item), join(webDir, item), { recursive: true })
      symlinkSync(
        resolve("apps/web/node_modules"),
        join(webDir, "node_modules"),
        "dir",
      )
      process.on("exit", () => rmSync(webDir, { recursive: true, force: true }))
    }
    const webEnv = {
      ...env,
      NODE_ENV: "production",
      COWARDS_LOCAL_SERVE: "1",
      NEXT_TELEMETRY_DISABLED: "1",
    }
    execFileSync(
      "pnpm",
      [
        "exec",
        "tsc",
        "-b",
        "packages/spec",
        "packages/runtime-js",
        "packages/persistence",
        "packages/service",
      ],
      { stdio: "inherit" },
    )
    execFileSync("pnpm", ["--dir", webDir, "exec", "next", "build"], {
      env: webEnv,
      stdio: "inherit",
    })
    if (stopping) return
    start(
      process.execPath,
      [
        "--import",
        "tsx",
        "friends-server.mjs",
        league ? "3230" : testing ? "3187" : "3000",
      ],
      webDir,
      webEnv,
    )
    if (!testing || playtest) return
    await ready("http://127.0.0.1:3187")
  }
  if (testing) {
    start(
      "pnpm",
      [
        "exec",
        "playwright",
        "test",
        "--project=desktop",
        "--workers=1",
        ...(benchmark
          ? ["local-benchmark.spec.ts"]
          : process.argv.includes("--alpha-only")
            ? ["alpha.spec.ts"]
            : process.argv.includes("--practice-only")
              ? ["workshop-to-replay.spec.ts"]
              : ["alpha.spec.ts", "workshop-to-replay.spec.ts"]),
      ],
      ".",
      {
        ...env,
        ...(serve ? { COWARDS_LOCAL_SERVE: "1" } : {}),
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
