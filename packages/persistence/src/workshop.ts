import type { CallbackVersion } from "@cowards/spec"
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from "node:crypto"
import { Buffer } from "node:buffer"
import {
  buildStrategyRevision,
  validateStrategySource,
  type StrategyRevisionValidationReport,
} from "@cowards/runtime-js"
import { validatePythonStrategySource } from "@cowards/runtime-python/validation"
import {
  CANONICAL_ARENA_CATALOG_V1_37,
  getSupportedStrategyLanguageBySourceFormat,
  isWorkshopCheckerSourceFormat,
  validateStrategyLanguageProviderRuntimeCompatibility,
  describeStrategyRuntimeProductSemantics,
  encodeCanonicalJson,
  getSupportedStrategyLanguageRecord,
  CURRENT_SEMANTIC_AUTHORITY_KEY,
  PRACTICE_REMATCH_SIZE,
  PRACTICE_SERIES_SIZE,
  practiceRematchOffset,
  revisionOrders,
  revisionVisibility,
  localRevisionModifiers,
  matchOrders,
  type LocalVisibility,
  type LocalOrderContract,
  type CoordinateMode,
  practiceSeriesSlot,
  soloPracticeCondition,
  type SoloInitiative,
  isLocalRevision,
  PERSONAL_OPPONENT,
  type PlayerSide,
  STRATEGY_RUNTIME_ABI_VERSION,
  STRATEGY_RUNTIME_ABI_VERSION_V1_17,
  StrategyRevisionV117Schema,
  StrategyRevisionSchema,
  STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17,
  hashStrategyProviderValidationV117,
} from "@cowards/spec"
import type {
  JsonValue,
  MatchId,
  MatchSetId,
  PlayerId,
  RuntimeViolationType,
  StrategyId,
  StrategyRevision,
  StrategyRevisionValidationCode,
  StrategyRevisionId,
  StrategyArtifactSourceFormat,
  StrategyRuntimeProductSemantics,
} from "@cowards/spec"
import type { Pool } from "pg"
import {
  structuredExamples,
  practiceRustSource,
  practiceZigSource,
} from "./workshop-practice-templates.js"
import { trainedStrategy, soldierTrainingSource } from "./soldier-training.js"
import { localWorkshopEnabled } from "./local-workshop.js"
import { withTransaction } from "./db.js"
import {
  createMatchSetService,
  generatePresetMatrix,
  resolveMatchSetExecutionEvidence,
  type MatchSetExecutionEvidenceResolver,
} from "./matchset-service.js"
import {
  listMatchStatusesForSet,
  type MatchSetMatchSummary,
  refreshMatchSetStatus,
} from "./matchset-status.js"
import {
  resolveVersionedMatchSetPreset,
  getMatchSetPresetV117,
  type MatchSetPresetId,
} from "./presets.js"
import {
  buildSourceIdentityV2PersistenceRecord,
  createRepositories,
} from "./repositories.js"
import {
  listAdvancedStrategies,
  type AdvancedStrategySummary,
} from "./advanced-strategies.js"
import {
  listStarterStrategies,
  STARTER_STRATEGY_DEFINITIONS,
  type StarterStrategySummary,
} from "./starter-strategies.js"
import type { MatchSetScore } from "./scoring.js"
import {
  cautiousSource,
  createDevelopmentSeedData,
  recklessSource,
} from "./seed.js"
import type { MatchSetStatus } from "./schema.js"
import {
  CURRENT_WORKSHOP_CONTRACT_GENERATED,
  WORKSHOP_CONTRACT_SELECTION_REGISTRY,
} from "./current-workshop-contract-generated.js"
import { WORKSHOP_CONTRACT_V1_19_CANDIDATE } from "./workshop-contract-v1-19-candidate.js"
import {
  WORKSHOP_CONTRACT_V1_19_CANDIDATE_PIN,
  verifyWorkshopContractV119CandidatePin,
} from "./workshop-contract-v1-19-candidate-pin.js"
import {
  ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION,
  ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
  REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  V4_SEMANTIC_AUTHORITY_SELECTION,
  V4_SEMANTIC_AUTHORITY_SELECTION_ROOT,
  assertCountedSemanticAuthoritySelection,
  readSemanticAuthoritySelectionHead,
} from "./semantic-authority-selection-head.js"

export { CURRENT_WORKSHOP_CONTRACT_GENERATED }

export const WORKSHOP_USER_ID = "user:local"
export const WORKSHOP_STRATEGY_ID = "strategy:local-workshop" as StrategyId
// The web server supplies the owner from a verified session. Keep older
// single-user revisions in their original namespace.
export const workshopStrategyId = (
  owner: string = WORKSHOP_USER_ID,
): StrategyId =>
  owner === WORKSHOP_USER_ID
    ? WORKSHOP_STRATEGY_ID
    : (`strategy:workshop:${owner}` as StrategyId)

export const WORKSHOP_PLAYER_ID = "player:workshop-local" as PlayerId
export const WORKSHOP_MATCH_SET_PREFIX = "match-set:workshop:"

export class WorkshopInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "WorkshopInputError"
  }
}

export const workshopTemplateSource = `
export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers
        .filter((soldier) => soldier.status === "ACTIVE")
        .slice(0, input.activationCount)
        .map((soldier) => ({ soldierId: soldier.id })),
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
`.trim()

export const sentinelSource = `
export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers
        .filter((soldier) => soldier.status === "ACTIVE")
        .slice(0, input.activationCount)
        .map((soldier) => ({ soldierId: soldier.id, objective: { hold: true } })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    const forward = input.self.facing ?? "UP"
    return {
      action: input.cycleIndex === 0
        ? { type: "TURN", direction: forward }
        : { type: "TURN_TO_STONE" },
      soldierMemory: input.soldierMemory
    }
  }
}
`.trim()

export const pythonTacticalStarterSource = `
def select_activations(input):
    active = [soldier for soldier in input["mySoldiers"] if soldier["status"] == "ACTIVE"]
    orders = []
    for soldier in active[: input["activationCount"]]:
        orders.append({"soldierId": soldier["id"], "objective": {"stance": "probe"}})
    return {
        "activationOrders": orders,
        "strategyMemory": input["strategyMemory"],
    }


def soldier_brain(input):
    enemy = None
    for cell in input["awarenessGrid"]["cells"]:
        if cell["contents"] == "ENEMY_ACTIVE":
            enemy = cell
            break
    if enemy is not None:
        if enemy["dy"] < 0:
            direction = "UP"
        elif enemy["dy"] > 0:
            direction = "DOWN"
        elif enemy["dx"] > 0:
            direction = "RIGHT"
        elif enemy["dx"] < 0:
            direction = "LEFT"
        else:
            direction = input["self"]["facing"] or "UP"
        action = {"type": "TURN", "direction": direction}
    elif input["cycleIndex"] == 0:
        action = {"type": "MOVE", "direction": input["self"]["facing"] or "UP"}
    else:
        action = {"type": "TURN_TO_STONE"}
    return {
        "action": action,
        "soldierMemory": input["soldierMemory"],
    }
`.trim()

export const rustWasiTacticalStarterSource = `
use std::io::{self, Read};

fn first_active_soldier_id(input: &str) -> Option<&str> {
    let soldiers_start = input.find("\\"mySoldiers\\":[")?;
    let soldiers = &input[soldiers_start..];
    let id_start = soldiers.find("\\"id\\":\\"")? + "\\"id\\":\\"".len();
    let after_id = &soldiers[id_start..];
    let id_end = after_id.find('"')?;
    Some(&after_id[..id_end])
}

fn main() {
    let mut input = String::new();
    let _ = io::stdin().read_to_string(&mut input);
    if input.contains("\\"methodName\\":\\"soldierBrain\\"") {
        println!(r#"{{"ok":true,"abiVersion":"${STRATEGY_RUNTIME_ABI_VERSION}","value":{{"action":{{"type":"TURN_TO_STONE"}},"soldierMemory":null}}}}"#);
    } else if let Some(soldier_id) = first_active_soldier_id(&input) {
        println!(
            r#"{{"ok":true,"abiVersion":"${STRATEGY_RUNTIME_ABI_VERSION}","value":{{"activationOrders":[{{"soldierId":"{}","objective":{{"stance":"stone"}}}}],"strategyMemory":null}}}}"#,
            soldier_id
        );
    } else {
        println!(r#"{{"ok":true,"abiVersion":"${STRATEGY_RUNTIME_ABI_VERSION}","value":{{"activationOrders":[],"strategyMemory":null}}}}"#);
    }
}
`.trim()

export const zigWasiTacticalStarterSource = `
const Iovec = extern struct { buf: [*]u8, buf_len: usize };
const Ciovec = extern struct { buf: [*]const u8, buf_len: usize };

extern "wasi_snapshot_preview1" fn fd_read(u32, *const Iovec, usize, *usize) u16;
extern "wasi_snapshot_preview1" fn fd_write(u32, *const Ciovec, usize, *usize) u16;

const StrategyInput = struct {
    bytes: []const u8,

    fn contains(self: StrategyInput, needle: []const u8) bool {
        return containsBytes(self.bytes, needle);
    }

    fn methodIs(self: StrategyInput, method: []const u8) bool {
        return self.contains(method);
    }

    fn firstActiveSoldierId(self: StrategyInput) ?[]const u8 {
        const soldiers_marker = "\\"mySoldiers\\":[";
        const id_marker = "\\"id\\":\\"";
        const soldiers_start = indexOfBytes(self.bytes, soldiers_marker) orelse return null;
        const soldiers = self.bytes[soldiers_start..];
        const id_start_relative = indexOfBytes(soldiers, id_marker) orelse return null;
        const id_start = id_start_relative + id_marker.len;
        const after_id = soldiers[id_start..];
        const id_end = indexOfBytes(after_id, "\\"") orelse return null;
        return after_id[0..id_end];
    }
};

fn containsBytes(haystack: []const u8, needle: []const u8) bool {
    return indexOfBytes(haystack, needle) != null;
}

fn indexOfBytes(haystack: []const u8, needle: []const u8) ?usize {
    if (needle.len == 0) return 0;
    if (haystack.len < needle.len) return null;
    var index: usize = 0;
    while (index <= haystack.len - needle.len) : (index += 1) {
        var matched = true;
        var offset: usize = 0;
        while (offset < needle.len) : (offset += 1) {
            if (haystack[index + offset] != needle[offset]) {
                matched = false;
                break;
            }
        }
        if (matched) return index;
    }
    return null;
}

fn writeAll(bytes: []const u8) void {
    var written: usize = 0;
    var iov = Ciovec{ .buf = bytes.ptr, .buf_len = bytes.len };
    _ = fd_write(1, &iov, 1, &written);
}

fn writeSoldierAction(action_json: []const u8) void {
    writeAll("{\\"ok\\":true,\\"abiVersion\\":\\"${STRATEGY_RUNTIME_ABI_VERSION}\\",\\"value\\":{\\"action\\":");
    writeAll(action_json);
    writeAll(",\\"soldierMemory\\":null}}\\n");
}

fn writeEmptyActivations() void {
    writeAll("{\\"ok\\":true,\\"abiVersion\\":\\"${STRATEGY_RUNTIME_ABI_VERSION}\\",\\"value\\":{\\"activationOrders\\":[],\\"strategyMemory\\":null}}\\n");
}

fn writeActivation(soldier_id: []const u8) void {
    writeAll("{\\"ok\\":true,\\"abiVersion\\":\\"${STRATEGY_RUNTIME_ABI_VERSION}\\",\\"value\\":{\\"activationOrders\\":[{\\"soldierId\\":\\"");
    writeAll(soldier_id);
    writeAll("\\",\\"objective\\":{\\"stance\\":\\"stone\\"}}],\\"strategyMemory\\":null}}\\n");
}

export fn _start() void {
    var input_buf: [16384]u8 = undefined;
    var iov = Iovec{ .buf = &input_buf, .buf_len = input_buf.len };
    var nread: usize = 0;
    _ = fd_read(0, &iov, 1, &nread);
    const input = StrategyInput{ .bytes = input_buf[0..nread] };
    if (input.methodIs("\\"methodName\\":\\"soldierBrain\\"")) {
        writeSoldierAction("{\\"type\\":\\"TURN_TO_STONE\\"}");
    } else if (input.firstActiveSoldierId()) |soldier_id| {
        writeActivation(soldier_id);
    } else {
        writeEmptyActivations();
    }
}
`.trim()

