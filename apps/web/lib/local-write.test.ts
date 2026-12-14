import { afterEach, describe, expect, it, vi } from "vitest"
import { readWriteBody, WriteBudget } from "./local-write.js"

describe("local Workshop write limits", () => {
  afterEach(() => vi.unstubAllEnvs())
  it("shares compiler quota across writes, isolates owners and expires the window", () => {
    const budget = new WriteBudget()
    for (let i = 0; i < 15; i++)
      expect(budget.admit("compiler", "one", 100)).toBe(true)
    expect(budget.admit("compiler", "one", 110)).toBe(false)
    expect(budget.admit("compiler", "two", 110)).toBe(true)
    expect(budget.admit("match", "one", 110)).toBe(true)
    expect(budget.admit("compiler", "one", 60100)).toBe(true)
  })
  it("bounds aggregate demand across accounts and registration attempts", () => {
    const budget = new WriteBudget()
    for (let i = 0; i < 60; i++)
      expect(budget.admit("match", "user" + i, 0)).toBe(true)
    expect(budget.admit("match", "another", 1)).toBe(false)
    for (let i = 0; i < 30; i++)
      expect(budget.admit("account", "", 0)).toBe(true)
    expect(budget.admit("account", "", 1)).toBe(false)
  })
  it("counts actual UTF-8 bytes without relying on Content-Length", async () => {
    vi.stubEnv("COWARDS_LOCAL_WORKSHOP", "1")
    const read = (body: string, length?: string) =>
      readWriteBody(
        new Request("http://127.0.0.1/", {
          method: "POST",
          body,
          headers: length ? { "content-length": length } : {},
        }),
        "room",
        "a",
      )
    expect(await read('{"capacity":3}')).toEqual({ capacity: 3 })
    expect(await read("{}", "4097")).toMatchObject({ status: 413 })
    expect(
      await read(JSON.stringify({ name: "é".repeat(2048) })),
    ).toMatchObject({ status: 413 })
    expect(await read("[]")).toMatchObject({ status: 400 })
    expect(await read("bad")).toMatchObject({ status: 400 })
  })
})
