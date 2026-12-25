import assert from "node:assert/strict"
import { Buffer } from "node:buffer"
import { spawn, execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { once } from "node:events"
import { readFileSync } from "node:fs"
import process from "node:process"
import { Readable } from "node:stream"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import {
  compilerBytes,
  matchBytes,
  readJob,
  source,
  sources,
} from "../../apps/runtime-service/practice/job-input.mjs"
import { hash } from "./format.mjs"

const encode = (object) => Buffer.from(JSON.stringify(object))
const control = readFileSync("scripts/league/example.txt", "utf8") + "\n// 🐈"
const program = (size) =>
  control + "x".repeat(size - Buffer.byteLength(control))
const compile = (source) => ({ sourceFormat: "typescript", source })
function frame(length, size) {
  const extra = length - encode(compile(program(size))).length
  const data = encode(compile(program(size - extra) + "\\".repeat(extra)))
  assert.equal(data.length, length)
  return data
}
test("source and encoded envelope limits are independent", async () => {
  for (const size of [65535, 65536, 65537]) {
    const text = program(size)
    assert.equal(source(text), size <= 65536)
    assert.equal(sources({ bottom: program(65536), top: text }), size <= 65536)
  }
  for (const value of ["", null, [], "\ud800", "🐈".repeat(16385)])
    assert(!source(value))
  for (const limit of [compilerBytes, matchBytes]) {
    const pair = { bottom: "\u0000".repeat(65536), top: "🐈".repeat(16384) }
    const object = limit === matchBytes ? pair : { source: pair.bottom }
    const bytes = encode(object)
    const check = limit === matchBytes ? sources : (job) => source(job.source)
    const exact = Buffer.concat([bytes, Buffer.alloc(limit - bytes.length, 32)])
    assert.deepEqual(
      await readJob(Readable.from([exact]), limit, check),
      object,
    )
    await assert.rejects(
      readJob(Readable.from([exact, Buffer.of(32)]), limit, check),
      /Invalid job input/,
    )
  }
})
test("truncated, malformed, invalid UTF-8, second job and stream errors never echo source", async () => {
  const canary = encode(compile("PRIVATE"))
  for (const bytes of [
    canary.subarray(0, -1),
    Buffer.from("PRIVATE"),
    Buffer.concat([canary, canary]),
    Buffer.from([34, 255, 34]),
  ]) {
    await assert.rejects(
      readJob(Readable.from([bytes]), compilerBytes, () => true),
      { message: "Invalid job input" },
    )
  }
  async function* broken() {
    yield canary
    throw Error("PRIVATE")
  }
  await assert.rejects(
    readJob(broken(), compilerBytes, () => true),
    { message: "Invalid job input" },
  )
})

// Exercise the actual entry points, including a pause mid-codepoint and
// another just before EOF. A parent deadline also covers a writer that stalls.
async function pipe(command, args, data, { stall = false, pause = 50 } = {}) {
  const child = spawn(command, args, {
    timeout: stall ? 2000 : 60000,
    killSignal: "SIGKILL",
  })
  const closed = once(child, "close")
  let out = "",
    err = ""
  child.stdout.setEncoding("utf8").on("data", (chunk) => (out += chunk))
  child.stderr.setEncoding("utf8").on("data", (chunk) => (err += chunk))
  child.stdin.on("error", () => {})
  const split = Math.max(1, data.indexOf("🐈") + 1)
  child.stdin.write(data.subarray(0, split))
  if (!stall) {
    await delay(pause)
    child.stdin.write(data.subarray(split, -1))
    await delay(20)
    child.stdin.end(data.subarray(-1))
  }
  const [code, signal] = await closed
  assert.doesNotMatch(err, /EAGAIN|PRIVATE/)
  assert.equal(signal, stall ? "SIGKILL" : null)
  return { code, out, err }
}
const node = (file, data, options) =>
  pipe(
    process.execPath,
    ["--import", "tsx", "scripts/championship/" + file + ".mjs"],
    data,
    options,
  )
test("both worker processes reject incomplete jobs and can be cancelled without EOF", async () => {
  const large = await node(
    "authors/worker",
    encode({ kind: "compile", source: program(65537) }),
  )
  assert.notEqual(large.code, 0)
  assert.match(large.err, /Invalid job input/)
  for (const file of ["authors/worker", "job"]) {
    const data = Buffer.from('{"source":"PRIVATE')
    const bad = await node(file, data)
    assert.notEqual(bad.code, 0)
    assert.match(bad.err, /Invalid job input/)
    assert.equal((await node(file, data, { stall: true })).out, "")
  }
})
test("three simultaneous runtime readers retain both source hashes across delayed writes", async () => {
  const script = `
    import {job} from "./scripts/championship/job.mjs"
    import {createHash} from "node:crypto"
    console.log(JSON.stringify(Object.values(job.sources).map(s=>createHash("sha256").update(s).digest("hex"))))
  `
  await Promise.all(
    [84848, 0, 0].map(async (target, i) => {
      const job = {
        requestId: "a".repeat(64),
        match: {
          matchId: "m",
          seed: "s",
          bottomPlayerId: "a",
          topPlayerId: "b",
          bottomStrategyRevisionId: "ra",
          topStrategyRevisionId: "rb",
          arenaVariant: { id: "fixture" },
        },
        sources: { bottom: program(65536), top: "" },
      }
      job.sources.top = target
        ? program(
            target -
              encode(job).length -
              (encode(control).length - 2 - Buffer.byteLength(control)),
          )
        : i === 1
          ? program(65535)
          : "\\".repeat(65536)
      const bytes = encode(job)
      if (target) assert.equal(bytes.length, target)
      const result = await pipe(
        process.execPath,
        ["--import", "tsx", "--input-type=module", "-e", script],
        bytes,
        { pause: 750 },
      )
      assert.equal(result.code, 0)
      assert.deepEqual(
        JSON.parse(result.out),
        Object.values(job.sources).map(hash),
      )
    }),
  )
})

const integration = process.env.CG_TEST_JOB_INPUT === "1"
test(
  "isolated bundled compiler checks hashes at pipe boundaries and rejects invalid input",
  { skip: !integration },
  async (t) => {
    const image = process.env.COWARDS_PRACTICE_COMPILER_ID
    assert.match(image, /^sha256:[a-f0-9]{64}$/)
    const docker = (...args) =>
      execFileSync("docker", args, { encoding: "utf8", timeout: 15000 }).trim()
    assert.notEqual(
      image,
      docker(
        "image",
        "inspect",
        "--format={{.Id}}",
        "cowards-practice-compiler:v4.0.0",
      ),
    )
    const cases = [
      ...[65535, 65536, 65537].map((n) => frame(n, 65000)),
      frame(65815, 64893),
      frame(84848, 65536),
      ...[65535, 65536, 65537].map((n) => encode(compile(program(n)))),
      encode(compile("PRIVATE")).subarray(0, -1),
      Buffer.alloc(compilerBytes + 1, 32),
      encode(compile("PRIVATE stall")),
    ]
    for (const [i, data] of cases.entries()) {
      const name = "cg-input-" + randomUUID()
      try {
        const { code, out, err } = await pipe(
          "docker",
          [
            "run",
            "--pull=never",
            "-i",
            "--name",
            name,
            "--platform=linux/amd64",
            "--user=65534:65534",
            "--network=none",
            "--read-only",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--memory=768m",
            "--memory-swap=768m",
            "--pids-limit=64",
            "--cpus=1",
            "--tmpfs=/tmp:rw,noexec,nosuid,nodev,size=192m",
            image,
          ],
          data,
          { pause: 1500, stall: i === 10 },
        )
        assert.equal(
          docker("inspect", "--format={{.Config.Image}}", name),
          image,
        )
        if (i === 10) {
          assert.equal(code, null)
          assert.equal(out, "")
        } else if (i >= 7) {
          assert.notEqual(code, 0)
          assert.match(err, /Invalid job input/)
          assert.equal(out, "")
        } else {
          assert.equal(code, 0)
          const expected = JSON.parse(data).source
          const result = JSON.parse(out)
          assert.equal(result.ok, true)
          assert.equal(result.sourceHash, hash(expected))
          assert.equal(result.sourceBytes, Buffer.byteLength(expected))
        }
        t.diagnostic(
          "bytes=" + data.length + " exit=" + code + " image=" + image,
        )
      } finally {
        docker("rm", "-f", name)
      }
    }
  },
)
test(
  "four simultaneous author workers validate legal programs through the compiler and opening guests",
  { skip: !integration },
  async () => {
    await Promise.all(
      [65535, 65536, 65536, 65535].map(async (size, i) => {
        const text =
          i === 2 ? JSON.parse(frame(84848, size)).source : program(size)
        const { code, out } = await node(
          "authors/worker",
          encode({ kind: "compile", source: text }),
          { pause: 2000 },
        )
        assert.equal(code, 0)
        assert.equal(out, "true")
      }),
    )
  },
)
