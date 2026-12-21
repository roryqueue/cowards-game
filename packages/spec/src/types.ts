import type { StrategyRuntimeMetadata } from "./runtime.js"
import type { CURRENT_SEMANTIC_RUNTIME_ABI_VERSION } from "./current-semantic-authority-generated.js"

export type JsonPrimitive = string | number | boolean | null
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue }

export type PlayerId = string
export type PlayerSide = "bottom" | "top"
export type SoldierId = string
export type StrategyId = string
export type StrategyRevisionId = string
export type MatchId = string
export type MatchSetId = string
export type ArenaVariantId = string
export type UserId = string

export type Direction = "UP" | "DOWN" | "LEFT" | "RIGHT"

export type Position = {
  x: number
  y: number
}

export type BoardBounds = {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export type SoldierStatus = "ACTIVE" | "STONE" | "FALLEN"

/** Private to one Soldier. Starts at null each Match and persists across Cycles, Activations, Rounds and Phases (2 KiB).
 * Null means empty memory and can recur during any Activation.
 */
export type SoldierMemory = JsonValue
/** Private to one player. Starts at null each Match and persists across Rounds and Phases (32 KiB).
 * Test phaseNumber === 1 && roundNumber === 1 for the opening Round. Memory can be cleared later.
 */
export type StrategyMemory = JsonValue

export interface Soldier {
  id: SoldierId
  ownerPlayerId: PlayerId
  status: SoldierStatus
  position: Position | null
  facing: Direction | null
  /** A Push clears this. Returning in the opposite direction earns no credit. */
  lastSuccessfulMoveDirection: Direction | null
  soldierMemory: SoldierMemory
}

export interface TerrainStone {
  position: Position
}

export interface ArenaVariant {
  atlasStarts?: Position[] | undefined
  id: ArenaVariantId
  name: string
  initialBounds: BoardBounds
  terrainStones: Position[]
}

export type AwarenessCellContents =
  | "UNKNOWN" // Only local cover revisions. Legacy wire schemas stay closed.
  | "EMPTY"
  | "WALL"
  | "FRIENDLY_ACTIVE"
  | "FRIENDLY_STONE"
  | "ENEMY_ACTIVE"
  | "ENEMY_STONE"
  | "TERRAIN_STONE"

export interface AwarenessCell {
  dx: -2 | -1 | 0 | 1 | 2
  dy: -2 | -1 | 0 | 1 | 2
  absoluteX: number
  absoluteY: number
  contents: AwarenessCellContents
  facing?: Direction | undefined
}

export interface AwarenessGrid5x5 {
  cells: AwarenessCell[]
}

export interface SoldierSnapshot {
  id: SoldierId
  ownerPlayerId: PlayerId
  status: SoldierStatus
  position: Position | null
  facing: Direction | null
  /** A Push clears this. Returning in the opposite direction earns no credit. */
  lastSuccessfulMoveDirection: Direction | null
}

export interface FullBoardSnapshot {
  bounds: BoardBounds
  soldiers: SoldierSnapshot[]
  terrainStones: Position[]
}

export type MoveAction = {
  type: "MOVE"
  direction: Direction
}

export type TurnAction = {
  type: "TURN"
  direction: Direction
}

export type TurnToStoneAction = {
  type: "TURN_TO_STONE"
}

export type Action = MoveAction | TurnAction | TurnToStoneAction

export interface StrategyInputV117 {
  phaseNumber: number
  roundNumber: 1 | 2 | 3 | 4
  /** Round quota. Current play activates this many or every friendly ACTIVE Soldier if fewer. */
  activationCount: 1 | 2 | 3 | 4
  board: FullBoardSnapshot
  mySoldiers: SoldierSnapshot[]
  enemySoldiers: SoldierSnapshot[]
  strategyMemory: StrategyMemory
}

export interface StrategyInputV119 extends StrategyInputV117 {
  /** Fixed in program coordinates. Always bottom (facing UP at the start) in relative-v1. */
  readonly startingSide: PlayerSide
  initialInitiativePlayerId: PlayerId
  hasInitialInitiative: boolean
  roundInitiativePlayerId: PlayerId
  hasRoundInitiative: boolean
}

export type StrategyInput =
  typeof CURRENT_SEMANTIC_RUNTIME_ABI_VERSION extends "strategy-runtime-abi-v1.19"
    ? StrategyInputV119
    : StrategyInputV117

export interface ActivationOrder {
  soldierId: SoldierId
  objective?: JsonValue
}

export interface StrategyResult {
  /** Missing slots use unselected ACTIVE Soldiers in number order with no objective. */
  activationOrders: ActivationOrder[]
  /** Replaces the previous JSON value. Return null to clear or the input value to keep it. */
  strategyMemory: StrategyMemory
}

export interface SoldierBrainInputV117 {
  self: SoldierSnapshot
  awarenessGrid: AwarenessGrid5x5
  cycleIndex: number
  maxCycles: 12
  objective?: JsonValue
  soldierMemory: SoldierMemory
}

export interface SoldierBrainInputV119 extends SoldierBrainInputV117 {
  /** Fixed in program coordinates. Always bottom (facing UP at the start) in relative-v1. */
  readonly startingSide: PlayerSide
  /** Earned credit persists through later returns and displacement. */
  hasAdvancedThisActivation: boolean
}

export type SoldierBrainInput =
  typeof CURRENT_SEMANTIC_RUNTIME_ABI_VERSION extends "strategy-runtime-abi-v1.19"
    ? SoldierBrainInputV119
    : SoldierBrainInputV117

export interface SoldierBrainResult {
  action: Action
  /** Replaces the previous JSON value. Return null to clear or the input value to keep it. */
  soldierMemory: SoldierMemory
}

export const RUNTIME_VIOLATION_TYPES = [
  "INVALID_OUTPUT",
  "TIMEOUT",
  "THROWN_EXCEPTION",
  "FORBIDDEN_CAPABILITY",
  "OVERSIZED_OUTPUT",
] as const

export type RuntimeViolationType = (typeof RUNTIME_VIOLATION_TYPES)[number]

export interface RuntimeViolation {
  type: RuntimeViolationType
  message: string
}

export interface RuntimeViolationUserGuidance {
  label: string
  constraint: string
  remediation: string
}

export const SOLDIER_INACTIVITY_EXPLANATION_CAUSES = [
  "not_selected",
  "invalid_action",
  "blocked_movement",
  "timeout",
  "thrown_exception",
  "stone",
  "fallen",
  "match_ended",
] as const

export type SoldierInactivityExplanationCause =
  (typeof SOLDIER_INACTIVITY_EXPLANATION_CAUSES)[number]

export interface SoldierInactivityExplanationDto {
  soldierId: SoldierId
  playerId?: PlayerId | undefined
  sequence: number
  cause: SoldierInactivityExplanationCause
  label: string
  remediation: string
  details?: JsonValue | undefined
}

export type StrategyRuntimeName = "runtime-js"

export type StrategyRevisionValidationSeverity = "error" | "warning"

export type StrategyRevisionValidationCode =
  | "UNSUPPORTED_LANGUAGE"
  | "UNSUPPORTED_PACKAGE_METADATA"
  | "INCOMPATIBLE_ADAPTER"
  | "ABI_MISMATCH"
  | "SOURCE_TOO_LARGE"
  | "MEMORY_LIMIT_EXCEEDED"
  | "TIMEOUT"
  | "FORBIDDEN_CAPABILITY"
  | "NON_COUNTED_RUNTIME"
  | "FORBIDDEN_PATTERN"
  | "MISSING_DEFAULT_EXPORT"
  | "MISSING_SELECT_ACTIVATIONS"
  | "MISSING_SOLDIER_BRAIN"
  | "ASYNC_METHOD_NOT_ALLOWED"
  | "IMPORT_NOT_ALLOWED"
  | "TRANSPILE_FAILED"
  | "ENGINE_INCOMPATIBLE"

export interface StrategyRevisionValidationIssue {
  code: StrategyRevisionValidationCode
  severity: StrategyRevisionValidationSeverity
  message: string
  pattern?: string | undefined
  line?: number | undefined
  column?: number | undefined
  constraint?: string | undefined
  remediation?: string | undefined
  reference?: string | undefined
}

export interface StrategyRevisionValidationReport {
  valid: boolean
  errors: StrategyRevisionValidationIssue[]
  warnings: StrategyRevisionValidationIssue[]
  sourceBytes: number
  forbiddenPatterns: string[]
  sourceHash: string
  runtimeVersion: string
  engineCompatibility: {
    spec: string
    engine: string
  }
}

export interface StrategyRevisionMetadata {
  createdBy?: string | undefined
  label?: string | undefined
  notes?: string | undefined
  tags?: string[] | undefined
  providerValidation?:
    | {
        providerId: string
        contractVersion: string
        sourceHash: string
        sourceBytes: number
        artifactHash?: string | undefined
        artifactBytes?: number | undefined
        proof: string
      }
    | undefined
  starterLineage?:
    | {
        starterId: string
        starterName: string
        starterVersion: string
        sourceHash: string
      }
    | undefined
  advancedLineage?:
    | {
        advancedId: string
        advancedName: string
        advancedVersion: string
        archetype: string
        sourceHash: string
      }
    | undefined
  compiledArtifact?: CompiledStrategyArtifact | undefined
  sourceArtifact?: SourceLanguageStrategyArtifact | undefined
}

export type SourceLanguageStrategyArtifactFormat =
  | "transpiled-javascript"
  | "python-source-bundle"
export type SourceLanguageStrategyArtifactValidationStatus = "valid" | "invalid"

export interface SourceLanguageStrategyArtifactToolchainEvidence {
  language: "typescript" | "python"
  runtime: string
  runtimeVersion: string
  commandSummary: string
  validationPolicy: string
}

export interface SourceLanguageStrategyArtifact {
  format: SourceLanguageStrategyArtifactFormat
  hash: string
  bytes: number
  bytesBase64?: string | undefined
  sourceHash: string
  sourceBytes: number
  abiVersion: string
  validationStatus: SourceLanguageStrategyArtifactValidationStatus
  sourceIdentity?:
    | {
        identityVersion: "strategy-source-identity-v2"
        normalizationPolicy: "source-line-endings-lf-v1.17"
        originalSourceSha256: string
        originalSourceBytes: number
        normalizedSourceSha256: string
        normalizedSourceBytes: number
        lineEndings: {
          kind: "none" | "lf" | "crlf" | "cr" | "mixed"
          lf: number
          crlf: number
          cr: number
        }
        hasFinalNewline: boolean
      }
    | undefined
  createdAt: string
  toolchain: SourceLanguageStrategyArtifactToolchainEvidence
  publicEvidence: {
    label: string
    nonCounted: false
    sandboxClaim: "provenance-only"
  }
}

export type CompiledStrategyArtifactFormat = "wasm"
export type CompiledStrategyArtifactValidationStatus = "valid" | "invalid"
export type WasiProfile = "preview1"
export type WasmAbiEnvelope =
  | "stdin-stdout-json"
  | "stdin-canonical-request-stdout-raw-canonical-payload"

export interface CompiledStrategyArtifactToolchainEvidence {
  language: "rust" | "zig"
  compiler: string
  compilerVersion: string
  targetTriple: string
  commandSummary: string
}

export interface CompiledStrategyArtifact {
  format: CompiledStrategyArtifactFormat
  hash: string
  bytes: number
  bytesBase64?: string | undefined
  sourceHash: string
  wasiProfile: WasiProfile
  targetTriple: string
  abiEnvelope: WasmAbiEnvelope
  abiVersion: string
  validationStatus: CompiledStrategyArtifactValidationStatus
  sourceIdentity?: SourceLanguageStrategyArtifact["sourceIdentity"] | undefined
  createdAt: string
  toolchain: CompiledStrategyArtifactToolchainEvidence
  publicEvidence: {
    label: string
    nonCounted: boolean
    sandboxClaim: "candidate-readiness-only"
  }
}

export interface StrategyRevision {
  id: StrategyRevisionId
  strategyId?: StrategyId | undefined
  source: string
  sourceHash: string
  sourceBytes: number
  runtime: StrategyRuntimeMetadata
  engineCompatibility: {
    spec: string
    engine: string
  }
  validation: StrategyRevisionValidationReport
  metadata: StrategyRevisionMetadata
}

export type StrategyArtifactKind =
  | "account-revision"
  | "starter"
  | "advanced"
  | "template"
  | "example"

export type StrategyArtifactSourceVisibility =
  | "owner-private"
  | "built-in-forkable"
  | "public-summary-only"

export type StrategyArtifactSourceFormat =
  | "javascript"
  | "typescript"
  | "python"
  | "rust"
  | "zig"

export interface StrategyArtifactForkEligibility {
  forkable: boolean
  reason?: string | undefined
}

export interface StrategyArtifactLineage {
  derivedFrom?:
    | {
        artifactId: string
        kind: StrategyArtifactKind
        sourceHash: string
        label?: string | undefined
      }
    | undefined
  starterLineage?: StrategyRevisionMetadata["starterLineage"] | undefined
  advancedLineage?: StrategyRevisionMetadata["advancedLineage"] | undefined
}

export interface StrategyArtifactEligibilitySnapshot {
  lockedAt: string
  sourceHash: string
  validationStatus: "valid" | "invalid"
  countedRuntimeEligible: boolean
  runtimeCompatibility: string
  engineCompatibility: {
    spec: string
    engine: string
  }
}

export interface StrategyArtifactPublicMetadata {
  label?: string | undefined
  name?: string | undefined
  notes?: string | undefined
  description?: string | undefined
  tags?: string[] | undefined
  version?: string | undefined
  archetype?: string | undefined
  benchmarkStarterId?: string | undefined
  level?: string | undefined
}

export interface StrategyArtifactSource {
  text?: string | undefined
  hash: string
  bytes: number
  format: StrategyArtifactSourceFormat
  entrypoint: string
}

export interface StrategyArtifact {
  id: string
  artifactHash?: string | undefined
  revisionId?: StrategyRevisionId | undefined
  strategyId?: StrategyId | undefined
  kind: StrategyArtifactKind
  sourceVisibility: StrategyArtifactSourceVisibility
  forkEligibility: StrategyArtifactForkEligibility
  source: StrategyArtifactSource
  runtime: StrategyRuntimeMetadata
  engineCompatibility: StrategyRevision["engineCompatibility"]
  validation: StrategyRevisionValidationReport
  publicMetadata: StrategyArtifactPublicMetadata
  lineage: StrategyArtifactLineage
  immutableEligibility?: StrategyArtifactEligibilitySnapshot | undefined
  compiledArtifact?: CompiledStrategyArtifact | undefined
  sourceArtifact?: SourceLanguageStrategyArtifact | undefined
  behaviorCompatibility: {
    compatibilityKey: string
    behaviorSignificantFields: string[]
  }
}

export interface StrategyArtifactPublicSummary {
  id: string
  artifactHash?: string | undefined
  revisionId?: StrategyRevisionId | undefined
  strategyId?: StrategyId | undefined
  kind: StrategyArtifactKind
  sourceVisibility: StrategyArtifactSourceVisibility
  forkEligibility: StrategyArtifactForkEligibility
  sourceHash: string
  sourceBytes: number
  sourceFormat: StrategyArtifactSourceFormat
  runtime: Omit<StrategyRuntimeMetadata, "limits">
  engineCompatibility: StrategyRevision["engineCompatibility"]
  validationStatus: "valid" | "invalid"
  publicMetadata: StrategyArtifactPublicMetadata
  lineage: StrategyArtifactLineage
  immutableEligibility?: StrategyArtifactEligibilitySnapshot | undefined
  compiledArtifact?: Omit<CompiledStrategyArtifact, "bytesBase64"> | undefined
  sourceArtifact?:
    | Omit<SourceLanguageStrategyArtifact, "bytesBase64">
    | undefined
}

export type ChronicleEventType =
  | "MATCH_STARTED"
  | "ROUND_STARTED"
  | "STRATEGY_EVALUATED"
  | "ACTIVATION_STARTED"
  | "ACTIVATION_SKIPPED"
  | "ACTIVATION_ENDED"
  | "CYCLE_STARTED"
  | "CYCLE_ENDED"
  | "AWARENESS_GRID_OBSERVED"
  | "ACTION_EMITTED"
  | "MOVE_ADVANCED"
  | "MOVE_BLOCKED"
  | "TURN_RESOLVED"
  | "PUSH_ATTEMPTED"
  | "PUSH_RESOLVED"
  | "PUSH_BLOCKED"
  | "BACKSTAB_RESOLVED"
  | "SOLDIER_STONED"
  | "SOLDIER_FELL"
  | "CONTRACTION_RESOLVED"
  | "MATCH_ENDED"
  | "RUNTIME_VIOLATION"

export type ChronicleSchemaVersion = "chronicle-v1" | "chronicle-v1.4"

export type ChronicleSnapshotKind =
  | "MATCH_START"
  | "MATCH_END"
  | "ROUND_START"
  | "ROUND_END"
  | "ACTIVATION_START"
  | "ACTIVATION_END"
  | "CONTRACTION"
  | "TERMINAL"

export interface ChronicleEventContext {
  phaseNumber?: number
  roundNumber?: 1 | 2 | 3 | 4
  activationId?: string
  activationIndex?: number
  cycleIndex?: number
  actingPlayerId?: PlayerId
  soldierId?: SoldierId
}

export type ChroniclePrivacy = "public" | "owner" | "private"

export interface ChronicleEvent {
  type: ChronicleEventType
  sequence: number
  context: ChronicleEventContext
  privacy: ChroniclePrivacy
  payload: JsonValue
  privateRef?: string | undefined
}

export interface CompatibilityVersions {
  spec: string
  engine: string
  runtimeJs: string
  chronicle: string
  strategyRevision: string
  arenaVariant: string
}

export type MatchOutcome =
  | { type: "WIN"; winnerPlayerId: PlayerId }
  | { type: "DRAW" }
  | { type: "FAILED"; reason: string }

export interface ChronicleBoundarySnapshot {
  kind: ChronicleSnapshotKind
  sequence: number
  context: ChronicleEventContext
  board: FullBoardSnapshot
  outcome?: MatchOutcome | undefined
}

export interface ChronicleReproducibilityEnvelope {
  matchId: MatchId
  seed: string
  arenaVariantId: ArenaVariantId
  arenaVariantVersion: string
  strategyRevisionIds: [StrategyRevisionId, StrategyRevisionId]
  versions: CompatibilityVersions
}

export interface ChronicleIntegrity {
  algorithm: "sha256"
  normalizedContentHash: string
}

export interface ChroniclePrivateSections {
  byPlayerId: Record<PlayerId, JsonValue>
  debug?: JsonValue | undefined
}

export interface Chronicle {
  schemaVersion: ChronicleSchemaVersion
  reproducibility: ChronicleReproducibilityEnvelope
  events: ChronicleEvent[]
  snapshots: ChronicleBoundarySnapshot[]
  private?: ChroniclePrivateSections | undefined
  integrity?: ChronicleIntegrity | undefined
  storageMetadata?: JsonValue | undefined
}

export type ChronicleValidationErrorCode =
  | "SCHEMA_INVALID"
  | "VERSION_INCOMPATIBLE"
  | "EVENT_ORDER_INVALID"
  | "EVENT_WINDOW_INVALID"
  | "REQUIRED_EVENT_MISSING"
  | "CONTEXT_MISSING"
  | "CONTEXT_MISMATCH"
  | "PAYLOAD_INCONSISTENT"
  | "SNAPSHOT_MISSING"
  | "SNAPSHOT_BOUNDARY_INVALID"
  | "SNAPSHOT_MISMATCH"
  | "HASH_MISMATCH"
  | "PRIVATE_ACCESS_DENIED"
  | "UNSUPPORTED_MIGRATION"

export interface ChronicleValidationError {
  code: ChronicleValidationErrorCode
  sequence?: number | undefined
  message: string
  expected?: JsonValue | undefined
  actual?: JsonValue | undefined
}

export type ChronicleValidationResult =
  | { ok: true }
  | { ok: false; errors: ChronicleValidationError[] }

export type ChronicleViewerAccess = "public" | "owner"

export type ChronicleViewer =
  | { access: "public" }
  | { access: "owner"; playerId: PlayerId }

export interface ChroniclePublicEvent {
  type: ChronicleEventType
  sequence: number
  context: ChronicleEventContext
  payload: JsonValue
}

export interface ChronicleOwnerPrivateSection {
  playerId: PlayerId
  data: JsonValue
}

export interface ChronicleProjection {
  schemaVersion: ChronicleSchemaVersion
  viewer: ChronicleViewer
  reproducibility: ChronicleReproducibilityEnvelope
  events: ChroniclePublicEvent[]
  snapshots: ChronicleBoundarySnapshot[]
  ownerPrivate?: ChronicleOwnerPrivateSection | undefined
  integrity?: ChronicleIntegrity | undefined
}

export interface ChronicleMigration {
  from: string
  to: ChronicleSchemaVersion
  migrate: (chronicle: JsonValue) => Chronicle | ChronicleValidationError
}

export interface Match {
  id: MatchId
  arenaVariantId: ArenaVariantId
  seed: string
  strategyRevisionIds: [StrategyRevisionId, StrategyRevisionId]
  versions: CompatibilityVersions
  outcome?: MatchOutcome
}

export interface MatchSet {
  id: MatchSetId
  matchIds: MatchId[]
  strategyRevisionIds: [StrategyRevisionId, StrategyRevisionId]
}