const cautiousOpponentRevision = buildStrategyRevision({
  source: cautiousSource,
  strategyId: "strategy:cautious",
  metadata: { createdBy: WORKSHOP_USER_ID, label: "Cautious" },
})

const recklessOpponentRevision = buildStrategyRevision({
  source: recklessSource,
  strategyId: "strategy:reckless",
  metadata: { createdBy: WORKSHOP_USER_ID, label: "Reckless" },
})

export const WORKSHOP_OPPONENTS = [
  {
    id: "opponent:cautious",
    label: "Cautious",
    strategyId: "strategy:cautious" as StrategyId,
    playerId: "player:opponent:cautious" as PlayerId,
    revisionId: cautiousOpponentRevision.id,
  },
  {
    id: "opponent:reckless",
    label: "Reckless",
    strategyId: "strategy:reckless" as StrategyId,
    playerId: "player:opponent:reckless" as PlayerId,
    revisionId: recklessOpponentRevision.id,
  },
] as const

// Solo opponents share their exact editable source with the local templates.
// The versioned series and all historical entrants retain the seed revisions.
const soloRevisions = WORKSHOP_OPPONENTS.map((opponent) =>
  buildStrategyRevision({
    strategyId: opponent.strategyId,
    source: trainedStrategy(
      opponent.id === "opponent:cautious" ? "cautious" : "reckless",
    ),
    metadata: { createdBy: WORKSHOP_USER_ID, label: opponent.label },
  }),
)

export function soloOpponentRevision(
  id: WorkshopOpponentSummary["id"],
  contract: LocalOrderContract,
  visibility: LocalVisibility,
) {
  const strategyId = WORKSHOP_OPPONENTS.find((o) => o.id === id)?.strategyId
  const revision = soloRevisions.find((r) => r.strategyId === strategyId)
  if (!revision?.validation.valid)
    throw new WorkshopInputError("Invalid solo opponent.")
  return {
    ...revision,
    id: revision.id.replace(
      "strategy-revision:",
      "strategy-revision:" + localRevisionModifiers(contract, visibility),
    ) as StrategyRevisionId,
  }
}

export interface WorkshopRevisionSummary {
  id: StrategyRevisionId
  strategyId: StrategyId
  label?: string | undefined
  notes?: string | undefined
  createdBy?: string | undefined
  sourceHash: string
  sourceBytes: number
  sourceFormat: StrategyArtifactSourceFormat
  valid: boolean
  validation: StrategyRevisionValidationReport
  metadata: StrategyRevision["metadata"]
  runtimeSemantics: StrategyRuntimeProductSemantics
  createdAt: string
  usedInMatches: number
}

export interface WorkshopPresetSummary {
  id: MatchSetPresetId
  label: string
  matchCount: number
  arenaVariantIds: string[]
  seeds: string[]
  mirrorSides: boolean
}

export const publicWorkshopRevisionMetadata = (
  metadata: StrategyRevision["metadata"],
): StrategyRevision["metadata"] => {
  const redactSourceArtifact =
    metadata.sourceArtifact === undefined
      ? {}
      : (() => {
          const {
            bytesBase64: _bytesBase64,
            sourceIdentity: _sourceIdentity,
            ...sourceArtifact
          } = metadata.sourceArtifact
          return { sourceArtifact }
        })()
  const redactCompiledArtifact =
    metadata.compiledArtifact === undefined
      ? {}
      : (() => {
          const {
            bytesBase64: _bytesBase64,
            sourceIdentity: _sourceIdentity,
            ...compiledArtifact
          } = metadata.compiledArtifact
          return { compiledArtifact }
        })()
  return {
    ...metadata,
    ...redactSourceArtifact,
    ...redactCompiledArtifact,
  }
}

export interface WorkshopOpponentSummary {
  id: (typeof WORKSHOP_OPPONENTS)[number]["id"]
  label: string
  revisionId: StrategyRevisionId
}

export interface WorkshopTemplateSummary {
  structuredSource?: string
  id:
    | "template:cautious"
    | "template:reckless"
    | "template:sentinel"
    | "template:python-tactical"
    | "template:rust-wasi-tactical"
    | "template:zig-wasi-tactical"
  label: string
  sourceFormat: StrategyArtifactSourceFormat
  experimental?: boolean | undefined
  countedPlayEligible?: boolean | undefined
  source: string
  validation: StrategyRevisionValidationReport
}

interface WorkshopSampleBase {
  id: `sample:${string}`
  label: string
  description: string
  categories: string[]
  sourceFormat?: StrategyArtifactSourceFormat | undefined
  source: string
  validation: StrategyRevisionValidationReport
}

export type WorkshopSampleSummary =
  | (WorkshopSampleBase & {
      sampleKind: "starter"
      expectedValidationCode?: undefined
      expectedRuntimeViolationType?: undefined
    })
  | (WorkshopSampleBase & {
      sampleKind: "failure-mode"
      expectedValidationCode?: StrategyRevisionValidationCode | undefined
      expectedRuntimeViolationType?: RuntimeViolationType | undefined
    })

export interface WorkshopTestSummary {
  matchSetId: MatchSetId
  status: MatchSetStatus
  matchCount: number
  matchIds?: MatchId[] | undefined
  matches: MatchSetMatchSummary[]
  scoring: MatchSetScore
}

export interface WorkshopSnapshot {
  soldierTraining?: string
  templateSource: string
  templateValidation: StrategyRevisionValidationReport
  revisions: WorkshopRevisionSummary[]
  presets: WorkshopPresetSummary[]
  opponents: WorkshopOpponentSummary[]
  templates: WorkshopTemplateSummary[]
  starters: StarterStrategySummary[]
  advancedStrategies: AdvancedStrategySummary[]
  samples: WorkshopSampleSummary[]
}

const presetLabels: Record<MatchSetPresetId, string> = {
  "smoke-v1": "Smoke",
  "standard-v1": "Standard",
  "stress-v1": "Stress",
}

export const LIST_WORKSHOP_REVISIONS_SQL = `
  select
    sr.id,
    sr.strategy_id,
    case when sr.metadata->'tags' ? 'local-practice' then '' else sr.source end as source,
    sr.source_hash,
    sr.source_bytes,
    sr.runtime,
    sr.engine_compatibility,
    sr.validation,
    case when sr.metadata->'tags' ? 'local-practice' then
      sr.metadata #- '{sourceArtifact,bytesBase64}' #- '{compiledArtifact,bytesBase64}'
      else sr.metadata end as metadata,
    sr.created_at,
    (
      select count(*)::integer
      from matches m
      where m.bottom_strategy_revision_id = sr.id
         or m.top_strategy_revision_id = sr.id
    ) as used_in_matches
  from strategy_revisions sr
  join strategies s on s.id = sr.strategy_id
  where sr.strategy_id = $1 and s.owner_user_id = $2
  order by sr.created_at desc, sr.id desc
`

export const listWorkshopPresets = (): WorkshopPresetSummary[] =>
  (["smoke-v1", "standard-v1", "stress-v1"] as const).map((presetId) => {
    const preset = getMatchSetPresetV117(presetId)
    return {
      id: preset.id,
      label: presetLabels[preset.id],
      matchCount:
        preset.arenaVariantIds.length *
        preset.seeds.length *
        (preset.mirrorSides ? 2 : 1),
      arenaVariantIds: preset.arenaVariantIds,
      seeds: preset.seeds,
      mirrorSides: preset.mirrorSides,
    }
  })

export const listWorkshopOpponents = (): WorkshopOpponentSummary[] =>
  WORKSHOP_OPPONENTS.map((opponent) => ({
    id: opponent.id,
    label: opponent.label,
    revisionId: opponent.revisionId,
  }))

export const listWorkshopTemplates = (): WorkshopTemplateSummary[] => [
  {
    id: "template:cautious",
    label: "Cautious",
    sourceFormat: "typescript",
    source: cautiousSource,
    validation: validateStrategySource(cautiousSource),
  },
  {
    id: "template:reckless",
    label: "Reckless",
    sourceFormat: "typescript",
    source: recklessSource,
    validation: validateStrategySource(recklessSource),
  },
  {
    id: "template:sentinel",
    label: "Sentinel",
    sourceFormat: "typescript",
    source: sentinelSource,
    validation: validateStrategySource(sentinelSource),
  },
  {
    id: "template:python-tactical",
    label: "Python tactical starter",
    sourceFormat: "python",
    experimental: false,
    countedPlayEligible: false,
    source: pythonTacticalStarterSource,
    validation: validatePythonStrategySource(pythonTacticalStarterSource),
  },
  {
    id: "template:rust-wasi-tactical",
    label: "Rust WASI tactical starter",
    sourceFormat: "rust",
    experimental: false,
    countedPlayEligible: false,
    source: rustWasiTacticalStarterSource,
    validation: validateWorkshopSource(rustWasiTacticalStarterSource, "rust"),
  },
  {
    id: "template:zig-wasi-tactical",
    label: "Zig WASI tactical starter",
    sourceFormat: "zig",
    experimental: false,
    countedPlayEligible: false,
    source: zigWasiTacticalStarterSource,
    validation: validateWorkshopSource(zigWasiTacticalStarterSource, "zig"),
  },
]

export const listPracticeTemplates = (): WorkshopTemplateSummary[] =>
  listWorkshopTemplates().map((template) => {
    const { sourceFormat } = template
    const trained = soloRevisions.find(
      (r) => r.strategyId === template.id.replace("template:", "strategy:"),
    )
    if (trained)
      return {
        ...template,
        source: trained.source,
        validation: trained.validation,
        structuredSource: structuredExamples.typescript,
      }
    const structuredSource =
      structuredExamples[sourceFormat as keyof typeof structuredExamples]
    if (sourceFormat !== "rust" && sourceFormat !== "zig")
      return { ...template, structuredSource }
    const source =
      sourceFormat === "rust" ? practiceRustSource : practiceZigSource
    return {
      ...template,
      structuredSource,
      source,
      validation: validateWorkshopSource(source, sourceFormat),
    }
  })

