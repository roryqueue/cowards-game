import type {
  StrategyRevisionValidationReport,
  WorkshopCheckerDiagnostic,
  WorkshopCheckerResponse,
} from "@cowards/spec"
import type { WorkshopRevisionSummary } from "./types.js"
import type { WorkshopSampleSummary } from "./types.js"
import type { WorkshopTestSummary } from "./types.js"

export type DraftValidationState =
  | "not-checked"
  | "checking"
  | "valid"
  | "invalid"
  | "stale"
  | "unavailable"

export const getDraftStatusLabel = (
  state: DraftValidationState,
):
  | "Not checked"
  | "Checking source..."
  | "Ready to submit"
  | "Invalid draft"
  | "Stale check"
  | "Checker unavailable" => {
  switch (state) {
    case "checking":
      return "Checking source..."
    case "valid":
      return "Ready to submit"
    case "invalid":
      return "Invalid draft"
    case "stale":
      return "Stale check"
    case "unavailable":
      return "Checker unavailable"
    case "not-checked":
      return "Not checked"
  }
}

export const getDraftStatusClass = (state: DraftValidationState): string =>
  state === "valid"
    ? "valid"
    : state === "invalid"
      ? "invalid"
      : state === "stale" || state === "unavailable"
        ? "warning"
        : ""

export const formatValidationIssueHeading = (
  issue: StrategyRevisionValidationReport["errors"][number],
): string => `${issue.severity.toUpperCase()} / ${issue.code}`

export const formatCheckerDiagnosticHeading = (
  diagnostic: WorkshopCheckerDiagnostic,
): string => `${diagnostic.severity.toUpperCase()} / ${diagnostic.code}`

export interface ValidationIssueGuidance {
  constraint: string
  message: string
  remediation: string | null
  reference: string | null
}

export interface CheckerDiagnosticGuidance {
  constraint: string
  message: string
  remediation: string | null
  reference: string | null
  actionability: WorkshopCheckerDiagnostic["actionability"]
}

export const formatValidationIssueGuidance = (
  issue: StrategyRevisionValidationReport["errors"][number],
): ValidationIssueGuidance => {
  if (issue.constraint && issue.remediation) {
    return {
      constraint: issue.constraint,
      message: issue.message,
      remediation: issue.remediation,
      reference: issue.reference ?? null,
    }
  }
  return {
    constraint: issue.message,
    message: issue.message,
    remediation: null,
    reference: issue.reference ?? null,
  }
}

export const formatCheckerDiagnosticGuidance = (
  diagnostic: WorkshopCheckerDiagnostic,
): CheckerDiagnosticGuidance => ({
  constraint: diagnostic.constraint ?? diagnostic.message,
  message: diagnostic.message,
  remediation: diagnostic.remediation,
  reference: diagnostic.reference,
  actionability: diagnostic.actionability,
})

export const validationStateFromReport = (
  report: StrategyRevisionValidationReport | null,
  checking: boolean,
  stale = false,
): DraftValidationState => {
  if (checking) {
    return "checking"
  }
  if (stale) {
    return "stale"
  }
  if (!report) {
    return "not-checked"
  }
  return report.valid ? "valid" : "invalid"
}

export const validationStateFromChecker = (
  checker: WorkshopCheckerResponse | null,
  checking: boolean,
  stale = false,
): DraftValidationState => {
  if (checking) {
    return "checking"
  }
  if (stale) {
    return "stale"
  }
  switch (checker?.status) {
    case "ready":
      return "valid"
    case "invalid":
      return "invalid"
    case "runtime_service_unavailable":
    case "toolchain_unavailable":
    case "system_unavailable":
      return "unavailable"
    case "stale":
      return "stale"
    case "checking":
      return "checking"
    case "not_checked":
    case undefined:
      return "not-checked"
  }
  return "not-checked"
}

export interface WorkshopSampleGroups {
  starters: WorkshopSampleSummary[]
  failureModes: WorkshopSampleSummary[]
}

export const groupWorkshopSamples = (
  samples: WorkshopSampleSummary[],
): WorkshopSampleGroups => ({
  starters: samples.filter((sample) => sample.sampleKind === "starter"),
  failureModes: samples.filter(
    (sample) => sample.sampleKind === "failure-mode",
  ),
})

export const getSampleKindLabel = (
  sample: WorkshopSampleSummary,
): "Valid sample" | "Failure mode" =>
  sample.sampleKind === "starter" ? "Valid sample" : "Failure mode"

export const getSampleChipLabels = (
  sample: WorkshopSampleSummary,
): string[] => [...sample.categories, getSampleKindLabel(sample)]

