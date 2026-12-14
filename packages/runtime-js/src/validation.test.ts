import { describe, expect, it } from "vitest"
import {
  defaultRuntimeMetadata,
  STRATEGY_SOURCE_BYTES,
  type RuntimeViolationType,
} from "@cowards/spec"
import { describeRuntimeViolationForUser } from "./guards.js"
import { validateStrategySource } from "./validation.js"

const validSource = `
export default {
  selectActivations() {
    return { activationOrders: [], strategyMemory: {} }
  },
  soldierBrain() {
    return { action: { type: "TURN_TO_STONE" }, soldierMemory: {} }
  },
}
`

const forbiddenClockSampleSource = `
export default {
  selectActivations(input) {
    Date.now()
    return {
      activationOrders: input.mySoldiers.slice(0, input.activationCount).map((soldier) => ({ soldierId: soldier.id })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    return {
      action: { type: "TURN_TO_STONE" },
      soldierMemory: input.soldierMemory
    }
  }
}
`

const invalidOutputSampleSource = `
export default {
  selectActivations() {
    return { activationOrders: "everyone", strategyMemory: {} }
  },
  soldierBrain() {
    return { action: { type: "DANCE" }, soldierMemory: {} }
  }
}
`

const thrownExceptionSampleSource = `
export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers.slice(0, input.activationCount).map((soldier) => ({ soldierId: soldier.id })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain() {
    throw new Error("Intentional sample failure")
  }
}
`

const runtimeTimeoutSampleSource = `
export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers.slice(0, input.activationCount).map((soldier) => ({ soldierId: soldier.id })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain() {
    while (true) {}
  }
}
`

const doNothingSampleSource = `
export default {
  selectActivations(input) {
    return {
      activationOrders: [],
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    return {
      action: { type: "TURN_TO_STONE" },
      soldierMemory: input.soldierMemory
    }
  }
}
`

const expectCode = (source: string, code: string) => {
  const report = validateStrategySource(source)

  expect(report.valid).toBe(false)
  expect(report.errors.map((error) => error.code)).toContain(code)
}

const expectIssueGuidance = (source: string, code: string) => {
  const report = validateStrategySource(source)
  const issue = report.errors.find((error) => error.code === code)

  expect(issue).toBeDefined()
  expect(issue?.constraint).toEqual(expect.any(String))
  expect(issue?.constraint).not.toHaveLength(0)
  expect(issue?.remediation).toEqual(expect.any(String))
  expect(issue?.remediation).not.toHaveLength(0)

  return issue
}