const basicAdvanceTurnSampleSource = `
export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers
        .filter((soldier) => soldier.status === "ACTIVE")
        .slice(0, input.activationCount)
        .map((soldier) => ({ soldierId: soldier.id, objective: { drill: "advance-turn" } })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    const forward = input.self.facing ?? "UP"
    return {
      action: input.cycleIndex === 0
        ? { type: "MOVE", direction: forward }
        : { type: "TURN", direction: forward },
      soldierMemory: input.soldierMemory
    }
  }
}
`.trim()

const pushSetupSampleSource = `
const directionPriority = ["UP", "RIGHT", "DOWN", "LEFT"]

const firstVisibleEnemyDirection = (grid) => {
  const target = grid.cells.find((cell) => cell.contents === "ENEMY_ACTIVE")
  if (!target) return "UP"
  if (target.dy < 0) return "UP"
  if (target.dx > 0) return "RIGHT"
  if (target.dy > 0) return "DOWN"
  if (target.dx < 0) return "LEFT"
  return directionPriority[0]
}

export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers
        .filter((soldier) => soldier.status === "ACTIVE")
        .slice(0, input.activationCount)
        .map((soldier) => ({ soldierId: soldier.id, objective: { drill: "push-setup" } })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    const direction = firstVisibleEnemyDirection(input.awarenessGrid)
    return {
      action: input.cycleIndex === 0
        ? { type: "TURN", direction }
        : { type: "MOVE", direction },
      soldierMemory: input.soldierMemory
    }
  }
}
`.trim()

const backstabSetupSampleSource = `
const behindDirection = (self) =>
  self.lastSuccessfulMoveDirection ?? self.facing ?? "UP"

export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers
        .filter((soldier) => soldier.status === "ACTIVE")
        .slice(0, input.activationCount)
        .map((soldier) => ({
          soldierId: soldier.id,
          objective: { drill: "backstab-setup", lastMove: soldier.lastSuccessfulMoveDirection }
        })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    const direction = behindDirection(input.self)
    return {
      action: input.cycleIndex === 0
        ? { type: "TURN", direction }
        : { type: "MOVE", direction },
      soldierMemory: input.soldierMemory
    }
  }
}
`.trim()

const stoningBlockingSampleSource = `
const hasAdjacentEnemy = (grid) =>
  grid.cells.some((cell) =>
    cell.contents === "ENEMY_ACTIVE" &&
    ((cell.dx === 0 && (cell.dy === -1 || cell.dy === 1)) ||
      (cell.dy === 0 && (cell.dx === -1 || cell.dx === 1)))
  )

export default {
  selectActivations(input) {
    return {
      activationOrders: input.mySoldiers
        .filter((soldier) => soldier.status === "ACTIVE")
        .slice(0, input.activationCount)
        .map((soldier) => ({ soldierId: soldier.id, objective: { drill: "stone-block" } })),
      strategyMemory: input.strategyMemory
    }
  },
  soldierBrain(input) {
    return {
      action: hasAdjacentEnemy(input.awarenessGrid)
        ? { type: "TURN_TO_STONE" }
        : { type: "TURN", direction: input.self.facing ?? "UP" },
      soldierMemory: input.soldierMemory
    }
  }
}
`.trim()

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
`.trim()

const invalidOutputSampleSource = `
export default {
  selectActivations() {
    return { activationOrders: "everyone", strategyMemory: {} }
  },
  soldierBrain() {
    return { action: { type: "DANCE" }, soldierMemory: {} }
  }
}
`.trim()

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
`.trim()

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
`.trim()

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
`.trim()

const pythonScreenAndStoneSampleSource = `
def select_activations(input):
    active = [soldier for soldier in input["mySoldiers"] if soldier["status"] == "ACTIVE"]
    orders = []
    for soldier in active[: input["activationCount"]]:
        orders.append({"soldierId": soldier["id"], "objective": {"role": "screen"}})
    return {"activationOrders": orders, "strategyMemory": input["strategyMemory"]}


def soldier_brain(input):
    adjacent_enemy = False
    for cell in input["awarenessGrid"]["cells"]:
        if cell["contents"] == "ENEMY_ACTIVE":
            if (cell["dx"] == 0 and (cell["dy"] == -1 or cell["dy"] == 1)) or (
                cell["dy"] == 0 and (cell["dx"] == -1 or cell["dx"] == 1)
            ):
                adjacent_enemy = True
    if adjacent_enemy:
        action = {"type": "TURN_TO_STONE"}
    else:
        action = {"type": "TURN", "direction": input["self"]["facing"] or "UP"}
    return {"action": action, "soldierMemory": input["soldierMemory"]}
`.trim()

const pythonPushPressureSampleSource = `
def direction_to_enemy(cell, fallback):
    if cell["dy"] < 0:
        return "UP"
    if cell["dy"] > 0:
        return "DOWN"
    if cell["dx"] > 0:
        return "RIGHT"
    if cell["dx"] < 0:
        return "LEFT"
    return fallback


def select_activations(input):
    active = [soldier for soldier in input["mySoldiers"] if soldier["status"] == "ACTIVE"]
    orders = []
    for soldier in active[: input["activationCount"]]:
        orders.append({"soldierId": soldier["id"], "objective": {"role": "pressure"}})
    return {"activationOrders": orders, "strategyMemory": input["strategyMemory"]}


def soldier_brain(input):
    direction = input["self"]["facing"] or "UP"
    for cell in input["awarenessGrid"]["cells"]:
        if cell["contents"] == "ENEMY_ACTIVE":
            direction = direction_to_enemy(cell, direction)
            break
    if input["cycleIndex"] == 0:
        action = {"type": "TURN", "direction": direction}
    else:
        action = {"type": "MOVE", "direction": direction}
    return {"action": action, "soldierMemory": input["soldierMemory"]}
`.trim()

const pythonBackstabLaneSampleSource = `
def select_activations(input):
    active = [soldier for soldier in input["mySoldiers"] if soldier["status"] == "ACTIVE"]
    ordered = []
    for soldier in active:
        if soldier["lastSuccessfulMoveDirection"]:
            ordered.append(soldier)
    for soldier in active:
        if not soldier["lastSuccessfulMoveDirection"]:
            ordered.append(soldier)
    return {
        "activationOrders": [
            {"soldierId": soldier["id"], "objective": {"role": "lane", "lastMove": soldier["lastSuccessfulMoveDirection"]}}
            for soldier in ordered[: input["activationCount"]]
        ],
        "strategyMemory": input["strategyMemory"],
    }


def soldier_brain(input):
    direction = input["self"]["lastSuccessfulMoveDirection"] or input["self"]["facing"] or "UP"
    if input["cycleIndex"] == 0:
        action = {"type": "TURN", "direction": direction}
    else:
        action = {"type": "MOVE", "direction": direction}
    return {"action": action, "soldierMemory": input["soldierMemory"]}
`.trim()

const sample = <T extends Omit<WorkshopSampleSummary, "validation">>(
  input: T,
): T & { validation: StrategyRevisionValidationReport } => ({
  ...input,
  validation:
    input.sourceFormat === "python"
      ? validatePythonStrategySource(input.source)
      : input.sourceFormat === "rust" || input.sourceFormat === "zig"
        ? validateWorkshopSource(input.source, input.sourceFormat)
        : validateStrategySource(input.source),
})

export const listWorkshopSamples = (): WorkshopSampleSummary[] => [
  sample({
    id: "sample:basic-advance-turn",
    label: "Basic advance and turn",
    sampleKind: "starter",
    description:
      "Advance when clear, otherwise turn to keep facing useful space.",
    categories: ["Movement"],
    source: basicAdvanceTurnSampleSource,
  }),
  sample({
    id: "sample:push-setup",
    label: "Push setup",
    sampleKind: "starter",
    description: "Demonstrates positioning for Push resolution.",
    categories: ["Push"],
    source: pushSetupSampleSource,
  }),
  sample({
    id: "sample:backstab-setup",
    label: "Backstab setup",
    sampleKind: "starter",
    description: "Shows facing and adjacency needed for Backstab.",
    categories: ["Backstab"],
    source: backstabSetupSampleSource,
  }),
  sample({
    id: "sample:stoning-blocking",
    label: "Stone and blocking",
    sampleKind: "starter",
    description: "Uses STONE to create blocking pressure.",
    categories: ["Stone"],
    source: stoningBlockingSampleSource,
  }),
  sample({
    id: "sample:python-screen-and-stone",
    label: "Python screen and stone",
    sampleKind: "starter",
    description:
      "A constrained Python provider screen that stones adjacent pressure.",
    categories: ["Python", "Stone"],
    sourceFormat: "python",
    source: pythonScreenAndStoneSampleSource,
  }),
  sample({
    id: "sample:python-push-pressure",
    label: "Python push pressure",
    sampleKind: "starter",
    description: "Faces visible threats, then advances to set up Push lanes.",
    categories: ["Python", "Push"],
    sourceFormat: "python",
    source: pythonPushPressureSampleSource,
  }),
  sample({
    id: "sample:python-backstab-lane",
    label: "Python backstab lane",
    sampleKind: "starter",
    description: "Prioritizes movers and keeps lane direction stable.",
    categories: ["Python", "Backstab"],
    sourceFormat: "python",
    source: pythonBackstabLaneSampleSource,
  }),
  sample({
    id: "sample:rust-wasi-stone",
    label: "Rust WASI stone",
    sampleKind: "starter",
    description:
      "A safe Rust WASI sample using the counted provider stdin/stdout JSON envelope.",
    categories: ["Rust", "WASM/WASI"],
    sourceFormat: "rust",
    source: rustWasiTacticalStarterSource,
  }),
  sample({
    id: "sample:zig-wasi-stone",
    label: "Zig WASI stone",
    sampleKind: "starter",
    description:
      "A safe no-std Zig WASI helper sample for the counted provider Preview 1 JSON envelope.",
    categories: ["Zig", "WASM/WASI"],
    sourceFormat: "zig",
    source: zigWasiTacticalStarterSource,
  }),
  sample({
    id: "sample:failure-forbidden-clock",
    label: "Failure: forbidden clock",
    sampleKind: "failure-mode",
    description: "Demonstrates that Strategy source cannot read system time.",
    categories: ["Runtime violation"],
    source: forbiddenClockSampleSource,
    expectedValidationCode: "FORBIDDEN_PATTERN",
  }),
  sample({
    id: "sample:failure-runtime-timeout",
    label: "Failure: runtime timeout",
    sampleKind: "failure-mode",
    description: "Demonstrates a Strategy that exceeds the runtime limit.",
    categories: ["Runtime violation"],
    source: runtimeTimeoutSampleSource,
    expectedRuntimeViolationType: "TIMEOUT",
  }),
  sample({
    id: "sample:failure-invalid-output",
    label: "Failure: invalid output",
    sampleKind: "failure-mode",
    description:
      "Demonstrates runtime rejection of invalid Strategy API output.",
    categories: ["Invalid output"],
    source: invalidOutputSampleSource,
    expectedRuntimeViolationType: "INVALID_OUTPUT",
  }),
  sample({
    id: "sample:failure-thrown-exception",
    label: "Failure: thrown exception",
    sampleKind: "failure-mode",
    description:
      "Demonstrates a SoldierBrain exception becoming a runtime violation.",
    categories: ["Runtime violation"],
    source: thrownExceptionSampleSource,
    expectedRuntimeViolationType: "THROWN_EXCEPTION",
  }),
  sample({
    id: "sample:failure-do-nothing",
    label: "Failure: do nothing",
    sampleKind: "failure-mode",
    description: "Selects no useful Activations so Soldiers remain idle.",
    categories: ["Do nothing"],
    source: doNothingSampleSource,
  }),
]