export const checkerMatchesValidation = (
  checker: WorkshopCheckerResponse | null,
  validation: StrategyRevisionValidationReport | null,
): checker is WorkshopCheckerResponse =>
  Boolean(
    checker &&
    validation &&
    checker.cacheIdentity.sourceHash === validation.sourceHash &&
    checker.cacheIdentity.sourceBytes === validation.sourceBytes &&
    checker.source.hash === validation.sourceHash &&
    checker.source.bytes === validation.sourceBytes,
  )

export const canSubmitRevision = (input: {
  validation: StrategyRevisionValidationReport | null
  checker?: WorkshopCheckerResponse | null | undefined
  checking: boolean
  submitting: boolean
}): boolean =>
  Boolean(input.validation?.valid) &&
  checkerMatchesValidation(input.checker ?? null, input.validation) &&
  input.checker?.status === "ready" &&
  !input.checking &&
  !input.submitting

export const getSubmitBlockedReason = (input: {
  validation: StrategyRevisionValidationReport | null
  stale?: boolean | undefined
  checker?: WorkshopCheckerResponse | null | undefined
  checking: boolean
}): string | null => {
  if (
    input.validation?.valid &&
    input.checker?.status === "ready" &&
    checkerMatchesValidation(input.checker, input.validation)
  ) {
    return null
  }
  if (input.checking) {
    return "Checking source before submitting."
  }
  if (input.stale) {
    return "Previous check is stale. Validate this draft before submitting."
  }
  if (
    input.checker?.status === "runtime_service_unavailable" ||
    input.checker?.status === "toolchain_unavailable" ||
    input.checker?.status === "system_unavailable"
  ) {
    return "Checker is unavailable; retry validation before submitting."
  }
  if (input.validation && !input.validation.valid) {
    return "Resolve validation errors before submitting."
  }
  if (input.validation?.valid && input.checker?.status !== "ready") {
    return "Validate source before submitting."
  }
  if (!input.validation) {
    return "Validate source before submitting."
  }
  return null
}

export const getPracticeDraftStatus = (input: {
  validation: StrategyRevisionValidationReport | null
  checker: WorkshopCheckerResponse | null
  checking: boolean
  stale: boolean
  submitting: boolean
  submitted: boolean
}) => {
  if (input.submitted) return "Submitted"
  if (input.submitting) return "Submitting..."
  if (input.checking) return "Checking source..."
  if (input.stale) return "Stale check"
  if (canSubmitRevision(input)) return "Ready to submit"
  if (input.validation && !input.validation.valid && !input.checker)
    return "Invalid draft"
  const state = validationStateFromChecker(input.checker, false)
  return state === "valid" ? "Not checked" : getDraftStatusLabel(state)
}

export const getPracticeLaunchState = (input: {
  revision:
    | Pick<WorkshopRevisionSummary, "valid" | "label" | "sourceHash">
    | undefined
  dirty: boolean
  submitting: boolean
  launching: boolean
}) => {
  if (input.launching)
    return { enabled: false, message: "Queuing the Match..." }
  if (input.submitting)
    return { enabled: false, message: "Waiting for the submitted revision." }
  if (input.dirty)
    return {
      enabled: false,
      message: "Submit your edits before launching a Match.",
    }
  if (!input.revision?.valid)
    return {
      enabled: false,
      message: "Submit the draft or select a saved revision to launch a Match.",
    }
  return {
    enabled: true,
    message: `Launch uses the saved revision ${input.revision.label ?? "Untitled"} (${input.revision.sourceHash.slice(0, 10)}).`,
  }
}

export const getRevisionTitle = (revision: WorkshopRevisionSummary): string =>
  revision.label ?? "Untitled revision"

export const formatUsedInMatches = (
  revision: WorkshopRevisionSummary,
): string => `${revision.usedInMatches} used in matches`

export const getAccountRevisionSourceHref = (revisionId: string): string =>
  `/api/account/revisions/${encodeURIComponent(revisionId)}/source`

export const prependRevision = (
  revisions: WorkshopRevisionSummary[],
  revision: WorkshopRevisionSummary,
): WorkshopRevisionSummary[] => [
  revision,
  ...revisions.filter((candidate) => candidate.id !== revision.id),
]

export const getTestStatusCopy = (
  status: WorkshopTestSummary["status"] | null,
): string => {
  switch (status) {
    case "pending":
      return "Test queued"
    case "running":
      return "Test running"
    case "complete":
      return "Test complete"
    case "failed_system":
    case "blocked":
    case "degraded":
      return "Test failed; review system status before retrying."
    case null:
      return ""
  }
}

export const isTerminalTestStatus = (
  status: WorkshopTestSummary["status"],
): boolean =>
  status === "complete" ||
  status === "failed_system" ||
  status === "blocked" ||
  status === "degraded"

export const getTestRefreshDelay = (
  { status, matchCount }: Pick<WorkshopTestSummary, "status" | "matchCount">,
  localPractice: boolean,
): number | null => {
  if (isTerminalTestStatus(status)) return null
  return localPractice && status === "running" && matchCount === 1 ? 500 : 2000
}

