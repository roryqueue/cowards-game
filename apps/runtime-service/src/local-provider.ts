import { Buffer } from "node:buffer"
import { spawnSync } from "node:child_process"
import { createHash, randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import {
  STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17,
  STRATEGY_SOURCE_BYTES,
  isLocalRevision,
  StrategyRevisionSchema,
  StrategyRevisionValidationReportSchema,
  defaultRuntimeMetadata,
  getStrategyLanguageProviderRecord,
  hashStrategyProviderValidationV117,
  type StrategyRevision,
} from "@cowards/spec"
import { practiceGuestLabels } from "@cowards/runtime-js/worker"
import { pythonExperimentalRuntimeMetadata } from "@cowards/runtime-python"
import {
  validateWasmWasiImports,
  wasmWasiRuntimeMetadata,
} from "@cowards/runtime-wasm-wasi"

import { timePractice } from "./local-timing.js"

type Language = "typescript" | "python" | "rust" | "zig"
const digest = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex")

// Reuse only checked content within this service process. This avoids starting a
// new compiler on every position of a series. Never key by a caller's revision ID.
const recent = new Map<string, StrategyRevision>()

function compile(sourceFormat: Language, source: string) {
  if (
    !source ||
    /[\uD800-\uDFFF]/u.test(source) ||
    Buffer.byteLength(source) > STRATEGY_SOURCE_BYTES
  )
    throw new Error("Invalid Strategy source")
  const image = process.env.COWARDS_PRACTICE_COMPILER_ID
  if (image !== undefined && !/^sha256:[a-f0-9]{64}$/.test(image))
    throw new Error("Expected an immutable compiler image ID")
  const name = "cowards-compile-" + randomUUID()
  const result = spawnSync(
    "docker",
    [
      "run",
      ...practiceGuestLabels(),
      "--rm",
      "--pull=never",
      "--platform=linux/amd64",
      "--name",
      name,
      "-i",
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
      image ?? "cowards-practice-compiler:v4.0.0",
    ],
    {
      input: JSON.stringify({ sourceFormat, source }),
      encoding: "utf8",
      env: { PATH: process.env.PATH },
      maxBuffer: 6 * 1024 * 1024,
      timeout: 38_000,
      killSignal: "SIGKILL",
    },
  )
  if (result.error || result.status !== 0) {
    spawnSync("docker", ["rm", "--force", name], {
      timeout: 5000,
      stdio: "ignore",
      env: { PATH: process.env.PATH },
    })
    throw new Error("Practice compiler unavailable")
  }
  return JSON.parse(result.stdout) as Record<string, unknown>
}

const runtimeFor = (language: Language) =>
  language === "typescript"
    ? defaultRuntimeMetadata("typescript")
    : language === "python"
      ? pythonExperimentalRuntimeMetadata()
      : wasmWasiRuntimeMetadata(language)

// Cheap preflight is independent of Docker availability. Executable bytes
// must also match the isolated compiler before the runner can use them.
export function parsePracticeRevision(raw: unknown, expectedId: string) {
  const revision = StrategyRevisionSchema.parse(raw)
  const language = revision.runtime.language.id
  const artifact =
    revision.metadata.compiledArtifact ?? revision.metadata.sourceArtifact
  if (
    (language !== "typescript" &&
      language !== "python" &&
      language !== "rust" &&
      language !== "zig") ||
    (expectedId.startsWith("strategy-revision:workshop:") &&
      (!isLocalRevision(expectedId) ||
        expectedId.split(":")[2] !== language)) ||
    revision.id !== expectedId ||
    !revision.validation.valid ||
    !artifact?.bytesBase64 ||
    revision.sourceHash !== digest(revision.source) ||
    revision.sourceBytes !== Buffer.byteLength(revision.source) ||
    revision.validation.sourceHash !== revision.sourceHash ||
    revision.validation.sourceBytes !== revision.sourceBytes ||
    !isDeepStrictEqual(revision.runtime, runtimeFor(language))
  )
    throw new Error("Practice revision mismatch")
  const bytes = Buffer.from(artifact.bytesBase64, "base64")
  if (bytes.length !== artifact.bytes || digest(bytes) !== artifact.hash)
    throw new Error("Practice artifact mismatch")
  return revision
}

export function verifyPracticeRevision(submitted: StrategyRevision) {
  const language = submitted.runtime.language.id
  if (
    language !== "typescript" &&
    language !== "python" &&
    language !== "rust" &&
    language !== "zig"
  )
    throw new Error("Unsupported practice language")
  const result = checkPracticeProvider(language, submitted.source)
  if (!result.ok) throw new Error("Practice revision rejected")
  const checked = result.revision
  // Original TypeScript benchmark opponents predate provider proofs.
  if (
    ((language !== "typescript" ||
      submitted.id.startsWith("strategy-revision:workshop:") ||
      submitted.metadata.providerValidation !== undefined) &&
      !isDeepStrictEqual(
        submitted.metadata.providerValidation,
        checked.metadata.providerValidation,
      )) ||
    // Existing immutable revisions still run through the v4 compiler,
    // artifact comparison and engine. Their original identity stays intact.
    (!isDeepStrictEqual(
      submitted.engineCompatibility,
      checked.engineCompatibility,
    ) &&
      !isDeepStrictEqual(submitted.engineCompatibility, {
        spec: "cowards-rules-v1.4",
        engine: "engine-kernel-v1.37-candidate-1",
      })) ||
    !isDeepStrictEqual(
      submitted.metadata.compiledArtifact,
      checked.metadata.compiledArtifact,
    ) ||
    !isDeepStrictEqual(
      submitted.metadata.sourceArtifact,
      checked.metadata.sourceArtifact,
    )
  )
    throw new Error("Practice provider mismatch")
  return { ...checked, id: submitted.id }
}

export function checkPracticeProvider(sourceFormat: Language, source: string) {
  const sourceHash = digest(source)
  const key = sourceFormat + ":" + sourceHash
  const cached = recent.get(key)
  if (cached?.source === source)
    return { ok: true as const, revision: globalThis.structuredClone(cached) }

  const result = timePractice("compile-" + sourceFormat, () =>
    compile(sourceFormat, source),
  )
  const validation = StrategyRevisionValidationReportSchema.parse(
    result.validation,
  )
  if (
    validation.sourceHash !== sourceHash ||
    validation.sourceBytes !== Buffer.byteLength(source)
  )
    throw new Error("Practice validation identity mismatch")
  if (result.ok === false && !validation.valid) {
    if (
      validation.errors.some(
        (e) =>
          e.pattern === "validation-host" ||
          e.message.includes("toolchain unavailable"),
      )
    )
      throw new Error("Practice compiler unavailable")
    return { ok: false as const, validation }
  }
  const revision = StrategyRevisionSchema.parse({
    ...result,
    id: "practice:checked",
    source,
  })
  const expected = runtimeFor(sourceFormat)
  const compiled = sourceFormat === "rust" || sourceFormat === "zig"
  const metadata = revision.metadata
  const artifact = compiled
    ? metadata.compiledArtifact
    : metadata.sourceArtifact
  if (
    result.ok !== true ||
    expected.abiVersion !== "strategy-runtime-abi-v1.19" ||
    !revision.validation.valid ||
    revision.sourceHash !== sourceHash ||
    revision.sourceBytes !== validation.sourceBytes ||
    !isDeepStrictEqual(revision.runtime, expected) ||
    !artifact?.bytesBase64 ||
    artifact.toolchain.language !== sourceFormat ||
    artifact.validationStatus !== "valid" ||
    artifact.abiVersion !== expected.abiVersion
  )
    throw new Error("Practice provider mismatch")
  const bytes = Buffer.from(artifact.bytesBase64, "base64")
  const provider = getStrategyLanguageProviderRecord(sourceFormat)
  if (
    !provider ||
    provider.runtimeAbiVersion !== expected.abiVersion ||
    provider.contractVersion !== STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17 ||
    bytes.byteLength !== artifact.bytes ||
    digest(bytes) !== artifact.hash ||
    (sourceFormat === "python"
      ? !bytes.equals(Buffer.from(source.replace(/\r\n?/g, "\n")))
      : compiled && validateWasmWasiImports(bytes).length > 0)
  )
    throw new Error("Practice artifact mismatch")
  const binding = {
    providerId: provider.id,
    contractVersion: STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17,
    sourceHash,
    sourceBytes: validation.sourceBytes,
    artifactHash: artifact.hash,
    artifactBytes: artifact.bytes,
  } as const
  if (
    !isDeepStrictEqual(metadata.providerValidation, {
      ...binding,
      proof: hashStrategyProviderValidationV117(binding),
    })
  )
    throw new Error("Practice validation proof mismatch")
  metadata.tags = [
    sourceFormat,
    ...(compiled ? ["wasm-wasi"] : ["artifact-proven"]),
    "local-practice",
    "provider",
  ]
  if (metadata.compiledArtifact) {
    metadata.compiledArtifact.publicEvidence = {
      label: "Local practice WASM/WASI artifact",
      nonCounted: true,
      sandboxClaim: "candidate-readiness-only",
    }
  }
  if (recent.size >= 12) recent.delete(recent.keys().next().value!)
  recent.set(key, globalThis.structuredClone(revision))
  return { ok: true as const, revision }
}

export function validatePracticeSource(
  data: Record<string, unknown>,
  checkOpening?: (revision: StrategyRevision) => string | undefined,
) {
  const { sourceFormat, source } = data
  const kind = "strategyValidation"
  if (
    (sourceFormat !== "typescript" &&
      sourceFormat !== "python" &&
      sourceFormat !== "rust" &&
      sourceFormat !== "zig") ||
    typeof source !== "string" ||
    !source ||
    Buffer.byteLength(source) > STRATEGY_SOURCE_BYTES
  )
    return {
      ok: false,
      kind,
      error: "A supported Strategy source of up to 64 KiB is required.",
    }
  const result = checkPracticeProvider(sourceFormat, source)
  if (!result.ok) return { ...result, kind, sourceFormat }
  const {
    runtime,
    validation,
    metadata,
    sourceHash,
    sourceBytes,
    engineCompatibility,
  } = result.revision
  const problem = checkOpening?.(result.revision)
  if (problem)
    return {
      ok: false,
      kind,
      sourceFormat,
      validation: {
        ...validation,
        valid: false,
        errors: [
          {
            code: "ABI_MISMATCH" as const,
            severity: "error" as const,
            message: problem,
          },
        ],
      },
    }
  if (data.includePrivateArtifact !== true) {
    if (metadata.sourceArtifact) {
      delete metadata.sourceArtifact.bytesBase64
      delete metadata.sourceArtifact.sourceIdentity
    }
    if (metadata.compiledArtifact) delete metadata.compiledArtifact.bytesBase64
  }
  const provider = getStrategyLanguageProviderRecord(sourceFormat)!
  return {
    ok: true,
    kind,
    sourceFormat,
    runtime,
    validation,
    metadata,
    sourceHash,
    sourceBytes,
    engineCompatibility,
    provider: {
      id: provider.id,
      contractVersion: provider.contractVersion,
      runtimeAbiVersion: provider.runtimeAbiVersion,
      abiPosture: provider.abiPosture,
    },
  }
}