export const validateWorkshopSource = (
  source: string,
  sourceFormat: StrategyArtifactSourceFormat = "typescript",
): StrategyRevisionValidationReport => {
  if (sourceFormat === "python") {
    return validatePythonStrategySource(source)
  }
  if (sourceFormat === "rust" || sourceFormat === "zig") {
    const sourceBytes = new TextEncoder().encode(source).length
    const sourceHash = createHash("sha256").update(source).digest("hex")
    const label = sourceFormat === "zig" ? "Zig" : "Rust"
    const entrypointOk =
      sourceFormat === "zig"
        ? source.includes("_start")
        : source.includes("fn main")
    const valid =
      source.length > 0 &&
      entrypointOk &&
      !(sourceFormat === "zig" && source.includes('@import("std")')) &&
      !source.includes("include_str!") &&
      !source.includes("include_bytes!")
    return {
      valid,
      errors: valid
        ? []
        : [
            {
              code: "TRANSPILE_FAILED",
              severity: "error",
              message: `${label} WASM/WASI validation requires the runtime-service compile boundary.`,
            },
          ],
      warnings: [],
      sourceBytes,
      forbiddenPatterns: [],
      sourceHash,
      runtimeVersion: "0.1.0-alpha",
      engineCompatibility: {
        spec: "cowards-rules-v1.4",
        engine: "engine-v1",
      },
    }
  }
  return validateStrategySource(source)
}

export interface WorkshopContractExampleSummary {
  language: "typescript" | "python" | "rust" | "zig"
  sourceFormat: "typescript" | "python" | "rust" | "zig"
  source: string
  validation: StrategyRevisionValidationReport
}

export type WorkshopContractExampleSelection =
  | typeof CURRENT_WORKSHOP_CONTRACT_GENERATED.selection
  | Readonly<{
      status: "inactive-candidate" | "historical"
      semanticAuthorityKey: "runtime-v1.17" | "runtime-v1.19"
      workshopContractVersion:
        | "workshop-contract-v1.17"
        | "workshop-contract-v1.19"
      runtimeAbiVersion:
        | "strategy-runtime-abi-v1.17"
        | "strategy-runtime-abi-v1.19"
      activationOwner: "Phase-260-Plan-14"
      workshopContractRoot: string
      exampleSourceSha256: Readonly<
        Record<"typescript" | "python" | "rust" | "zig", string>
      >
      validationContract: string
    }>

export interface WorkshopContractExampleSet {
  selection: WorkshopContractExampleSelection
  examples: WorkshopContractExampleSummary[]
}

const sourceSha256 = (source: string): `sha256:${string}` =>
  `sha256:${createHash("sha256").update(source).digest("hex")}`

const v117WorkshopContractExamples = (): WorkshopContractExampleSummary[] => [
  {
    language: "typescript",
    sourceFormat: "typescript",
    source: workshopTemplateSource,
    validation: validateWorkshopSource(workshopTemplateSource, "typescript"),
  },
  {
    language: "python",
    sourceFormat: "python",
    source: pythonTacticalStarterSource,
    validation: validateWorkshopSource(pythonTacticalStarterSource, "python"),
  },
  {
    language: "rust",
    sourceFormat: "rust",
    source: rustWasiTacticalStarterSource,
    validation: validateWorkshopSource(rustWasiTacticalStarterSource, "rust"),
  },
  {
    language: "zig",
    sourceFormat: "zig",
    source: zigWasiTacticalStarterSource,
    validation: validateWorkshopSource(zigWasiTacticalStarterSource, "zig"),
  },
]

const v119WorkshopContractExamples = (): WorkshopContractExampleSummary[] => {
  const verified = verifyWorkshopContractV119CandidatePin(
    WORKSHOP_CONTRACT_V1_19_CANDIDATE,
    WORKSHOP_CONTRACT_V1_19_CANDIDATE_PIN,
  )
  if (!verified.ok) {
    throw new Error(`Workshop candidate pin failed: ${verified.code}`)
  }
  return WORKSHOP_CONTRACT_V1_19_CANDIDATE.examples.map((example) => ({
    language: example.language,
    sourceFormat: example.sourceFormat,
    source: example.source,
    validation: validateWorkshopSource(example.source, example.sourceFormat),
  }))
}

const workshopExamplesForSelection = (
  selection: Pick<WorkshopContractExampleSelection, "runtimeAbiVersion">,
): WorkshopContractExampleSummary[] =>
  selection.runtimeAbiVersion === "strategy-runtime-abi-v1.19"
    ? v119WorkshopContractExamples()
    : v117WorkshopContractExamples()

const assertCurrentWorkshopContractPin = (
  selection: Pick<
    typeof CURRENT_WORKSHOP_CONTRACT_GENERATED.selection,
    "exampleSourceSha256"
  >,
  examples: readonly WorkshopContractExampleSummary[],
): void => {
  const actual = Object.fromEntries(
    examples.map((example) => [example.language, sourceSha256(example.source)]),
  )
  if (
    JSON.stringify(actual) !== JSON.stringify(selection.exampleSourceSha256)
  ) {
    throw new Error("Generated current Workshop contract pin is stale.")
  }
}

const isExactWorkshopContractSelector = (
  value: unknown,
): value is Readonly<{
  workshopContractVersion: string
  runtimeAbiVersion: string
}> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const keys = Object.keys(value).sort()
  return (
    keys.length === 2 &&
    keys[0] === "runtimeAbiVersion" &&
    keys[1] === "workshopContractVersion"
  )
}

export const listWorkshopContractExamples = (
  selector?: unknown,
): WorkshopContractExampleSet => {
  if (selector === undefined) {
    const selection = CURRENT_WORKSHOP_CONTRACT_GENERATED.selection
    const examples = workshopExamplesForSelection(selection)
    assertCurrentWorkshopContractPin(selection, examples)
    return {
      selection,
      examples,
    }
  }
  if (!isExactWorkshopContractSelector(selector)) {
    throw new WorkshopInputError(
      "An exact Workshop contract selector is required.",
    )
  }

  if (
    selector.workshopContractVersion ===
      CURRENT_WORKSHOP_CONTRACT_GENERATED.selection.workshopContractVersion &&
    selector.runtimeAbiVersion ===
      CURRENT_WORKSHOP_CONTRACT_GENERATED.selection.runtimeAbiVersion
  ) {
    const selection = CURRENT_WORKSHOP_CONTRACT_GENERATED.selection
    const examples = workshopExamplesForSelection(selection)
    assertCurrentWorkshopContractPin(selection, examples)
    return {
      selection,
      examples,
    }
  }

  if (
    selector.workshopContractVersion === "workshop-contract-v1.19" &&
    selector.runtimeAbiVersion === "strategy-runtime-abi-v1.19"
  ) {
    const pin = WORKSHOP_CONTRACT_SELECTION_REGISTRY["runtime-v1.19"]
    return {
      selection: {
        status: "inactive-candidate",
        ...pin,
      },
      examples: v119WorkshopContractExamples(),
    }
  }

  if (
    selector.workshopContractVersion === "workshop-contract-v1.17" &&
    selector.runtimeAbiVersion === "strategy-runtime-abi-v1.17"
  ) {
    const pin = WORKSHOP_CONTRACT_SELECTION_REGISTRY["runtime-v1.17"]
    const examples = v117WorkshopContractExamples()
    assertCurrentWorkshopContractPin(pin, examples)
    return {
      selection: { status: "historical", ...pin },
      examples,
    }
  }

  throw new WorkshopInputError(
    "An exact Workshop contract selector is required.",
  )
}

export const ensureWorkshopSeed = async (pool: Pool): Promise<void> => {
  const seed = createDevelopmentSeedData()
  await withTransaction(pool, async (client) => {
    const repositories = createRepositories(client)

    for (const user of seed.users) {
      await repositories.upsertUser(user)
    }
    await repositories.upsertStrategy({
      id: WORKSHOP_STRATEGY_ID,
      ownerUserId: WORKSHOP_USER_ID,
      name: "Workshop Strategy",
    })
    for (const strategy of seed.strategies) {
      await repositories.upsertStrategy(strategy)
    }
    for (const revision of seed.revisions) {
      await repositories.insertStrategyRevision(revision)
    }
    for (const arena of seed.arenas) {
      await repositories.upsertArenaVariant(arena)
    }
  })
}

const assertWorkshopDatabaseSemanticAuthority = async (
  pool: Pool,
): Promise<void> => {
  const expected =
    String(CURRENT_SEMANTIC_AUTHORITY_KEY) === "runtime-v1.19"
      ? // Local practice uses the installed Workshop ABI only. Its separate
        // uncounted queue carries the Match rules version on every new row.
        localWorkshopEnabled()
        ? {
            selection: REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION,
            root: REVIEWED_V1_19_SEMANTIC_AUTHORITY_SELECTION_ROOT,
          }
        : {
            selection: V4_SEMANTIC_AUTHORITY_SELECTION,
            root: V4_SEMANTIC_AUTHORITY_SELECTION_ROOT,
          }
      : {
          selection: ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION,
          root: ACTIVE_V1_17_SEMANTIC_AUTHORITY_SELECTION_ROOT,
        }
  const head = await readSemanticAuthoritySelectionHead(pool)
  const active = assertCountedSemanticAuthoritySelection(
    head,
    expected.selection,
    expected.root,
  )
  const workshopSelection = CURRENT_WORKSHOP_CONTRACT_GENERATED.selection
  if (
    active.workshopContractVersion !==
      workshopSelection.workshopContractVersion ||
    active.workshopContractRoot !== workshopSelection.workshopContractRoot
  ) {
    throw new WorkshopInputError(
      "Workshop contract does not match active semantic authority.",
    )
  }
}