export type WorkshopMatchSummary = WorkshopTestSummary["matches"][number]

export const LOCAL_WORKSHOP_PLAYER_ID = "player:workshop-local"

export const getReplayHref = (matchId: string): string =>
  `/matches/${encodeURIComponent(matchId)}/replay`

export const getOwnerReplayHref = (
  matchId: string,
  ownerPlayerId = LOCAL_WORKSHOP_PLAYER_ID,
): string =>
  `${getReplayHref(matchId)}?ownerDebug=1&ownerPlayerId=${encodeURIComponent(ownerPlayerId)}`

export const canOpenReplay = (match: WorkshopMatchSummary): boolean =>
  match.status === "complete" && match.hasReplay === true

export const getWorkshopOwnerPlayerId = (
  match: WorkshopMatchSummary,
  localPlayerId = LOCAL_WORKSHOP_PLAYER_ID,
): string | null =>
  match.bottomPlayerId === localPlayerId || match.topPlayerId === localPlayerId
    ? localPlayerId
    : null

export const canOpenOwnerReplay = (
  match: WorkshopMatchSummary,
  localPlayerId = LOCAL_WORKSHOP_PLAYER_ID,
): boolean =>
  localPlayerId !== LOCAL_WORKSHOP_PLAYER_ID &&
  canOpenReplay(match) &&
  getWorkshopOwnerPlayerId(match, localPlayerId) !== null

export type ReplayAvailability =
  | {
      state: "available"
      label: "Open replay"
      href: string
      ownerHref: string | null
      reason: null
    }
  | {
      state: "unavailable"
      label: "Replay unavailable"
      href: null
      ownerHref: null
      reason: string
    }

export const getReplayAvailability = (
  match: WorkshopMatchSummary,
): ReplayAvailability => {
  if (canOpenReplay(match)) {
    return {
      state: "available",
      label: "Open replay",
      href: getReplayHref(match.matchId),
      ownerHref: null,
      reason: null,
    }
  }
  switch (match.status) {
    case "pending":
      return {
        state: "unavailable",
        label: "Replay unavailable",
        href: null,
        ownerHref: null,
        reason:
          "Replay will appear after this Match leaves the queue and stores a Chronicle.",
      }
    case "running":
      return {
        state: "unavailable",
        label: "Replay unavailable",
        href: null,
        ownerHref: null,
        reason:
          "Replay will appear after the Match completes and its Chronicle is stored.",
      }
    case "failed_system":
      return {
        state: "unavailable",
        label: "Replay unavailable",
        href: null,
        ownerHref: null,
        reason:
          "Replay unavailable because the Match failed before a Chronicle could be stored.",
      }
    case "blocked":
      return {
        state: "unavailable",
        label: "Replay unavailable",
        href: null,
        ownerHref: null,
        reason:
          "Replay unavailable because the Match was blocked before execution.",
      }
    case "complete":
      return {
        state: "unavailable",
        label: "Replay unavailable",
        href: null,
        ownerHref: null,
        reason:
          "Replay unavailable: this completed Match has no stored Chronicle.",
      }
  }
}

const outcomeRecord = (
  outcome: WorkshopMatchSummary["outcome"],
): Record<string, unknown> | null =>
  outcome !== null && typeof outcome === "object" && !Array.isArray(outcome)
    ? outcome
    : null

export const formatMatchOutcome = (match: WorkshopMatchSummary): string => {
  if (match.status === "pending") {
    return "Pending"
  }
  if (match.status === "running") {
    return "Running"
  }
  if (match.status === "failed_system" || match.status === "blocked") {
    return "Failed system"
  }
  if (!match.hasReplay) {
    return "Replay unavailable"
  }

  const outcome = outcomeRecord(match.outcome)
  if (outcome?.type === "DRAW") {
    return "Draw"
  }
  if (outcome?.type === "FAILED" && typeof outcome.reason === "string") {
    return `Failed: ${outcome.reason}`
  }
  const winner =
    typeof outcome?.winnerPlayerId === "string"
      ? outcome.winnerPlayerId
      : match.winnerPlayerId
  return winner ? `Winner: ${winner}` : "Complete"
}

export function soloOutcome(match: WorkshopMatchSummary): string {
  if (match.status === "pending") return "Queued"
  if (match.status === "running") return "Playing"
  if (match.status !== "complete") return "Test failed"
  const outcome = outcomeRecord(match.outcome)
  if (outcome?.type === "DRAW") return "Draw"
  const winner = outcome?.winnerPlayerId ?? match.winnerPlayerId
  if (winner === LOCAL_WORKSHOP_PLAYER_ID) return "You won"
  if (winner === match.topPlayerId || winner === match.bottomPlayerId)
    return "You lost"
  return "Complete"
}