describe("validateStrategySource", () => {
  it.each([
    ["eval(", validSource.replace("return", "eval('1'); return")],
    [
      "Function(",
      validSource.replace("return", "Function('return 1')(); return"),
    ],
    [
      "new Function",
      validSource.replace("return", "new Function('return 1')(); return"),
    ],
    [
      "constructor recovery",
      validSource.replace(
        "return",
        "(() => {}).constructor('return process')(); return",
      ),
    ],
    ["process", validSource.replace("return", "process; return")],
    ["process.env", validSource.replace("return", "process.env; return")],
    ["require(", validSource.replace("return", `require("fs"); return`)],
    ["node:fs", validSource.replace("return", `"node:fs"; return`)],
    ["fs/promises", validSource.replace("return", `"fs/promises"; return`)],
    ["node:http", validSource.replace("return", `"node:http"; return`)],
    ["node:https", validSource.replace("return", `"node:https"; return`)],
    ["fetch(", validSource.replace("return", "fetch('/x'); return")],
    ["Date.now", validSource.replace("return", "Date.now(); return")],
    ["new Date", validSource.replace("return", "new Date(); return")],
    ["Math.random", validSource.replace("return", "Math.random(); return")],
    ["Worker(", validSource.replace("return", "Worker('x'); return")],
    [
      "worker_threads",
      validSource.replace("return", `"worker_threads"; return`),
    ],
    ["child_process", validSource.replace("return", `"child_process"; return`)],
    ["WebAssembly", validSource.replace("return", "WebAssembly; return")],
    ["npm install", validSource.replace("return", `"npm install x"; return`)],
    ["pnpm add", validSource.replace("return", `"pnpm add x"; return`)],
    ["yarn add", validSource.replace("return", `"yarn add x"; return`)],
  ])("rejects forbidden category: %s", (_label, source) => {
    expectCode(source, "FORBIDDEN_PATTERN")
  })

  it("uses IMPORT_NOT_ALLOWED for import expressions", () => {
    expectCode(
      `import { x } from "module"\n${validSource}`,
      "IMPORT_NOT_ALLOWED",
    )
    expectCode(
      validSource.replace("return", `import("x"); return`),
      "IMPORT_NOT_ALLOWED",
    )
  })

  it("rejects source size overflow", () => {
    const source = `export default { selectActivations() {}, soldierBrain() {} }\n${"x".repeat(
      STRATEGY_SOURCE_BYTES,
    )}`

    expectCode(source, "SOURCE_TOO_LARGE")
  })

  it("rejects missing default export and method names", () => {
    expectCode("const strategy = {}", "MISSING_DEFAULT_EXPORT")
    expectCode(
      "export default { soldierBrain() {} }",
      "MISSING_SELECT_ACTIVATIONS",
    )
    expectCode(
      "export default { selectActivations() {} }",
      "MISSING_SOLDIER_BRAIN",
    )
  })

  it("explains the missing default export Strategy API constraint", () => {
    const issue = expectIssueGuidance(
      "const strategy = {}",
      "MISSING_DEFAULT_EXPORT",
    )

    expect(issue?.constraint).toContain("export default")
    expect(issue?.remediation).toContain("Add export default")
    expect(issue?.remediation).toContain("Strategy")
  })

  it("explains missing selectActivations and soldierBrain methods", () => {
    const missingSelectActivations = expectIssueGuidance(
      "export default { soldierBrain() {} }",
      "MISSING_SELECT_ACTIVATIONS",
    )
    const missingSoldierBrain = expectIssueGuidance(
      "export default { selectActivations() {} }",
      "MISSING_SOLDIER_BRAIN",
    )

    expect(missingSelectActivations?.constraint).toContain(
      "selectActivations(input)",
    )
    expect(missingSelectActivations?.remediation).toContain(
      "Implement selectActivations",
    )
    expect(missingSoldierBrain?.constraint).toContain("soldierBrain(input)")
    expect(missingSoldierBrain?.remediation).toContain("Implement soldierBrain")
  })

  it("rejects async strategy methods with ASYNC_METHOD_NOT_ALLOWED", () => {
    expectCode(
      validSource.replace("selectActivations()", "async selectActivations()"),
      "ASYNC_METHOD_NOT_ALLOWED",
    )
    expectCode(
      validSource.replace("soldierBrain()", "soldierBrain: async function()"),
      "ASYNC_METHOD_NOT_ALLOWED",
    )
  })

  it("rejects syntactically invalid source with TRANSPILE_FAILED", () => {
    const source = "export default { selectActivations() {},\n soldierBrain() {"
    expectCode(source, "TRANSPILE_FAILED")
    expect(validateStrategySource(source).errors).toContainEqual(
      expect.objectContaining({
        code: "TRANSPILE_FAILED",
        line: 2,
        column: 18,
      }),
    )
  })

  it("adds guidance for source size, import, async, transpile, and compatibility failures", () => {
    const oversizedSource = `export default { selectActivations() {}, soldierBrain() {} }\n${"x".repeat(
      STRATEGY_SOURCE_BYTES,
    )}`

    expectIssueGuidance(oversizedSource, "SOURCE_TOO_LARGE")
    expectIssueGuidance(
      `import { x } from "module"\n${validSource}`,
      "IMPORT_NOT_ALLOWED",
    )
    expectIssueGuidance(
      validSource.replace("selectActivations()", "async selectActivations()"),
      "ASYNC_METHOD_NOT_ALLOWED",
    )
    expectIssueGuidance(
      "export default { selectActivations() {}, soldierBrain() {",
      "TRANSPILE_FAILED",
    )

    const incompatible = validateStrategySource(validSource, {
      engineVersion: "engine-v0",
    })
    const issue = incompatible.errors.find(
      (error) => error.code === "ENGINE_INCOMPATIBLE",
    )

    expect(incompatible.valid).toBe(false)
    expect(issue?.constraint).toContain("compatibility")
    expect(issue?.remediation).toContain("fresh Strategy Revision")
  })

  it("keeps supported provider runtime metadata counted without default JS validation errors", () => {
    const pythonRuntime = {
      ...defaultRuntimeMetadata(),
      language: { id: "python" as const, version: "3.9" },
      adapter: {
        id: "runtime-python-subprocess-experimental" as const,
        version: "0.1.0-experimental",
      },
    }
    const report = validateStrategySource(validSource, {
      runtime: pythonRuntime,
    })

    expect(report.valid).toBe(true)
    expect(report.warnings.map((warning) => warning.code)).not.toContain(
      "NON_COUNTED_RUNTIME",
    )
  })

  it("reports unsupported package metadata as a validation error", () => {
    const report = validateStrategySource(validSource, {
      runtime: {
        ...defaultRuntimeMetadata(),
        package: {
          mode: "declared",
          entrypoint: "default",
          manifestHash: "manifest-hash",
        },
      },
    })

    expect(report.valid).toBe(false)
    expect(report.errors.map((error) => error.code)).toContain(
      "UNSUPPORTED_PACKAGE_METADATA",
    )
  })

  it("accepts a valid minimal strategy", () => {
    const report = validateStrategySource(validSource)

    expect(report.valid).toBe(true)
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    expect(report.sourceHash).toMatch(/^[a-f0-9]{64}$/)
    expect(report.sourceBytes).toBe(
      new TextEncoder().encode(validSource).length,
    )
  })

  it("covers Workshop failure-mode sample validation boundaries", () => {
    const forbiddenClockReport = validateStrategySource(
      forbiddenClockSampleSource,
    )
    const invalidOutputReport = validateStrategySource(
      invalidOutputSampleSource,
    )
    const thrownExceptionReport = validateStrategySource(
      thrownExceptionSampleSource,
    )
    const runtimeTimeoutReport = validateStrategySource(
      runtimeTimeoutSampleSource,
    )
    const doNothingReport = validateStrategySource(doNothingSampleSource)

    expect(forbiddenClockReport.valid).toBe(false)
    expect(forbiddenClockReport.errors.map((error) => error.code)).toContain(
      "FORBIDDEN_PATTERN",
    )
    expect(invalidOutputReport.valid).toBe(true)
    expect(thrownExceptionReport.valid).toBe(true)
    expect(runtimeTimeoutReport.valid).toBe(true)
    expect(doNothingReport.valid).toBe(true)
  })
})