export const listWorkshopRevisions = async (
  pool: Pool,
  owner: string = WORKSHOP_USER_ID,
): Promise<WorkshopRevisionSummary[]> => {
  await ensureWorkshopSeed(pool)
  const result = await pool.query<{
    id: StrategyRevisionId
    strategy_id: StrategyId
    source: string
    source_hash: string
    source_bytes: number
    runtime: StrategyRevision["runtime"]
    engine_compatibility: StrategyRevision["engineCompatibility"]
    validation: StrategyRevisionValidationReport
    metadata: StrategyRevision["metadata"]
    created_at: Date
    used_in_matches: number
  }>(LIST_WORKSHOP_REVISIONS_SQL, [workshopStrategyId(owner), owner])

  return result.rows.map((row) => ({
    id: row.id,
    strategyId: row.strategy_id,
    label: row.metadata.label,
    notes: row.metadata.notes,
    createdBy: row.metadata.createdBy,
    sourceHash: row.source_hash,
    sourceBytes: row.source_bytes,
    sourceFormat:
      getSupportedStrategyLanguageRecord(row.runtime.language.id)
        ?.sourceFormat ?? "typescript",
    valid: row.validation.valid,
    validation: row.validation,
    metadata: publicWorkshopRevisionMetadata(row.metadata),
    runtimeSemantics: workshopRuntimeSemantics({
      id: row.id,
      strategyId: row.strategy_id,
      source: row.source,
      runtime: row.runtime,
      engineCompatibility: row.engine_compatibility,
      validation: row.validation,
      metadata: row.metadata,
      sourceHash: row.source_hash,
      sourceBytes: row.source_bytes,
    }),
    createdAt: row.created_at.toISOString(),
    usedInMatches: row.used_in_matches,
  }))
}

export const workshopRuntimeSemantics = (
  revision: StrategyRevision,
): StrategyRuntimeProductSemantics => {
  const semantics = describeStrategyRuntimeProductSemantics(revision.runtime)
  const language = getSupportedStrategyLanguageRecord(
    revision.runtime.language.id,
  )
  if (revision.metadata.tags?.includes("local-practice")) {
    return {
      ...semantics,
      countedPlayEligible: false,
      countedPlayLabel: "Not counted",
      countedPlayReason: "Local practice results do not affect rankings.",
    }
  }
  if (!revision.validation.valid) {
    return {
      ...semantics,
      countedPlayEligible: false,
      countedPlayLabel: "Not counted",
      countedPlayReason: "Invalid Strategy Revision cannot enter counted play.",
    }
  }
  if (currentRuntimeUsesV117()) {
    if (StrategyRevisionV117Schema.safeParse(revision).success) {
      return semantics
    }
    return {
      ...semantics,
      countedPlayEligible: false,
      countedPlayLabel: "Not counted",
      countedPlayReason: `${language?.label ?? "Strategy"} counted play requires exact current runtime-service revision provenance.`,
    }
  }
  if (language?.runtimeTarget === "runtime-python") {
    return pythonProviderValidationMatches(revision.metadata, {
      sourceHash: revision.sourceHash,
      sourceBytes: revision.sourceBytes,
    })
      ? semantics
      : {
          ...semantics,
          countedPlayEligible: false,
          countedPlayLabel: "Not counted",
          countedPlayReason:
            "Python counted play requires provider-validated revision provenance.",
        }
  }
  if (language?.runtimeTarget === "runtime-wasm-wasi") {
    const artifact = revision.metadata.compiledArtifact
    const providerId =
      revision.runtime.language.id === "zig"
        ? "strategy-language-provider-zig-wasi"
        : "strategy-language-provider-rust-wasi"
    return artifact !== undefined &&
      rustProviderValidationMatches(revision.metadata, {
        providerId,
        sourceHash: revision.sourceHash,
        sourceBytes: revision.sourceBytes,
        artifactHash: artifact.hash,
        artifactBytes: artifact.bytes,
      })
      ? semantics
      : {
          ...semantics,
          countedPlayEligible: false,
          countedPlayLabel: "Not counted",
          countedPlayReason: `${language.label} counted play requires provider-validated artifact provenance.`,
        }
  }
  return semantics
}

export const insertWorkshopRevision = async (
  pool: Pool,
  revision: StrategyRevision,
  owner: string = WORKSHOP_USER_ID,
): Promise<StrategyRevision> => {
  if (revision.strategyId !== workshopStrategyId(owner)) {
    throw new Error("Workshop revisions must use the Workshop strategy id")
  }
  await assertWorkshopDatabaseSemanticAuthority(pool)
  await ensureWorkshopSeed(pool)
  const identity = buildSourceIdentityV2PersistenceRecord(revision.source)
  if (localWorkshopEnabled()) {
    await withTransaction(pool, async (client) => {
      const repositories = createRepositories(client)
      if (owner !== WORKSHOP_USER_ID) {
        await repositories.upsertStrategy({
          id: workshopStrategyId(owner),
          ownerUserId: owner,
          name: "Workshop Strategy",
        })
        const owned = await client.query(
          "select id from strategies where id = $1 and owner_user_id = $2 for update",
          [workshopStrategyId(owner), owner],
        )
        if (!owned.rowCount)
          throw new WorkshopInputError("Unknown Workshop owner.")
      }
      await repositories.insertStrategyRevision(revision, identity)
      await repositories.lockStrategyRevision(revision.id)
    })
  } else {
    await createRepositories(pool).insertStrategyRevision(revision, identity)
  }
  return revision
}

type CurrentRuntimeServiceWorkshopFormat =
  | "typescript"
  | "python"
  | "rust"
  | "zig"

const currentRuntimeUsesV117 = (): boolean =>
  String(STRATEGY_RUNTIME_ABI_VERSION) ===
  String(STRATEGY_RUNTIME_ABI_VERSION_V1_17)

const createCurrentWorkshopRevisionId = (input: {
  sourceFormat: CurrentRuntimeServiceWorkshopFormat
  sourceHash: string
  sourceBytes: number
  runtime: StrategyRevision["runtime"]
  engineCompatibility: StrategyRevision["engineCompatibility"]
  metadata: StrategyRevision["metadata"]
}): StrategyRevisionId => {
  const artifact =
    input.metadata.sourceArtifact ?? input.metadata.compiledArtifact ?? null
  const identity = JSON.parse(
    JSON.stringify({
      schemaVersion: "workshop-strategy-revision-identity-v1.17",
      sourceFormat: input.sourceFormat,
      sourceHash: input.sourceHash,
      sourceBytes: input.sourceBytes,
      runtime: input.runtime,
      engineCompatibility: input.engineCompatibility,
      artifact:
        artifact === null
          ? null
          : {
              format: artifact.format,
              hash: artifact.hash,
              bytes: artifact.bytes,
              abiVersion: artifact.abiVersion,
              sourceIdentity: artifact.sourceIdentity ?? null,
              toolchain: artifact.toolchain,
              ...(input.metadata.compiledArtifact === undefined
                ? {
                    sourceHash: input.metadata.sourceArtifact?.sourceHash,
                    sourceBytes: input.metadata.sourceArtifact?.sourceBytes,
                  }
                : {
                    sourceHash: input.metadata.compiledArtifact.sourceHash,
                    targetTriple: input.metadata.compiledArtifact.targetTriple,
                    wasiProfile: input.metadata.compiledArtifact.wasiProfile,
                    abiEnvelope: input.metadata.compiledArtifact.abiEnvelope,
                  }),
            },
      providerValidation: input.metadata.providerValidation ?? null,
    }),
  ) as JsonValue
  const encodedIdentity = encodeCanonicalJson(identity, {
    context: "canonical-manifest",
  })
  if (!encodedIdentity.ok) {
    throw new Error("Workshop revision identity is not canonical JSON.")
  }
  const digest = createHash("sha256")
    .update("cowards-game:workshop-strategy-revision:v1.17\0", "utf8")
    .update(encodedIdentity.bytes)
    .digest("hex")
  return `strategy-revision:workshop:${input.sourceFormat}:sha256:${digest}` as StrategyRevisionId
}

const buildCurrentRuntimeServiceWorkshopRevision = (
  input: {
    source: string
    runtime?: StrategyRevision["runtime"] | undefined
    validation?: StrategyRevisionValidationReport | undefined
    engineCompatibility?: StrategyRevision["engineCompatibility"] | undefined
    runtimeServiceValidated?: boolean | undefined
  },
  metadata: StrategyRevision["metadata"],
  sourceFormat: CurrentRuntimeServiceWorkshopFormat,
): StrategyRevision | null => {
  if (
    !currentRuntimeUsesV117() ||
    !input.runtimeServiceValidated ||
    !input.runtime ||
    !input.validation ||
    !input.engineCompatibility ||
    input.runtime.language.id !== sourceFormat
  ) {
    return null
  }
  const sourceHash = createHash("sha256").update(input.source).digest("hex")
  const sourceBytes = new TextEncoder().encode(input.source).length
  const revision: StrategyRevision = {
    id: createCurrentWorkshopRevisionId({
      sourceFormat,
      sourceHash,
      sourceBytes,
      runtime: input.runtime,
      engineCompatibility: input.engineCompatibility,
      metadata,
    }),
    strategyId: WORKSHOP_STRATEGY_ID,
    source: input.source,
    sourceHash,
    sourceBytes,
    runtime: input.runtime,
    engineCompatibility: input.engineCompatibility,
    validation: input.validation,
    metadata,
  }
  const admitted = StrategyRevisionV117Schema.safeParse(revision)
  return admitted.success ? admitted.data : null
}

interface WorkshopRevisionInput {
  callbacks?: CallbackVersion | undefined
  coordinateMode?: CoordinateMode | undefined
  visibility?: LocalVisibility | undefined
  orderContract?: LocalOrderContract | undefined
  source: string
  sourceFormat?: StrategyArtifactSourceFormat | undefined
  runtime?: StrategyRevision["runtime"] | undefined
  validation?: StrategyRevisionValidationReport | undefined
  engineCompatibility?: StrategyRevision["engineCompatibility"] | undefined
  metadata?: StrategyRevision["metadata"] | undefined
  runtimeServiceValidated?: boolean | undefined
  label?: string | undefined
  notes?: string | undefined
}

