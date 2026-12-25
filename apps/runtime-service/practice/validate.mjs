// This entry point is bundled into the compiler image and runs there only.
import process from "node:process"
import { Buffer } from "node:buffer"
import { createHash } from "node:crypto"
import { compilerBytes, fields, readJob, source } from "./job-input.mjs"
import {
  COMPATIBILITY_VERSIONS,
  getStrategyLanguageProviderRecord,
  hashStrategyProviderValidationV117,
} from "@cowards/spec"
import {
  compileRustWasmArtifact,
  compileZigWasmArtifact,
  wasmWasiRuntimeMetadata,
} from "@cowards/runtime-wasm-wasi"
import { validateStrategyRequest } from "../src/server.ts"

// The generic validation endpoint validates and then builds the revision.
// Use one invocation of the exact same source gate, compiler and WASI import
// validator so our diagnostics and content proof always describe the same bytes.
function compileWasi({ sourceFormat, source }) {
  const compiled =
    sourceFormat === "rust"
      ? compileRustWasmArtifact(source)
      : compileZigWasmArtifact(source)
  const sourceHash = createHash("sha256").update(source).digest("hex")
  const sourceBytes = Buffer.byteLength(source)
  const runtime = wasmWasiRuntimeMetadata(sourceFormat)
  const { spec, engine } = COMPATIBILITY_VERSIONS
  const engineCompatibility = { spec, engine }
  const validation = {
    valid: compiled.ok,
    errors: compiled.errors,
    forbiddenPatterns: compiled.forbiddenPatterns,
    warnings: [],
    sourceBytes,
    sourceHash,
    runtimeVersion: runtime.adapter.version,
    engineCompatibility,
  }
  if (!compiled.ok) return { ok: false, validation }
  const artifact = compiled.artifact
  const provider = getStrategyLanguageProviderRecord(sourceFormat)
  const binding = {
    providerId: provider.id,
    contractVersion: provider.contractVersion,
    sourceHash,
    sourceBytes,
    artifactHash: artifact.hash,
    artifactBytes: artifact.bytes,
  }
  return {
    ok: true,
    sourceHash,
    sourceBytes,
    runtime,
    engineCompatibility,
    validation,
    metadata: {
      compiledArtifact: artifact,
      providerValidation: {
        ...binding,
        proof: hashStrategyProviderValidationV117(binding),
      },
    },
  }
}

const request = await readJob(
  process.stdin,
  compilerBytes,
  (job) =>
    fields(job, ["sourceFormat", "source"]) &&
    ["typescript", "python", "rust", "zig"].includes(job.sourceFormat) &&
    source(job.source),
)
const result =
  request.sourceFormat === "rust" || request.sourceFormat === "zig"
    ? compileWasi(request)
    : validateStrategyRequest(request, { includePrivateArtifact: true })
process.stdout.write(JSON.stringify(result))