describe("describeRuntimeViolationForUser", () => {
  it("maps TIMEOUT to bounded synchronous execution guidance", () => {
    const guidance = describeRuntimeViolationForUser({
      type: "TIMEOUT",
      message: "raw timeout detail",
    })

    expect(guidance.label).toContain("timed out")
    expect(guidance.constraint).toContain("bounded synchronous")
    expect(guidance.remediation).toContain("Simplify")
  })

  it("maps INVALID_OUTPUT to schema-valid Strategy API return values", () => {
    const guidance = describeRuntimeViolationForUser({
      type: "INVALID_OUTPUT",
      message: "raw invalid output detail",
    })

    expect(guidance.constraint).toContain("schema-valid")
    expect(guidance.constraint).toContain("selectActivations")
    expect(guidance.constraint).toContain("soldierBrain")
    expect(guidance.remediation).toContain("Action")
  })

  it.each([
    "THROWN_EXCEPTION",
    "FORBIDDEN_CAPABILITY",
    "OVERSIZED_OUTPUT",
  ] as const)("maps %s without exposing raw runtime details", (type) => {
    const guidance = describeRuntimeViolationForUser({
      type,
      message:
        "raw stack with secret Strategy source, StrategyMemory, SoldierMemory, and objective payload",
    })

    expect(guidance.label).not.toContain("raw stack")
    expect(guidance.constraint).not.toContain("StrategyMemory")
    expect(guidance.remediation).not.toContain("objective payload")
    expect(guidance.label).not.toContain("secret")
    expect(guidance.constraint).toEqual(expect.any(String))
    expect(guidance.remediation).toEqual(expect.any(String))
  })

  it("covers every runtime violation type with concise guidance", () => {
    const types: RuntimeViolationType[] = [
      "INVALID_OUTPUT",
      "TIMEOUT",
      "THROWN_EXCEPTION",
      "FORBIDDEN_CAPABILITY",
      "OVERSIZED_OUTPUT",
    ]

    for (const type of types) {
      const guidance = describeRuntimeViolationForUser({
        type,
        message: `private raw ${type}`,
      })

      expect(guidance.label.length).toBeGreaterThan(0)
      expect(guidance.constraint.length).toBeGreaterThan(0)
      expect(guidance.remediation.length).toBeGreaterThan(0)
      expect(guidance.label.length).toBeLessThanOrEqual(80)
      expect(guidance.constraint).not.toContain(`private raw ${type}`)
      expect(guidance.remediation).not.toContain(`private raw ${type}`)
    }
  })
})
