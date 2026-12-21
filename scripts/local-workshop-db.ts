// Local practice is intentionally separate from competition and release evidence.
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { createDatabasePool } from "@cowards/persistence/db"
import { checkWorkshopDatabase } from "@cowards/persistence/local-workshop"
import { migrate } from "@cowards/persistence/migrations"
import {
  ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
  REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  finalizeSemanticAuthoritySelectionTransition,
  hashSemanticAuthoritySelectorManifest,
  prepareSemanticAuthoritySelectionTransition,
  readSemanticAuthoritySelectionHead,
} from "@cowards/persistence/semantic-authority-selection-head"
import { hashActivationProofCommitment } from "./activate-v1-37-observation-v1-19.js"

const digest = (bytes: Uint8Array) =>
  `sha256:${createHash("sha256").update(bytes).digest("hex")}` as const

// Migrations bootstrap v1.17. Replay the checked-in v1.19 selection through
// the existing transition API. Never replace an unrelated pending intent.
async function selectWorkshopContract(
  pool: ReturnType<typeof createDatabasePool>,
) {
  const bytes = readFileSync(
    ".planning/artifacts/v1.37-observation-v1.19-activation-transaction-proof.json",
  )
  const proof = JSON.parse(bytes.toString())
  const { activation } = JSON.parse(
    readFileSync(
      ".planning/artifacts/v1.37-truthful-inputs-set-fairness-proof.json",
      "utf8",
    ),
  )
  const selectorManifestRoot = hashSemanticAuthoritySelectorManifest(
    proof.selectorManifest,
  )
  const targetRoot = REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT
  if (
    !activation.postactivationPassed ||
    activation.activeSelectionRoot !== targetRoot ||
    activation.proofDigest !== digest(bytes) ||
    activation.activationId !== proof.activationId ||
    activation.parentCommitSha !== proof.parentHead ||
    proof.pendingSelectionRoot !== targetRoot ||
    activation.selectorManifestRoot !== selectorManifestRoot ||
    proof.selectorManifestRoot !== selectorManifestRoot ||
    proof.selectorManifest.some(
      (item: { path: string; sha256: string }) =>
        // Keep the original signed ABI proof and database selection intact.
        // The local worker has a separate, generated v4 execution contract.
        digest(readFileSync(item.path)) !==
        (item.path === "apps/go-backend/current_semantic_authority_generated.go"
          ? "sha256:9c0353875f4cf4ca96252cd876a8c580daad3ce7d178552ff2ecd07681f9ecc9"
          : item.sha256),
    )
  ) {
    throw new Error(
      "Local Workshop selector files do not match the released v1.19 contract.",
    )
  }
  const activationId = "activation:local-workshop:v1.19"
  const proofPreimageRoot = hashActivationProofCommitment(
    proof.proofPreimageRoot,
    digest(bytes),
  )
  let head = await readSemanticAuthoritySelectionHead(pool)
  if (head.state === "active-v1.17-bootstrap") {
    head = await prepareSemanticAuthoritySelectionTransition(pool, {
      direction: "forward",
      activationId,
      expectedRevision: 0,
      expectedActiveRoot: ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
      targetSelection: REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
      targetRoot,
      parentHead: proof.parentHead,
      selectorManifest: proof.selectorManifest,
      selectorManifestRoot,
      proofPreimageRoot,
    })
  }
  if (
    head.pendingIntent?.activationId === activationId &&
    head.pendingIntent.proofPreimageRoot === proofPreimageRoot
  ) {
    head = await finalizeSemanticAuthoritySelectionTransition(pool, {
      direction: "forward",
      activationId,
      expectedRevision: 1,
      expectedParentHead: proof.parentHead,
      expectedTargetRoot: targetRoot,
      expectedSelectorManifestRoot: selectorManifestRoot,
      proofDigest: activation.proofDigest,
      commitSha: activation.commitSha,
      treeSha: activation.treeSha,
    })
  }
  if (
    head.state !== "active-v1.19-finalized" ||
    head.activeSelectionRoot !== targetRoot ||
    head.finalization?.activationId !== activationId
  ) {
    throw new Error(
      "Expected a dedicated local Workshop database. Refusing to change an unrelated selection.",
    )
  }
}

export async function setupWorkshopDatabase(value: string) {
  const url = checkWorkshopDatabase(value)
  const pool = createDatabasePool({ connectionString: url.href })
  try {
    await migrate(pool)
    await selectWorkshopContract(pool)
    await pool.query(
      readFileSync(new URL("./local-workshop.sql", import.meta.url), "utf8"),
    )
  } finally {
    await pool.end()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (
    process.env.COWARDS_LOCAL_WORKSHOP !== "1" ||
    process.env.NODE_ENV === "production"
  )
    throw new Error("Local Workshop only")
  await setupWorkshopDatabase(process.env.DATABASE_URL ?? "")
}