// The loopback service attests content, never counted eligibility.
function buildPracticeRevision(
  input: WorkshopRevisionInput,
  owner: string,
): StrategyRevision {
  const { source, sourceFormat, runtime, validation, engineCompatibility } =
    input
  const invalid = new WorkshopInputError(
    "Workshop revisions require runtime-service provider validation.",
  )
  if (
    !input.runtimeServiceValidated ||
    !isWorkshopCheckerSourceFormat(sourceFormat)
  )
    throw invalid
  const language = getSupportedStrategyLanguageBySourceFormat(sourceFormat)
  const compiled = sourceFormat === "rust" || sourceFormat === "zig"
  const sourceHash = createHash("sha256").update(source).digest("hex")
  const sourceBytes = Buffer.byteLength(source)
  // Keep equal submissions independent without publishing the source digest
  // via a replay ID. Content checks use the separately persisted hashes.
  const nonce = createHash("sha256").update(randomUUID()).digest("hex")
  const parsed = StrategyRevisionSchema.safeParse({
    id: `strategy-revision:workshop:${sourceFormat}:${localRevisionModifiers(input.orderContract, input.visibility, input.coordinateMode, input.callbacks)}${nonce}`,
    strategyId: workshopStrategyId(owner),
    source,
    sourceHash,
    sourceBytes,
    runtime,
    validation,
    engineCompatibility,
    metadata: {
      ...input.metadata,
      createdBy: owner,
      label: input.label,
      notes: input.notes,
      tags: [
        sourceFormat,
        compiled ? "wasm-wasi" : "artifact-proven",
        "local-practice",
        "provider",
      ],
    },
  })
  if (!parsed.success) throw invalid
  const revision = parsed.data
  const {
    sourceArtifact,
    compiledArtifact,
    providerValidation: proof,
  } = revision.metadata
  const artifact = compiled ? compiledArtifact : sourceArtifact
  const format = compiled
    ? "wasm"
    : sourceFormat === "python"
      ? "python-source-bundle"
      : "transpiled-javascript"
  if (
    !language ||
    revision.runtime.language.id !== sourceFormat ||
    revision.runtime.abiVersion !== STRATEGY_RUNTIME_ABI_VERSION ||
    validateStrategyLanguageProviderRuntimeCompatibility(revision.runtime)
      .length > 0 ||
    !revision.validation.valid ||
    revision.validation.sourceHash !== sourceHash ||
    revision.validation.sourceBytes !== sourceBytes ||
    !artifact?.bytesBase64 ||
    (compiled ? sourceArtifact : compiledArtifact) ||
    artifact.format !== format ||
    artifact.validationStatus !== "valid" ||
    artifact.abiVersion !== STRATEGY_RUNTIME_ABI_VERSION ||
    !artifactBytesMatch({ ...artifact, bytesBase64: artifact.bytesBase64 }) ||
    !proof ||
    proof.providerId !== language.providerId ||
    proof.contractVersion !== STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17 ||
    proof.sourceHash !== sourceHash ||
    proof.sourceBytes !== sourceBytes ||
    proof.artifactHash !== artifact.hash ||
    proof.artifactBytes !== artifact.bytes ||
    !safeEqual(
      proof.proof,
      hashStrategyProviderValidationV117({
        providerId: proof.providerId,
        contractVersion: STRATEGY_PROVIDER_VALIDATION_CONTRACT_V1_17,
        sourceHash,
        sourceBytes,
        artifactHash: artifact.hash,
        artifactBytes: artifact.bytes,
      }),
    )
  )
    throw invalid
  return revision
}

export const buildWorkshopRevision = (
  input: WorkshopRevisionInput,
  owner: string = WORKSHOP_USER_ID,
): StrategyRevision => {
  if (localWorkshopEnabled()) return buildPracticeRevision(input, owner)
  if (input.coordinateMode || input.callbacks)
    throw new WorkshopInputError("Coordinate settings require local practice.")
  if (input.visibility && input.visibility !== "clear-v1")
    throw new WorkshopInputError("Cover requires local practice.")
  if (input.orderContract === "structured-v1")
    throw new WorkshopInputError("Structured orders require local practice.")
  const metadata = {
    createdBy: WORKSHOP_USER_ID,
    ...(input.metadata ?? {}),
    ...(input.label ? { label: input.label } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
    ...(input.sourceFormat === "typescript"
      ? {
          tags: ["typescript", "artifact-proven", "counted", "provider"],
        }
      : input.sourceFormat === "python"
        ? { tags: ["python", "counted", "provider"] }
        : input.sourceFormat === "rust"
          ? { tags: ["rust", "wasm-wasi", "counted", "provider"] }
          : input.sourceFormat === "zig"
            ? { tags: ["zig", "wasm-wasi", "counted", "provider"] }
            : {}),
  }
  if (input.sourceFormat === "typescript") {
    const sourceHash = createHash("sha256").update(input.source).digest("hex")
    const sourceBytes = new TextEncoder().encode(input.source).length
    const artifact = input.metadata?.sourceArtifact
    if (currentRuntimeUsesV117()) {
      const revision = buildCurrentRuntimeServiceWorkshopRevision(
        input,
        metadata,
        "typescript",
      )
      if (revision !== null) return revision
      throw new WorkshopInputError(
        "TypeScript Workshop revisions require runtime-service provider validation.",
      )
    }
    if (
      !input.runtimeServiceValidated ||
      !input.runtime ||
      !input.validation ||
      !input.engineCompatibility ||
      input.runtime.language.id !== "typescript" ||
      input.validation.sourceHash !== sourceHash ||
      input.validation.sourceBytes !== sourceBytes ||
      artifact === undefined ||
      artifact.sourceHash !== sourceHash ||
      artifact.sourceBytes !== sourceBytes ||
      artifact.format !== "transpiled-javascript" ||
      artifact.abiVersion !== STRATEGY_RUNTIME_ABI_VERSION ||
      artifact.validationStatus !== "valid" ||
      !sourceArtifactProviderValidationMatches(input.metadata, {
        providerId: "strategy-language-provider-js-ts",
        sourceHash,
        sourceBytes,
        artifactHash: artifact.hash,
        artifactBytes: artifact.bytes,
        language: "typescript",
      })
    ) {
      throw new WorkshopInputError(
        "TypeScript Workshop revisions require runtime-service provider validation.",
      )
    }
    const revision: StrategyRevision = {
      id: `strategy-revision:workshop:typescript:${sourceHash}` as StrategyRevisionId,
      strategyId: WORKSHOP_STRATEGY_ID,
      source: input.source,
      sourceHash,
      sourceBytes,
      runtime: input.runtime,
      engineCompatibility: input.engineCompatibility,
      validation: input.validation,
      metadata,
    }
    return revision
  }
  if (input.sourceFormat === "python") {
    const sourceHash = createHash("sha256").update(input.source).digest("hex")
    const sourceBytes = new TextEncoder().encode(input.source).length
    if (currentRuntimeUsesV117()) {
      const revision = buildCurrentRuntimeServiceWorkshopRevision(
        input,
        metadata,
        "python",
      )
      if (revision !== null) return revision
      throw new WorkshopInputError(
        "Python Workshop revisions require runtime-service provider validation.",
      )
    }
    if (
      !input.runtimeServiceValidated ||
      !input.runtime ||
      !input.validation ||
      !input.engineCompatibility ||
      input.validation.sourceHash !== sourceHash ||
      input.validation.sourceBytes !== sourceBytes ||
      !sourceArtifactProviderValidationMatches(input.metadata, {
        providerId: "strategy-language-provider-python",
        sourceHash,
        sourceBytes,
        artifactHash: input.metadata?.sourceArtifact?.hash,
        artifactBytes: input.metadata?.sourceArtifact?.bytes,
        language: "python",
      })
    ) {
      throw new WorkshopInputError(
        "Python Workshop revisions require runtime-service provider validation.",
      )
    }
    return {
      id: `strategy-revision:workshop:python:${sourceHash}` as StrategyRevisionId,
      strategyId: WORKSHOP_STRATEGY_ID,
      source: input.source,
      sourceHash,
      sourceBytes,
      runtime: input.runtime,
      engineCompatibility: input.engineCompatibility,
      validation: input.validation,
      metadata,
    }
  }
  if (input.sourceFormat === "rust") {
    const sourceHash = createHash("sha256").update(input.source).digest("hex")
    const sourceBytes = new TextEncoder().encode(input.source).length
    const artifact = input.metadata?.compiledArtifact
    if (currentRuntimeUsesV117()) {
      const revision = buildCurrentRuntimeServiceWorkshopRevision(
        input,
        metadata,
        "rust",
      )
      if (revision !== null) return revision
      throw new WorkshopInputError(
        "Rust Workshop revisions require runtime-service provider validation.",
      )
    }
    if (
      !input.runtimeServiceValidated ||
      !input.runtime ||
      !input.validation ||
      !input.engineCompatibility ||
      input.runtime.language.id !== "rust" ||
      input.runtime.adapter.id !== "runtime-wasm-wasi-wasmtime-preview1" ||
      input.validation.sourceHash !== sourceHash ||
      input.validation.sourceBytes !== sourceBytes ||
      artifact === undefined ||
      artifact.sourceHash !== sourceHash ||
      artifact.targetTriple !== "wasm32-wasip1" ||
      artifact.wasiProfile !== "preview1" ||
      artifact.abiEnvelope !== "stdin-stdout-json" ||
      artifact.abiVersion !== STRATEGY_RUNTIME_ABI_VERSION ||
      artifact.validationStatus !== "valid" ||
      !rustProviderValidationMatches(input.metadata, {
        sourceHash,
        sourceBytes,
        artifactHash: artifact.hash,
        artifactBytes: artifact.bytes,
      })
    ) {
      throw new WorkshopInputError(
        "Rust Workshop revisions require runtime-service provider validation.",
      )
    }
    return {
      id: `strategy-revision:workshop:rust:${sourceHash}` as StrategyRevisionId,
      strategyId: WORKSHOP_STRATEGY_ID,
      source: input.source,
      sourceHash,
      sourceBytes,
      runtime: input.runtime,
      engineCompatibility: input.engineCompatibility,
      validation: input.validation,
      metadata,
    }
  }
  if (input.sourceFormat === "zig") {
    const sourceHash = createHash("sha256").update(input.source).digest("hex")
    const sourceBytes = new TextEncoder().encode(input.source).length
    const artifact = input.metadata?.compiledArtifact
    if (currentRuntimeUsesV117()) {
      const revision = buildCurrentRuntimeServiceWorkshopRevision(
        input,
        metadata,
        "zig",
      )
      if (revision !== null) return revision
      throw new WorkshopInputError(
        "Zig Workshop revisions require runtime-service provider validation.",
      )
    }
    if (
      !input.runtimeServiceValidated ||
      !input.runtime ||
      !input.validation ||
      !input.engineCompatibility ||
      input.runtime.language.id !== "zig" ||
      input.runtime.adapter.id !== "runtime-wasm-wasi-wasmtime-preview1" ||
      input.validation.sourceHash !== sourceHash ||
      input.validation.sourceBytes !== sourceBytes ||
      artifact === undefined ||
      artifact.sourceHash !== sourceHash ||
      artifact.targetTriple !== "wasm32-wasi" ||
      artifact.wasiProfile !== "preview1" ||
      artifact.abiEnvelope !== "stdin-stdout-json" ||
      artifact.abiVersion !== STRATEGY_RUNTIME_ABI_VERSION ||
      artifact.validationStatus !== "valid" ||
      !rustProviderValidationMatches(input.metadata, {
        providerId: "strategy-language-provider-zig-wasi",
        sourceHash,
        sourceBytes,
        artifactHash: artifact.hash,
        artifactBytes: artifact.bytes,
      })
    ) {
      throw new WorkshopInputError(
        "Zig Workshop revisions require runtime-service provider validation.",
      )
    }
    return {
      id: `strategy-revision:workshop:zig:${sourceHash}` as StrategyRevisionId,
      strategyId: WORKSHOP_STRATEGY_ID,
      source: input.source,
      sourceHash,
      sourceBytes,
      runtime: input.runtime,
      engineCompatibility: input.engineCompatibility,
      validation: input.validation,
      metadata,
    }
  }
  return buildStrategyRevision({
    source: input.source,
    strategyId: WORKSHOP_STRATEGY_ID,
    metadata,
  })
}

const pythonProviderValidationMatches = (
  metadata: StrategyRevision["metadata"] | undefined,
  source: { sourceHash: string; sourceBytes: number },
): boolean => {
  return sourceArtifactProviderValidationMatches(metadata, {
    providerId: "strategy-language-provider-python",
    sourceHash: source.sourceHash,
    sourceBytes: source.sourceBytes,
    artifactHash: metadata?.sourceArtifact?.hash,
    artifactBytes: metadata?.sourceArtifact?.bytes,
    language: "python",
  })
}

const sourceArtifactProviderValidationMatches = (
  metadata: StrategyRevision["metadata"] | undefined,
  source: {
    providerId: string
    sourceHash: string
    sourceBytes: number
    artifactHash?: string | undefined
    artifactBytes?: number | undefined
    language: "typescript" | "python"
  },
): boolean => {
  const validation = metadata?.providerValidation
  if (
    validation?.providerId !== source.providerId ||
    validation.sourceHash !== source.sourceHash ||
    validation.sourceBytes !== source.sourceBytes ||
    validation.artifactHash !== source.artifactHash ||
    validation.artifactBytes !== source.artifactBytes
  ) {
    return false
  }
  const artifact = metadata?.sourceArtifact
  if (
    artifact === undefined ||
    artifact.bytesBase64 === undefined ||
    artifact.sourceHash !== source.sourceHash ||
    artifact.sourceBytes !== source.sourceBytes ||
    artifact.hash !== source.artifactHash ||
    artifact.bytes !== source.artifactBytes ||
    artifact.toolchain.language !== source.language ||
    !artifactBytesMatch({
      bytesBase64: artifact.bytesBase64,
      hash: artifact.hash,
      bytes: artifact.bytes,
    })
  ) {
    return false
  }
  if (
    validation.contractVersion !== "strategy-language-provider-contract-v1.33"
  )
    return false
  const expected = pythonProviderValidationProof({
    providerId: validation.providerId,
    contractVersion: validation.contractVersion,
    sourceHash: source.sourceHash,
    sourceBytes: source.sourceBytes,
    artifactHash: source.artifactHash,
    artifactBytes: source.artifactBytes,
  })
  return expected !== null && safeEqual(validation.proof, expected)
}

const rustProviderValidationMatches = (
  metadata: StrategyRevision["metadata"] | undefined,
  source: {
    providerId?: string | undefined
    sourceHash: string
    sourceBytes: number
    artifactHash: string
    artifactBytes: number
  },
): boolean => {
  const validation = metadata?.providerValidation
  if (
    validation?.providerId !==
      (source.providerId ?? "strategy-language-provider-rust-wasi") ||
    validation.contractVersion !==
      "strategy-language-provider-contract-v1.33" ||
    validation.sourceHash !== source.sourceHash ||
    validation.sourceBytes !== source.sourceBytes ||
    validation.artifactHash !== source.artifactHash ||
    validation.artifactBytes !== source.artifactBytes
  ) {
    return false
  }
  const artifact = metadata?.compiledArtifact
  if (
    artifact === undefined ||
    artifact.bytesBase64 === undefined ||
    !artifactBytesMatch({
      bytesBase64: artifact.bytesBase64,
      hash: source.artifactHash,
      bytes: source.artifactBytes,
    })
  ) {
    return false
  }
  const expected = pythonProviderValidationProof({
    providerId: validation.providerId,
    contractVersion: validation.contractVersion,
    sourceHash: source.sourceHash,
    sourceBytes: source.sourceBytes,
    artifactHash: source.artifactHash,
    artifactBytes: source.artifactBytes,
  })
  return expected !== null && safeEqual(validation.proof, expected)
}

const artifactBytesMatch = (artifact: {
  bytesBase64: string
  hash: string
  bytes: number
}): boolean => {
  const bytes = Buffer.from(artifact.bytesBase64, "base64")
  return (
    bytes.byteLength === artifact.bytes &&
    createHash("sha256").update(bytes).digest("hex") === artifact.hash
  )
}

const providerValidationSecret = (): string =>
  process.env.COWARDS_PROVIDER_VALIDATION_SECRET?.trim() ?? ""

const pythonProviderValidationProof = (input: {
  providerId: string
  contractVersion: string
  sourceHash: string
  sourceBytes: number
  artifactHash?: string | undefined
  artifactBytes?: number | undefined
}): string | null => {
  const secret = providerValidationSecret()
  if (!secret) {
    return null
  }
  const payload = [
    input.providerId,
    input.contractVersion,
    input.sourceHash,
    String(input.sourceBytes),
    input.artifactHash ?? "",
    input.artifactBytes === undefined ? "" : String(input.artifactBytes),
  ].join("\n")
  return `hmac-sha256:${createHmac("sha256", secret)
    .update(payload)
    .digest("hex")}`
}

const safeEqual = (left: string, right: string): boolean => {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  )
}

