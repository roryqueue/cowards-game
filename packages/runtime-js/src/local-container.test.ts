import { afterEach, expect, it, vi } from "vitest"
import {
  openPracticeContainer,
  practiceGuestLabels,
} from "./local-container.js"

const { postMessage, remove } = vi.hoisted(() => ({
  postMessage: vi.fn(),
  remove: vi.fn(),
}))
vi.mock("node:child_process", () => ({ spawnSync: remove }))
vi.mock("node:worker_threads", () => ({
  Worker: class {
    on() {}
    postMessage = postMessage
  },
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

it("reports a startup timeout even when forced removal also fails", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  const wait = vi.spyOn(Atomics, "wait").mockReturnValue("timed-out")
  remove.mockReturnValue({ status: 1, error: new Error("private detail") })
  expect(() => openPracticeContainer()).toThrow("Practice cleanup failed")
  expect(wait).toHaveBeenCalledWith(expect.any(Int32Array), 0, 0, 15_000)
  expect(postMessage).toHaveBeenCalledWith(null)
  expect(log.mock.calls).toEqual([
    ["practice-container startup_timeout"],
    ["practice-container cleanup_failed"],
  ])
})

it("distinguishes a closed transport and cleans up without retrying", () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(Atomics, "wait").mockReturnValue("not-equal")
  remove.mockReturnValue({ status: 0 })
  expect(() => openPracticeContainer()).toThrow(
    "Practice transport unavailable",
  )
  expect(remove).toHaveBeenCalledTimes(1)
  expect(postMessage).toHaveBeenCalledWith(null)
  expect(log.mock.calls).toEqual([["practice-container startup_failed"]])
})

it("scopes frozen guests by Match hash and keeps private practice labels separate", () => {
  vi.stubEnv("CG_AUTHOR_SESSION", undefined)
  vi.stubEnv("CG_AUTHOR_JOB", undefined)
  vi.stubEnv("CG_MATCH_KEY", undefined)
  expect(practiceGuestLabels()).toEqual([])
  vi.stubEnv("CG_MATCH_KEY", "private-input")
  expect(() => practiceGuestLabels()).toThrow("Invalid Match label")
  vi.stubEnv("CG_MATCH_KEY", "a".repeat(64))
  expect(practiceGuestLabels()).toEqual([
    "--label",
    "cg.match=" + "a".repeat(64),
  ])
  vi.stubEnv("CG_AUTHOR_SESSION", "b".repeat(36))
  expect(() => practiceGuestLabels()).toThrow("Invalid practice supervision")
  vi.stubEnv("CG_AUTHOR_JOB", "c".repeat(36))
  expect(practiceGuestLabels()).toEqual([
    "--label",
    "cg.author=" + "b".repeat(36),
    "--label",
    "cg.job=" + "c".repeat(36),
  ])
})
