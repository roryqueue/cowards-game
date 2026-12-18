import console from "node:console"
// Disposable integration check. No model transport, network request or service.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { execFileSync } from "node:child_process"
import { setTimeout as wait } from "node:timers/promises"
import { imageId, Workspace } from "./workspace.mjs"

const image = await imageId()
const a = new Workspace(randomUUID(), image)
const b = new Workspace(randomUUID(), image)
const shell = (w, script) => w.exec(["sh", "-c", script])
const gone = (w) =>
  assert.equal(
    execFileSync(
      "docker",
      ["ps", "-aq", "--filter", "label=cg.author=" + w.session],
      { encoding: "utf8" },
    ),
    "",
  )
let saved
try {
  await Promise.all([a.ready({ "a.txt": "A" }), b.ready({ "b.txt": "B" })])
  for (const w of [a, b]) {
    const [inspect] = JSON.parse(execFileSync("docker", ["inspect", w.name]))
    const h = inspect.HostConfig
    assert.equal(h.NetworkMode, "none")
    assert(h.ReadonlyRootfs)
    assert.equal(h.NanoCpus, 1e9)
    assert.equal(h.Memory, 768 * 1024 * 1024)
    assert.equal(h.MemorySwap, h.Memory)
    assert.equal(h.PidsLimit, 64)
    assert.equal(h.Binds?.length ?? 0, 0)
    assert.equal(inspect.Config.User, "65534:65534")
    assert.match(h.Tmpfs["/work"], /size=128m/)
    assert(!inspect.Config.Env.some((x) => /API_KEY|TOKEN|SECRET/.test(x)))
  }
  const deadline = Date.now() + 4500
  a.arm(deadline)
  b.arm(deadline + 15000)
  const [first, second] = await Promise.all([
    shell(
      a,
      `set -e
test ! -e b.txt
test ! -e /var/run/docker.sock
test ! -e /game/plan.json
ln -s /etc/passwd link
mkfifo pipe
sleep 100 </dev/null >/dev/null 2>&1 &
echo $! > pid
cat a.txt`,
    ),
    shell(b, `test ! -e a.txt && test ! -e /work/pid && cat b.txt`),
  ])
  assert.equal(first.stdout, "A")
  assert.equal(second.stdout, "B")
  saved = await a.snapshot()
  assert.deepEqual(Object.keys(saved), ["a.txt", "pid"])
  assert.equal((await shell(a, "kill -0 $(cat pid)")).code, 0)
  const inFlight = shell(a, "sleep 100")
  const rejected = assert.rejects(inFlight)
  const compiler = a
    .job({ kind: "compile", source: "invalid source" })
    .catch(() => null)
  await wait(Math.max(0, deadline - Date.now() + 200))
  assert(a.signal.aborted)
  await Promise.all([rejected, compiler, a.stop()])
  gone(a)
  assert.equal((await shell(b, "cat b.txt")).stdout, "B")
} finally {
  await Promise.all([a.stop(), b.stop()])
}
gone(b)
const restored = new Workspace(randomUUID(), image)
try {
  await restored.ready(saved)
  restored.arm(Date.now() + 15000)
  assert.deepEqual(await restored.snapshot(), saved)
  assert.equal(
    (await shell(restored, "test ! -e /proc/$(cat pid)/comm")).code,
    0,
  )
} finally {
  await restored.stop()
}
gone(restored)
console.log(
  "Resource limits, file isolation, interrupted command, expiry, child cleanup and restore passed.",
)