const createWorkshopMatchSetId = (): MatchSetId =>
  `${WORKSHOP_MATCH_SET_PREFIX}${randomUUID()}` as MatchSetId

const findWorkshopOpponent = (
  opponentId: string,
): (typeof WORKSHOP_OPPONENTS)[number] => {
  const opponent = WORKSHOP_OPPONENTS.find(
    (candidate) => candidate.id === opponentId,
  )
  if (!opponent) {
    throw new WorkshopInputError(`Unknown Workshop opponent: ${opponentId}`)
  }
  return opponent
}

export const assertWorkshopRevisionCanBeTested = (
  revision: StrategyRevision | null,
  revisionId: StrategyRevisionId,
  owner: string = WORKSHOP_USER_ID,
): StrategyRevision => {
  if (!revision) {
    throw new WorkshopInputError(`Workshop revision not found: ${revisionId}`)
  }
  if (revision.strategyId !== workshopStrategyId(owner)) {
    throw new WorkshopInputError(
      "Workshop tests require a local Workshop revision",
    )
  }
  if (!revision.validation.valid) {
    throw new WorkshopInputError(
      "Workshop tests require a valid Strategy revision",
    )
  }
  return revision
}

export const localWorkshopScenario = (
  presetId: MatchSetPresetId = "smoke-v1",
) => {
  if (presetId !== "smoke-v1" && presetId !== "standard-v1")
    throw new WorkshopInputError("Choose Smoke or Standard Cross.")
  const preset = resolveVersionedMatchSetPreset({
    semanticAuthorityKey: CURRENT_SEMANTIC_AUTHORITY_KEY,
    presetId,
  })
  if (!preset || !("baseSeeds" in preset))
    throw new WorkshopInputError("Local practice requires v1.19.")
  const arenaId =
    presetId === "smoke-v1" ? "arena:smoke:v1" : "arena:standard-cross:v1"
  const arena = CANONICAL_ARENA_CATALOG_V1_37.arenas.find(
    (a) => a.id === arenaId && a.status === "active" && a.schedulable,
  )
  if (!arena || !preset.arenaVariantIds.includes(arenaId))
    throw new WorkshopInputError("Arena is unavailable.")
  const { id, name, initialBounds, terrainStones } = arena
  // The seed preserves historical reader initiative on either arena.
  return {
    arena: { id, name, initialBounds, terrainStones },
    seed: practiceSeriesSlot(0).seed,
  }
}

const preparePracticeOpponent = async (
  repositories: ReturnType<typeof createRepositories>,
  slug: string,
  series: boolean,
  contract: LocalOrderContract,
  visibility: LocalVisibility,
): Promise<StrategyRevisionId> => {
  const opponent = WORKSHOP_OPPONENTS.find(
    ({ id }) => id === `opponent:${slug}`,
  )
  if (!series) {
    if (!opponent) throw new WorkshopInputError("Choose Cautious or Reckless.")
    const revision = soloOpponentRevision(opponent.id, contract, visibility)
    await repositories.insertStrategyRevision(revision)
    return revision.id
  }
  if (opponent) return opponent.revisionId

  const starter = STARTER_STRATEGY_DEFINITIONS.find(
    ({ id }) => id === `starter:${slug}`,
  )
  if (!starter) throw new WorkshopInputError("Practice opponent unavailable.")
  const strategyId = `strategy:${slug}`
  const revision = buildStrategyRevision({
    source: starter.source,
    strategyId,
    metadata: { createdBy: WORKSHOP_USER_ID, label: starter.name },
  })
  if (!revision.validation.valid)
    throw new WorkshopInputError("Invalid practice opponent.")
  await repositories.upsertStrategy({
    id: strategyId,
    ownerUserId: WORKSHOP_USER_ID,
    name: starter.name,
  })
  await repositories.insertStrategyRevision(revision)
  return revision.id
}

// Dedicated practice queue installed only by the loopback launcher.
// Practice never creates competition Matches, receipts or rankings.
export const createLocalWorkshopPractice = async (
  pool: Pool,
  input: Parameters<typeof createWorkshopTestMatchSet>[1] & {
    initialInitiative?: SoloInitiative
    spriteId?: string | undefined
    practiceSeries?: boolean | undefined
    startingSide?: PlayerSide | undefined
    rematchOpponent?: string | undefined
  },
  owner: string = WORKSHOP_USER_ID,
): Promise<
  WorkshopTestSummary & {
    matchIds: MatchId[]
    startingSide?: PlayerSide
    initialInitiative?: SoloInitiative
    revisionId?: string
    seed?: string
    arenaVariantId?: string
    opponentRevisionId?: StrategyRevisionId
  }
> => {
  if (!localWorkshopEnabled()) {
    throw new WorkshopInputError("Local practice is unavailable.")
  }
  const series = input.practiceSeries === true
  const personal = !series && isLocalRevision(input.opponentId)
  const opponent = personal
    ? { id: "opponent:personal", playerId: PERSONAL_OPPONENT }
    : findWorkshopOpponent(input.opponentId)
  if (
    input.initialInitiative !== undefined &&
    (series || !["first", "second"].includes(input.initialInitiative))
  )
    throw new WorkshopInputError(
      "Choose first or second for a single practice Match.",
    )
  const initialInitiative = input.initialInitiative ?? "first"
  const rematch = input.rematchOpponent
  const offset = rematch === undefined ? 0 : practiceRematchOffset(rematch)
  if (offset === null || (rematch !== undefined && !series)) {
    throw new WorkshopInputError(
      "A rematch requires a known practice series opponent.",
    )
  }
  if (
    input.startingSide !== undefined &&
    (series || !["bottom", "top"].includes(input.startingSide))
  )
    throw new WorkshopInputError(
      "Choose bottom or top for a single practice Match.",
    )
  const side = input.startingSide ?? "bottom"
  const { arena } = localWorkshopScenario(input.presetId)
  await assertWorkshopDatabaseSemanticAuthority(pool)
  await ensureWorkshopSeed(pool)
  const scope =
    rematch !== undefined
      ? `rematch-v1:${rematch}:`
      : series
        ? "series-v1:"
        : ""
  const matchSetId =
    `${WORKSHOP_MATCH_SET_PREFIX}practice:${scope}${randomUUID()}` as MatchSetId
  const seriesSize =
    rematch === undefined ? PRACTICE_SERIES_SIZE : PRACTICE_REMATCH_SIZE
  const slots = series
    ? Array.from({ length: seriesSize }, (_, index) => ({
        ...practiceSeriesSlot(offset + index),
        index,
      }))
    : [
        {
          index: 0,
          slug: opponent.id.slice("opponent:".length),
          bottomPlayerId:
            side === "bottom" ? WORKSHOP_PLAYER_ID : opponent.playerId,
          topPlayerId: side === "top" ? WORKSHOP_PLAYER_ID : opponent.playerId,
          seed: soloPracticeCondition(side, initialInitiative).seed,
        },
      ]
  const queued = await withTransaction(pool, async (client) => {
    // All launchers share the same queue. Serialize the short admission check
    // with competition entry so simultaneous requests cannot overbook it.
    await client.query(
      "select pg_advisory_xact_lock(hashtext('cowards-game:local-queue-admission'))",
    )
    const active = await client.query(
      `select count(*)::int as total,
        count(*) filter(where sr.strategy_id=$1 and m.match_set_id like 'match-set:workshop:practice:%'
          and m.match_set_id not like 'match-set:workshop:practice:duel-v1:%'
          and (m.match_set_id like 'match-set:workshop:practice:series-v1:%'
             or m.match_set_id like 'match-set:workshop:practice:rematch-v1:%')=$2)::int as owned
       from local_workshop_matches m
       left join strategy_revisions sr on sr.id = case when bottom_player_id = 'player:workshop-local'
           then bottom_strategy_revision_id else top_strategy_revision_id end
       where m.rules_version='cowards-rules-v4.0.0' and m.status in ('pending','running')`,
      [workshopStrategyId(owner), series],
    )
    if (active.rows[0].owned)
      throw new WorkshopInputError(
        series
          ? "A practice series is already in progress."
          : "A solo Match is already in progress.",
      )
    if (active.rows[0].total + slots.length > 120)
      throw new WorkshopInputError(
        "The local queue is full. Try again after some Matches finish.",
      )
    // Check ownership before loading any source or private artifact. Treat
    // foreign and unknown revisions alike, even for a direct API call.
    const owned = await client.query(
      `select sr.id, local_sprite_choice($3,$4) as sprite from strategy_revisions sr
       join strategies s on s.id = sr.strategy_id
       where sr.id = $1 and s.id = $2 and s.owner_user_id = $3
       for share of s`,
      [
        input.revisionId,
        workshopStrategyId(owner),
        owner,
        input.spriteId ?? "",
      ],
    )
    if (owned.rows[0]?.sprite === null)
      throw new WorkshopInputError("Choose a sprite set from your account.")
    if (!owned.rows.length)
      throw new WorkshopInputError("Workshop revision not found.")
    const repositories = createRepositories(client)
    const revision = assertWorkshopRevisionCanBeTested(
      await repositories.getStrategyRevision(input.revisionId),
      input.revisionId,
      owner,
    )
    if (
      !isWorkshopCheckerSourceFormat(revision.runtime.language.id) ||
      !revision.metadata.tags?.includes("local-practice")
    ) {
      throw new WorkshopInputError(
        "Submit a revision for local practice first.",
      )
    }
    const contract = revisionOrders(revision.id)
    const visibility = revisionVisibility(revision.id)
    if (series && visibility !== "clear-v1")
      throw new WorkshopInputError(
        "Cover supports single Matches and competitions. Practice series use Clear.",
      )
    if (series && contract === "structured-v1")
      throw new WorkshopInputError(
        "Structured orders support single Matches and competitions. Practice series use JSON.",
      )
    await repositories.lockStrategyRevision(revision.id)
    const opponents = new Map<string, StrategyRevisionId>()
    if (personal) {
      const result = await client.query(
        `select id from strategy_revisions where id=$1 and strategy_id=$2
         and validation->>'valid'='true' and metadata->'tags' @> '["local-practice"]'::jsonb`,
        [input.opponentId, revision.strategyId],
      )
      if (!result.rows.length)
        throw new WorkshopInputError(
          "Choose a valid revision from your own account.",
        )
      if (
        revisionOrders(input.opponentId) !== contract ||
        revisionVisibility(input.opponentId) !== visibility
      )
        throw new WorkshopInputError(
          "Both revisions must use the same order format and visibility.",
        )
      await repositories.lockStrategyRevision(input.opponentId)
      opponents.set("personal", input.opponentId)
    }
    const pending: MatchSetMatchSummary[] = []
    for (const { index, slug, bottomPlayerId, topPlayerId, seed } of slots) {
      let opponentRevisionId = opponents.get(slug)
      if (!opponentRevisionId) {
        opponentRevisionId = await preparePracticeOpponent(
          repositories,
          slug,
          series,
          contract,
          visibility,
        )
        matchOrders(revision.id, opponentRevisionId)
        await repositories.lockStrategyRevision(opponentRevisionId)
        opponents.set(slug, opponentRevisionId)
      }
      const matchId = `match:${matchSetId}:${index}` as MatchId
      const localBottom = bottomPlayerId === WORKSHOP_PLAYER_ID
      await client.query(
        `insert into local_workshop_matches
          (id, match_set_id, seed, arena_variant, bottom_player_id, top_player_id,
           bottom_strategy_revision_id, top_strategy_revision_id, slot, practice_sprite)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          matchId,
          matchSetId,
          seed,
          arena,
          bottomPlayerId,
          topPlayerId,
          localBottom ? revision.id : opponentRevisionId,
          localBottom ? opponentRevisionId : revision.id,
          index,
          owned.rows[0].sprite,
        ],
      )
      pending.push({
        matchId,
        status: "pending",
        bottomPlayerId,
        topPlayerId,
        hasReplay: false,
      })
    }
    return {
      matches: pending,
      ...(!series
        ? {
            startingSide: side,
            initialInitiative,
            seed: slots[0]!.seed,
            revisionId: revision.id,
            arenaVariantId: arena.id,
            opponentRevisionId: opponents.get(slots[0]!.slug)!,
          }
        : {}),
    }
  })
  return {
    matchSetId,
    status: "pending",
    matchIds: queued.matches.map(({ matchId }) => matchId),
    matchCount: queued.matches.length,
    ...queued,
    scoring: { complete: false, degraded: false, rankings: [] },
  }
}

export const createWorkshopTestMatchSet = async (
  pool: Pool,
  input: {
    revisionId: StrategyRevisionId
    opponentId: string
    presetId: MatchSetPresetId
    matchSetId?: MatchSetId | undefined
    now?: Date | undefined
    evidenceResolver?: MatchSetExecutionEvidenceResolver | undefined
  },
): Promise<WorkshopTestSummary & { matchIds: MatchId[] }> => {
  const opponent = findWorkshopOpponent(input.opponentId)
  const now = input.now ?? new Date()
  await assertWorkshopDatabaseSemanticAuthority(pool)
  const integrityIdentity = await resolveMatchSetExecutionEvidence({
    resolver: input.evidenceResolver,
    purpose: "workshop",
    evaluationInstant: now.toISOString(),
    entrants: [input.revisionId, opponent.revisionId].map(
      (strategyRevisionId) => ({
        entrantKey: strategyRevisionId,
        strategyRevisionId,
      }),
    ),
  })
  await ensureWorkshopSeed(pool)
  const repositories = createRepositories(pool)
  assertWorkshopRevisionCanBeTested(
    await repositories.getStrategyRevision(input.revisionId),
    input.revisionId,
  )
  const matchSetId = input.matchSetId ?? createWorkshopMatchSetId()
  const matrix = generatePresetMatrix({
    id: matchSetId,
    presetId: input.presetId,
    bottomStrategyRevisionId: input.revisionId,
    topStrategyRevisionId: opponent.revisionId,
    bottomPlayerId: WORKSHOP_PLAYER_ID,
    topPlayerId: opponent.playerId,
  })
  const created = await createMatchSetService(pool).createFromPreset({
    id: matchSetId,
    presetId: input.presetId,
    bottomStrategyRevisionId: input.revisionId,
    topStrategyRevisionId: opponent.revisionId,
    bottomPlayerId: WORKSHOP_PLAYER_ID,
    topPlayerId: opponent.playerId,
    integrityIdentity,
  })
  return {
    matchSetId: created.matchSetId,
    status: "pending",
    matchIds: created.matchIds,
    matchCount: created.matchIds.length,
    matches: matrix.map((match) => ({
      matchId: match.id,
      status: "pending",
      bottomPlayerId: match.bottomPlayerId,
      topPlayerId: match.topPlayerId,
      hasReplay: false,
    })),
    scoring: { complete: false, degraded: false, rankings: [] },
  }
}

export const getWorkshopTestSummary = async (
  pool: Pool,
  matchSetId: MatchSetId,
): Promise<WorkshopTestSummary | null> => {
  if (!matchSetId.startsWith(WORKSHOP_MATCH_SET_PREFIX)) {
    return null
  }
  const matchSet = await createRepositories(pool).getMatchSet(matchSetId)
  if (!matchSet) {
    return null
  }
  const [statusResult, matches] = await Promise.all([
    refreshMatchSetStatus(pool, matchSetId),
    listMatchStatusesForSet(pool, matchSetId),
  ])
  return {
    matchSetId,
    status: statusResult.status,
    matchCount: matches.length,
    matches,
    scoring: statusResult.scoring,
  }
}

const currentWorkshopTemplate = (): WorkshopContractExampleSummary => {
  const template = listWorkshopContractExamples().examples.find(
    ({ language }) => language === "typescript",
  )
  if (template === undefined) {
    throw new Error("Current Workshop contract lacks a TypeScript template.")
  }
  return template
}

function workshopOptions() {
  const opponents = listWorkshopOpponents()
  if (!localWorkshopEnabled())
    return { opponents, templates: listWorkshopTemplates() }
  return {
    opponents: opponents.map((o) => ({
      ...o,
      revisionId: soloOpponentRevision(o.id, "json-v1", "clear-v1").id,
    })),
    templates: listPracticeTemplates(),
    soldierTraining: soldierTrainingSource,
  }
}

export const getWorkshopSnapshot = async (
  pool: Pool,
  owner: string = WORKSHOP_USER_ID,
): Promise<WorkshopSnapshot> => {
  const template = currentWorkshopTemplate()
  return {
    templateSource: template.source,
    templateValidation: template.validation,
    revisions: await listWorkshopRevisions(pool, owner),
    presets: listWorkshopPresets(),
    ...workshopOptions(),
    starters: listStarterStrategies(),
    advancedStrategies: listAdvancedStrategies(),
    samples: listWorkshopSamples(),
  }
}

export const getWorkshopStaticSnapshot = (): WorkshopSnapshot => {
  const template = currentWorkshopTemplate()
  return {
    templateSource: template.source,
    templateValidation: template.validation,
    revisions: [],
    presets: listWorkshopPresets(),
    ...workshopOptions(),
    starters: listStarterStrategies(),
    advancedStrategies: listAdvancedStrategies(),
    samples: listWorkshopSamples(),
  }
}
