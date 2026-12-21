"use client"

import { type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import type {
  LocalOrderContract,
  StrategyArtifactSourceFormat,
  StrategyRevisionValidationReport,
  WorkshopCheckerResponse,
} from "@cowards/spec"
import {
  isLocalVisibility,
  visibilityLabels,
  type LocalVisibility,
} from "@cowards/spec/local-settings"
import {
  authorGuide,
  memoryGuide,
  newStrategy,
  classic,
  localExample,
  revisionLabel,
  settingsForRevision,
  settingsLabel,
  type DraftSettings,
} from "./local-draft.js"
import { CandidatePanel } from "./candidate-panel.js"
import type { CandidateBook } from "./candidates.js"
import { geometry } from "@cowards/spec/local-settings"
import { peekSource } from "./peek.js"
import {
  soloSeat,
  soloOpponentId,
  soloOpponentLabel,
} from "../../lib/solo-seats.js"
import { StartingSide, PersonalOpponents } from "./starting-side.js"
import type { PlayerSide, SoloInitiative } from "@cowards/spec"
import { previousSolo, rematchNotice } from "./solo-compatibility.js"
import { Inspect } from "./inspect.js"
import { paint, SourceHelp, Completion, Diff } from "./source-tools.js"
import { LoadCycle, type PracticeCycle } from "./practice-cycle.js"
import { Playground } from "./playground.js"
import { usePrivateDraft } from "./private-draft.js"
import { roomHref } from "../room-invitation.js"
import styles from "./practice.module.css"
import { StrategySourceEditor } from "./monaco-editor.js"
import type {
  SoloRun,
  SoloSummary,
  WorkshopSampleSummary,
  WorkshopInitialData,
  WorkshopTemplateSummary,
  WorkshopTestSummary,
} from "./types.js"
import { PracticeSeriesPanel } from "./practice-series.js"
import { WorkshopHeatmap } from "./heatmap-client.js"
import {
  canSubmitRevision,
  canOpenReplay,
  canOpenOwnerReplay,
  checkerMatchesValidation,
  formatMatchOutcome,
  soloOutcome,
  formatUsedInMatches,
  formatCheckerDiagnosticGuidance,
  formatCheckerDiagnosticHeading,
  formatValidationIssueGuidance,
  formatValidationIssueHeading,
  getAccountRevisionSourceHref,
  getReplayHref,
  getOwnerReplayHref,
  getDraftStatusClass,
  getDraftStatusLabel,
  getPracticeDraftStatus,
  getPracticeLaunchState,
  getReplayAvailability,
  getSampleChipLabels,
  getTestStatusCopy,
  getSubmitBlockedReason,
  groupWorkshopSamples,
  getTestRefreshDelay,
  isTerminalTestStatus,
  prependRevision,
  validationStateFromReport,
  validationStateFromChecker,
} from "./workshop-client-state.js"
import {
  WORKSHOP_EDITOR_SOURCE_FORMATS,
  sourceFormatExhibitionLabel,
  sourceFormatLanguageLabel,
  sourceFormatRuntimeCue,
  sourceFormatShortLabel,
  runtimeExhibitionStatusLabel,
} from "../../lib/runtime-labels.js"

export interface WorkshopClientProps {
  classicDraft?: boolean
  starter?: boolean
  draftKey?: string | undefined
  room?: string
  initialBook?: CandidateBook | undefined
  initialSolo?: SoloRun[] | null
  initialData: WorkshopInitialData
  localPractice?: boolean
  accountHandle?: string | null
  practiceOpponents?: { slug: string; label: string }[]
}

const replaceDraftCopy =
  "Replace draft? This replaces the current code, label, notes and settings. Submitted revisions stay unchanged."
const runtimeDisplayLabel = (revision: {
  sourceFormat?: string | undefined
  runtimeSemantics?: WorkshopInitialData["revisions"][number]["runtimeSemantics"]
}) =>
  revision.runtimeSemantics
    ? runtimeExhibitionStatusLabel(revision.runtimeSemantics)
    : sourceFormatExhibitionLabel(revision.sourceFormat)

type WorkshopEditorSourceFormat = Extract<
  StrategyArtifactSourceFormat,
  "typescript" | "python" | "rust" | "zig"
>

const normalizeEditorSourceFormat = (
  value: string | undefined,
): WorkshopEditorSourceFormat =>
  value === "python"
    ? "python"
    : value === "rust"
      ? "rust"
      : value === "zig"
        ? "zig"
        : "typescript"

function StrategyLibrary({
  collapsible,
  children,
}: {
  collapsible: boolean
  children: ReactNode
}) {
  if (!collapsible) return children
  return (
    <details className={styles.library}>
      <summary>Strategy library</summary>
      <p>Library examples replace the draft and use JSON · Clear.</p>
      {children}
    </details>
  )
}

// Staged illustration of Blue choice 8 on Standard Cross. Never used in owner review.
function ScoutExample() {
  return (
    <figure className={styles.example}>
      <div
        role="img"
        aria-label="Scout at (3,5), with a stone above it hiding the three middle squares of the top row."
      >
        {Array.from("·???···◆····→············", (symbol, i) => (
          <span key={i} data-symbol={symbol}>
            {symbol}
          </span>
        ))}
      </div>
      <figcaption>Example · Cycle 8</figcaption>
    </figure>
  )
}

export function WorkshopClient({
  initialData,
  starter = false,
  classicDraft = false,
  draftKey,
  localPractice = false,
  accountHandle,
  practiceOpponents = [],
  room = "",
  initialBook,
  initialSolo = [],
}: WorkshopClientProps) {
  const firstTemplate = initialData.templates[0]
  const contactExample = initialData.advancedStrategies.find(
    ({ id, validation }) =>
      id === "advanced:vanguard-pressure" && validation.valid,
  )
  const starting = starter ? contactExample : undefined
  const initial =
    localPractice && firstTemplate && !starting
      ? localExample(
          firstTemplate,
          classicDraft
            ? {
                ...classic,
                callbacks: newStrategy.callbacks,
                coordinateMode: newStrategy.coordinateMode,
              }
            : newStrategy,
        )
      : undefined
  const initialSource =
    starting?.source ??
    initial?.source ??
    firstTemplate?.source ??
    initialData.templateSource
  const freshJSON = {
    ...classic,
    callbacks: newStrategy.callbacks,
    coordinateMode: newStrategy.coordinateMode,
  }
  const initialSettings = initial ?? (localPractice ? freshJSON : classic)
  const [callbacks, setCallbacks] = useState<DraftSettings["callbacks"]>(
    initialSettings.callbacks,
  )
  const [coordinateMode, setCoordinateMode] = useState<
    DraftSettings["coordinateMode"]
  >(initialSettings.coordinateMode)
  const [quick, setQuick] = useState(false)
  const [quickMessage, setQuickMessage] = useState("")
  const runningQuick = useRef(false)
  const launchPanel = useRef<HTMLElement>(null)
  const editHint = useRef<HTMLDivElement>(null)
  const accountHeaders = {
    "content-type": "application/json",
    ...(localPractice ? { "x-workshop-account": accountHandle ?? "" } : {}),
  }
  const draftVersion = useRef(0)
  // Keep the server-rendered draft read-only until React owns the textarea.
  // A paste during hydration can otherwise be merged with the starter source.
  const [editorReady, setEditorReady] = useState(false)
  const validationRequest = useRef(0)
  const scheduledCheck = useRef<number | undefined>(undefined)
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    initial?.orderContract === "structured-v1" || starting
      ? ""
      : (firstTemplate?.id ?? ""),
  )
  const [selectedStarterId, setSelectedStarterId] = useState("")
  const [selectedAdvancedId, setSelectedAdvancedId] = useState("")
  const [selectedSampleId, setSelectedSampleId] = useState("")
  const [source, setSource] = useState(initialSource)
  const [sourceFormat, setSourceFormat] = useState<WorkshopEditorSourceFormat>(
    normalizeEditorSourceFormat(firstTemplate?.sourceFormat),
  )
  const [orderContract, setOrderContract] = useState<LocalOrderContract>(
    initialSettings.orderContract,
  )
  const [visibility, setVisibility] = useState<LocalVisibility>(
    initialSettings.visibility,
  )
  const structured = orderContract === "structured-v1"
  const [isDirty, setIsDirty] = useState(false)
  // Preserve the unload warning even when browser storage is unavailable.
  const switching = useRef(false)
  useEffect(() => {
    if (!localPractice || !isDirty) return
    const warn = (event: BeforeUnloadEvent) => {
      if (switching.current) return
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [isDirty, localPractice])
  const [validation, setValidation] =
    useState<StrategyRevisionValidationReport | null>(
      localPractice
        ? null
        : (firstTemplate?.validation ?? initialData.templateValidation),
    )
  const [checker, setChecker] = useState<WorkshopCheckerResponse | null>(null)
  const [validationSource, setValidationSource] = useState(initialSource)
  const [validationSourceFormat, setValidationSourceFormat] =
    useState<WorkshopEditorSourceFormat>(
      normalizeEditorSourceFormat(firstTemplate?.sourceFormat),
    )
  const [checking, setChecking] = useState(false)
  const [label, setLabel] = useState(
    starting?.name ?? initial?.label ?? "Workshop revision",
  )
  const [notes, setNotes] = useState("")
  const draft = usePrivateDraft(draftKey, accountHandle, isDirty, {
    source,
    sourceFormat,
    orderContract,
    callbacks,
    coordinateMode,
    visibility,
    label,
    notes,
  })
  useEffect(() => {
    if (!localPractice) return
    const element = window.document.getElementById("private-workshop")!
    let generation = 0
    let retry: number | undefined
    const hide = () => {
      ++generation
      window.clearTimeout(retry)
      element.hidden = true
    }
    const verify = async () => {
      const request = ++generation
      window.clearTimeout(retry)
      if (window.document.hidden) {
        hide()
        return
      }
      const response = await fetch("/api/workshop/revisions", {
        cache: "no-store",
      }).catch(() => null)
      // An older request can complete after a sign-out in another tab.
      if (generation !== request) return
      if (
        response?.ok &&
        response.headers.get("x-workshop-account") === (accountHandle ?? "")
      ) {
        if (!window.document.hidden) element.hidden = false
      } else if (response?.ok || response?.status === 401) {
        switching.current = true
        window.location.reload()
      } else if (!window.document.hidden) {
        retry = window.setTimeout(() => void verify(), 2000)
      }
    }
    const session =
      "BroadcastChannel" in window
        ? new BroadcastChannel("workshop-session")
        : null
    if (session)
      session.onmessage = () => {
        hide()
        void verify()
      }
    window.document.addEventListener("visibilitychange", verify)
    window.addEventListener("pagehide", hide)
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) void verify()
    }
    window.addEventListener("pageshow", restore)
    return () => {
      window.removeEventListener("pageshow", restore)
      ++generation
      window.clearTimeout(retry)
      session?.close()
      window.document.removeEventListener("visibilitychange", verify)
      window.removeEventListener("pagehide", hide)
    }
  }, [localPractice, accountHandle])
  const [revisions, setRevisions] = useState(initialData.revisions)
  const [book, setBook] = useState<CandidateBook>(
    initialBook ?? { selected: null, candidates: [] },
  )
  const candidateName = (id: string) =>
    book.candidates.find((c) => c.revisionId === id)?.label
  const [selectedRevisionId, setSelectedRevisionId] = useState(
    localPractice
      ? (initialBook?.selected ?? "")
      : (initialData.revisions[0]?.id ?? ""),
  )
  const [submitting, setSubmitting] = useState(false)
  const [submitMessage, setSubmitMessage] = useState("")
  const [submitError, setSubmitError] = useState("")
  const [accountSaving, setAccountSaving] = useState(false)
  const [accountMessage, setAccountMessage] = useState("")
  const [accountError, setAccountError] = useState("")
  const [forkingStarter, setForkingStarter] = useState(false)
  const [forkingAdvanced, setForkingAdvanced] = useState(false)
  const [selectedOpponentId, setSelectedOpponentId] = useState(
    starting
      ? "opponent:reckless"
      : initial
        ? "opponent:cautious"
        : (initialData.opponents[0]?.id ?? ""),
  )
  const [initialInitiative, setInitialInitiative] =
    useState<SoloInitiative>("first")
  const [cycleEditor, setCycleEditor] = useState<{
    version: number
    data?: PracticeCycle
  }>({ version: 0 })
  const [startingSide, setStartingSide] = useState<PlayerSide>("bottom")
  const [selectedPresetId, setSelectedPresetId] = useState(
    initial?.orderContract === "structured-v1"
      ? "standard-v1"
      : starting
        ? "smoke-v1"
        : (initialData.presets[0]?.id ?? "smoke-v1"),
  )
  // Restore only launch choices that are still available to this account.
  // Draft text, labels and notes never go into browser history.
  useEffect(() => {
    if (!localPractice) return
    const saved = window.history.state?.practice
    if (saved) {
      const revision = initialData.revisions.find(
        (r) => r.id === saved.revision,
      )
      const opponent = initialData.opponents.find(
        (o) => o.id === saved.opponent,
      )
      const arena = initialData.presets.find((p) => p.id === saved.arena)
      if (revision) setSelectedRevisionId(revision.id)
      if (opponent) setSelectedOpponentId(opponent.id)
      else if (
        initialData.revisions.some((r) => r.valid && r.id === saved.opponent)
      )
        setSelectedOpponentId(saved.opponent)
      if (saved.initialInitiative === "second") setInitialInitiative("second")
      if (arena) setSelectedPresetId(arena.id)
      if (saved.startingSide === "top") setStartingSide("top")
    }
    setEditorReady(true)
  }, [initialData, localPractice])
  useEffect(() => {
    if (!editorReady) return
    window.history.replaceState(
      {
        ...window.history.state,
        practice: {
          revision: selectedRevisionId,
          opponent: selectedOpponentId,
          arena: selectedPresetId,
          initialInitiative,
          startingSide,
        },
      },
      "",
    )
  }, [
    editorReady,
    selectedRevisionId,
    selectedOpponentId,
    selectedPresetId,
    startingSide,
    initialInitiative,
  ])
  const [solo, setSolo] = useState(initialSolo ?? [])
  const [reviewId, setReviewId] = useState<string>()
  const [gauntlet, setGauntlet] = useState<WorkshopTestSummary | null>(null)
  const testResult = localPractice ? solo[0]?.summary : gauntlet
  const inFlight =
    localPractice && testResult && !isTerminalTestStatus(testResult.status)
  const [launchingTest, setLaunchingTest] = useState(false)
  const [testError, setTestError] = useState("")

  const selectedTemplate = useMemo(
    () =>
      initialData.templates.find(
        (template) => template.id === selectedTemplateId,
      ) ?? null,
    [initialData.templates, selectedTemplateId],
  )
  const selectedStarter = useMemo(
    () =>
      initialData.starters.find(
        (starter) => starter.id === selectedStarterId,
      ) ?? null,
    [initialData.starters, selectedStarterId],
  )
  const selectedAdvanced = useMemo(
    () =>
      initialData.advancedStrategies.find(
        (advanced) => advanced.id === selectedAdvancedId,
      ) ?? null,
    [initialData.advancedStrategies, selectedAdvancedId],
  )
  const sampleGroups = useMemo(
    () => groupWorkshopSamples(initialData.samples),
    [initialData.samples],
  )

  const currentValidation =
    validationSource === source && validationSourceFormat === sourceFormat
      ? validation
      : null
  const validationIsStale =
    Boolean(validation) &&
    (validationSource !== source || validationSourceFormat !== sourceFormat)
  const displayedValidation = localPractice
    ? currentValidation
    : (currentValidation ?? validation)
  const currentChecker =
    validationIsStale || !checkerMatchesValidation(checker, currentValidation)
      ? null
      : checker
  const displayedChecker = localPractice ? currentChecker : checker
  const submitted = localPractice && Boolean(submitMessage)
  const draftState =
    checker || (localPractice && currentValidation?.valid)
      ? validationStateFromChecker(currentChecker, checking, validationIsStale)
      : validationStateFromReport(
          currentValidation,
          checking,
          validationIsStale,
        )
  const draftStatus = localPractice
    ? getPracticeDraftStatus({
        validation: currentValidation,
        checker: currentChecker,
        checking,
        stale: validationIsStale,
        submitting,
        submitted,
      })
    : getDraftStatusLabel(draftState)
  const submitEnabled =
    !submitted &&
    canSubmitRevision({
      validation: currentValidation,
      checker: currentChecker,
      checking,
      submitting,
    })
  const submitBlockedReason = getSubmitBlockedReason({
    validation: currentValidation,
    checker: currentChecker,
    stale: validationIsStale,
    checking,
  })
  const displayedSubmitBlockedReason =
    submitted || submitting ? null : submitBlockedReason
  const selectedRevision = revisions.find(
    (revision) => revision.id === selectedRevisionId,
  )
  const practiceSettings = selectedRevision
    ? settingsForRevision(selectedRevision.id)
    : { orderContract, visibility, callbacks, coordinateMode }
  const isScout =
    structured &&
    source ===
      initialData.templates.find((t) => t.sourceFormat === sourceFormat)
        ?.structuredSource
  const isVanguard =
    source === contactExample?.source &&
    !structured &&
    visibility === "clear-v1"
  const isScoutOpening =
    isScout &&
    visibility === "stone-cover-v1" &&
    sourceFormat === "typescript" &&
    selectedPresetId === "standard-v1" &&
    selectedOpponentId === "opponent:cautious"
  const canCompareSeries =
    practiceSettings.orderContract === "json-v1" &&
    practiceSettings.visibility === "clear-v1"
  const practiceLaunch = getPracticeLaunchState({
    revision: selectedRevision,
    dirty: isDirty && !localPractice,
    submitting,
    launching: launchingTest,
  })
  const canLaunchTest = localPractice
    ? practiceLaunch.enabled && !quick && !inFlight && editorReady
    : Boolean(selectedRevision?.valid) && !launchingTest
  const checkerDiagnostics = displayedChecker?.diagnostics ?? []
  const validationIssues =
    checkerDiagnostics.length > 0
      ? []
      : [
          ...(displayedValidation?.errors ?? []),
          ...(displayedValidation?.warnings ?? []),
        ]
  const firstProblem =
    checkerDiagnostics.find((d) => d.severity !== "warning" && d.line) ??
    checkerDiagnostics.find((d) => d.severity !== "warning") ??
    validationIssues.find((issue) => issue.severity !== "warning")
  const lineJump = (line?: number | null, column?: number | null) =>
    localPractice && line && !validationIsStale ? (
      <button
        type="button"
        onClick={() => {
          // Python diagnostics use zero-based columns. The editor and
          // TypeScript diagnostics count the first column as one.
          const start = sourceFormat === "python" ? 0 : 1
          focusSource(line, 1 + Math.max(0, (column ?? start) - start))
        }}
      >
        Go to line {line}
      </button>
    ) : null
  const selectedStarterMatchesDraft =
    Boolean(selectedStarter) &&
    source === selectedStarter?.source &&
    currentValidation?.sourceHash === selectedStarter?.sourceHash
  const selectedAdvancedMatchesDraft =
    Boolean(selectedAdvanced) &&
    source === selectedAdvanced?.source &&
    currentValidation?.sourceHash === selectedAdvanced?.sourceHash
  const previousRevision = useMemo(() => {
    if (!selectedRevision) return null
    const index = revisions.findIndex(
      (revision) => revision.id === selectedRevision.id,
    )
    return index >= 0 ? (revisions[index + 1] ?? null) : null
  }, [revisions, selectedRevision])

  const replacePracticeDraft = () => {
    if (!localPractice) return
    draftVersion.current++
    validationRequest.current++
    window.clearTimeout(scheduledCheck.current)
    setChecking(false)
    setValidation(null)
    setCompletion(null)
    setSubmitMessage("")
    setSubmitError("")
    setChecker(null)
  }

  const validateSource = async (nextSource = source, format = sourceFormat) => {
    window.clearTimeout(scheduledCheck.current)
    const request = ++validationRequest.current
    setChecking(true)
    setSubmitError("")
    try {
      const response = await fetch("/api/workshop/validate", {
        method: "POST",
        headers: accountHeaders,
        body: JSON.stringify({
          source: nextSource,
          sourceFormat: format,
          ...(localPractice ? { callbacks, coordinateMode } : {}),
          ...(structured ? { orderContract } : {}),
          ...(visibility !== "clear-v1" ? { visibility } : {}),
        }),
      })
      const body = (await response.json()) as {
        checker?: WorkshopCheckerResponse
        validation: StrategyRevisionValidationReport
      }
      if (request !== validationRequest.current) return
      if (!body.validation) {
        setValidation(null)
        setChecker(null)
        setSubmitError(
          response.status === 413
            ? "Strategy source exceeds 64 KiB."
            : "Validation unavailable. Check your session and try again.",
        )
        return
      }
      setValidation(body.validation)
      setChecker(body.checker ?? null)
      setValidationSource(nextSource)
      setValidationSourceFormat(format)
      return body.validation.valid
    } catch {
      if (request !== validationRequest.current) return
      setChecker(null)
      setValidation(null)
      setSubmitError("Could not validate this source. Try again.")
    } finally {
      if (request === validationRequest.current) setChecking(false)
    }
  }

  useEffect(() => {
    // Never spawn a local compiler in response to every typing pause.
    if (!isDirty || localPractice) {
      return
    }
    scheduledCheck.current = window.setTimeout(() => {
      void validateSource(source)
    }, 500)
    return () => window.clearTimeout(scheduledCheck.current)
  }, [source, sourceFormat, isDirty, localPractice])

  const sourceEditor = useRef<HTMLTextAreaElement>(null)
  const gutter = useRef<HTMLDivElement>(null)
  const [completion, setCompletion] = useState<string | null>(null)
  const [reference, setReference] = useState("")
  const insert = (value: string) => {
    const el = sourceEditor.current
    if (!el || el.readOnly) return
    el.setRangeText(
      value,
      Math.max(0, el.selectionStart - (completion?.length ?? 0)),
      el.selectionEnd,
      "end",
    )
    onSourceChange(el.value)
    setCompletion(null)
    el.focus()
  }
  const [wrap, setWrap] = useState(false)
  useEffect(() => {
    if (!localPractice) return
    setWrap(window.matchMedia("(max-width:759px)").matches)
    const editor = sourceEditor.current!
    const sync = () => {
      if (!gutter.current) return
      gutter.current.style.width = editor.clientWidth + "px"
      gutter.current.style.transform =
        "translate(" + -editor.scrollLeft + "px," + -editor.scrollTop + "px)"
    }
    const observer = new ResizeObserver(sync)
    observer.observe(editor)
    editor.addEventListener("scroll", sync)
    return () => {
      observer.disconnect()
      editor.removeEventListener("scroll", sync)
    }
  }, [localPractice])
  const focusSource = (line = 1, column = 1) => {
    if (!localPractice) return
    window.requestAnimationFrame(() => {
      const editor = sourceEditor.current
      if (!editor) return
      const lines = editor.value.split("\n")
      const start = lines
        .slice(0, line - 1)
        .reduce((offset, text) => offset + text.length + 1, 0)
      const offset = start + Math.min(column - 1, lines[line - 1]?.length ?? 0)
      editor.focus({ preventScroll: true })
      editor.setSelectionRange(offset, offset)
      const row = gutter.current?.children[line - 1] as HTMLElement | undefined
      editor.scrollTop = Math.max(0, (row?.offsetTop ?? 0) - 60)
      if (column === 1) editor.scrollLeft = 0
      editor.scrollIntoView({ block: "center" })
    })
  }

  const applySettings = (settings: DraftSettings) => {
    setCallbacks(settings.callbacks)
    setCoordinateMode(settings.coordinateMode)
    setOrderContract(settings.orderContract)
    setVisibility(settings.visibility)
  }

  const portDraft = (settings: DraftSettings) => {
    onSourceChange(source)
    applySettings(settings)
    setSelectedTemplateId("")
    setSelectedSampleId("")
  }

  const applyTemplate = (
    original: WorkshopTemplateSummary,
    settings: DraftSettings = localPractice ? freshJSON : classic,
    useExactSource = false,
  ) => {
    const template =
      localPractice && !useExactSource && original.source !== peekSource
        ? { ...original, ...localExample(original, settings) }
        : original
    if (isDirty && !window.confirm(replaceDraftCopy)) {
      return
    }
    replacePracticeDraft()
    focusSource()
    applySettings(settings)
    setReference("")
    setSelectedTemplateId(
      settings.orderContract === "structured-v1" ||
        template.source === peekSource
        ? ""
        : template.id,
    )
    setSelectedAdvancedId("")
    setSelectedStarterId("")
    setSelectedSampleId("")
    setSourceFormat(normalizeEditorSourceFormat(template.sourceFormat))
    setSource(template.source)
    setValidation(localPractice ? null : template.validation)
    if (localPractice) {
      setLabel(template.label)
      setNotes("")
    }
    setChecker(null)
    setValidationSource(template.source)
    setValidationSourceFormat(
      normalizeEditorSourceFormat(template.sourceFormat),
    )
    setIsDirty(false)
  }

  const applyStarter = (starter: WorkshopInitialData["starters"][number]) => {
    if (isDirty && !window.confirm(replaceDraftCopy)) {
      return
    }
    replacePracticeDraft()
    focusSource()
    setSelectedTemplateId("")
    applySettings(localPractice ? freshJSON : classic)
    setReference("")
    setSelectedStarterId(starter.id)
    setSelectedAdvancedId("")
    setSelectedSampleId("")
    setSourceFormat("typescript")
    setSource(starter.source)
    setValidation(localPractice ? null : starter.validation)
    setChecker(null)
    setValidationSource(starter.source)
    setValidationSourceFormat("typescript")
    setLabel(starter.name)
    setNotes(starter.description)
    setIsDirty(false)
  }

  const applyAdvanced = (
    advanced: WorkshopInitialData["advancedStrategies"][number],
  ) => {
    if (isDirty && !window.confirm(replaceDraftCopy)) {
      return
    }
    replacePracticeDraft()
    focusSource()
    setSelectedTemplateId("")
    setSelectedStarterId("")
    applySettings(localPractice ? freshJSON : classic)
    setReference("")
    setSelectedAdvancedId(advanced.id)
    setSelectedSampleId("")
    setSourceFormat("typescript")
    setSource(advanced.source)
    setValidation(localPractice ? null : advanced.validation)
    setChecker(null)
    setValidationSource(advanced.source)
    setValidationSourceFormat("typescript")
    setLabel(advanced.name)
    setNotes(advanced.description)
    setIsDirty(false)
    return true
  }

  const applySample = (sample: WorkshopSampleSummary) => {
    if (isDirty && !window.confirm(replaceDraftCopy)) {
      return
    }
    replacePracticeDraft()
    focusSource()
    setSelectedTemplateId("")
    setSelectedStarterId("")
    setSelectedAdvancedId("")
    applySettings(localPractice ? freshJSON : classic)
    setReference("")
    setSelectedSampleId(sample.id)
    setSourceFormat(normalizeEditorSourceFormat(sample.sourceFormat))
    setSource(sample.source)
    if (localPractice) {
      setLabel(sample.label)
      setNotes(sample.description)
    }
    setValidation(localPractice ? null : sample.validation)
    setChecker(null)
    setValidationSource(sample.source)
    setValidationSourceFormat(normalizeEditorSourceFormat(sample.sourceFormat))
    setIsDirty(false)
  }

  const onSourceChange = (nextSource: string) => {
    replacePracticeDraft()
    setSource(nextSource)
    setSelectedStarterId("")
    setSelectedAdvancedId("")
    if (!localPractice) {
      setValidationSource(source)
      setValidationSourceFormat(sourceFormat)
    }
    setIsDirty(true)
  }

  const editMetadata = (set: (value: string) => void, value: string) => {
    if (localPractice) {
      draftVersion.current++
      setSubmitMessage("")
      setSubmitError("")
      setIsDirty(true)
    }
    set(value)
  }

  const submitRevision = async (checked?: {
    source: string
    sourceFormat: WorkshopEditorSourceFormat
    label: string
    notes: string
  }) => {
    if (!checked && !submitEnabled) {
      return
    }
    const version = draftVersion.current
    setSubmitting(true)
    setSubmitError("")
    setSubmitMessage("")
    try {
      const response = await fetch("/api/workshop/revisions", {
        method: "POST",
        headers: accountHeaders,
        body: JSON.stringify({
          ...(checked ?? { source, sourceFormat, label, notes }),
          ...(localPractice ? { callbacks, coordinateMode } : {}),
          ...(structured ? { orderContract } : {}),
          ...(visibility !== "clear-v1" ? { visibility } : {}),
        }),
      })
      const body = (await response.json()) as {
        error?: string
        ok?: boolean
        revision?: WorkshopInitialData["revisions"][number]
        validation?: StrategyRevisionValidationReport
      }
      if (version !== draftVersion.current) return
      if (!response.ok || body.ok === false || !body.revision) {
        setValidation(body.validation ?? validation)
        setChecker(null)
        setSubmitError(body.error ?? "Revision submission failed.")
        return
      }
      setRevisions((current) => prependRevision(current, body.revision!))
      setSelectedRevisionId(body.revision.id)
      setValidation(body.validation ?? body.revision.validation)
      setChecker(null)
      setValidationSource(checked?.source ?? source)
      setValidationSourceFormat(checked?.sourceFormat ?? sourceFormat)
      if (localPractice) {
        if (isDirty) draft.clear()
        setIsDirty(false)
      }
      setSubmitMessage("Revision submitted")
      return body.revision
    } catch {
      if (version === draftVersion.current)
        setSubmitError("Could not submit the revision. Try again.")
    } finally {
      setSubmitting(false)
    }
  }

  const saveAccountRevision = async () => {
    if (!submitEnabled) {
      return
    }
    setAccountSaving(true)
    setAccountError("")
    setAccountMessage("")
    try {
      const response = await fetch("/api/account/revisions/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          source,
          sourceFormat,
          label,
          notes,
          ...(selectedStarterMatchesDraft && selectedStarter
            ? { starterId: selectedStarter.id }
            : {}),
          ...(selectedAdvancedMatchesDraft && selectedAdvanced
            ? { advancedId: selectedAdvanced.id }
            : {}),
        }),
      })
      const body = (await response.json()) as { error?: string }
      if (!response.ok) {
        setAccountError(body.error ?? "Account revision save failed.")
        return
      }
      setAccountMessage("Saved to competitive account")
    } finally {
      setAccountSaving(false)
    }
  }

  const forkStarter = async () => {
    if (!selectedStarter) {
      return
    }
    setForkingStarter(true)
    setAccountError("")
    setAccountMessage("")
    try {
      const response = await fetch("/api/account/starter-forks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ starterId: selectedStarter.id }),
      })
      const body = (await response.json()) as {
        error?: string
        revision?: { label?: string | undefined }
      }
      if (!response.ok || !body.revision) {
        setAccountError(body.error ?? "Starter fork failed.")
        return
      }
      setAccountMessage(`Forked ${body.revision.label ?? selectedStarter.name}`)
    } finally {
      setForkingStarter(false)
    }
  }

  const forkAdvanced = async () => {
    if (!selectedAdvanced) {
      return
    }
    setForkingAdvanced(true)
    setAccountError("")
    setAccountMessage("")
    try {
      const response = await fetch("/api/account/advanced-forks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ advancedId: selectedAdvanced.id }),
      })
      const body = (await response.json()) as {
        error?: string
        revision?: { label?: string | undefined }
      }
      if (!response.ok || !body.revision) {
        setAccountError(body.error ?? "Advanced seed fork failed.")
        return
      }
      setAccountMessage(
        `Forked ${body.revision.label ?? selectedAdvanced.name}`,
      )
    } finally {
      setForkingAdvanced(false)
    }
  }

  const loadRevisionSource = async (revisionId: string) => {
    if (isDirty && !window.confirm(replaceDraftCopy)) return
    const version = ++draftVersion.current
    const response = await fetch(getAccountRevisionSourceHref(revisionId), {
      cache: "no-store",
    }).catch(() => null)
    if (!response) {
      setSubmitError("Could not load this revision. Retry when connected.")
      return
    }
    const body = await response.text()
    if (draftVersion.current !== version) return
    if (!response.ok) {
      let error = "Revision source could not be loaded."
      try {
        const parsed = JSON.parse(body) as { error?: unknown }
        if (typeof parsed.error === "string") {
          error = parsed.error
        }
      } catch {
        if (body.trim()) {
          error = body.trim()
        }
      }
      setSubmitError(error)
      return
    }
    const saved = revisions.find((revision) => revision.id === revisionId)
    if (!saved) return
    replacePracticeDraft()
    if (
      (body === contactExample?.source ||
        (body === firstTemplate?.structuredSource &&
          settingsForRevision(revisionId).visibility !== "clear-v1")) &&
      editHint.current
    ) {
      window.requestAnimationFrame(() => {
        editHint.current?.focus({ preventScroll: true })
        editHint.current?.scrollIntoView({ block: "center" })
      })
    } else focusSource()
    setSelectedTemplateId("")
    setSelectedStarterId("")
    setSelectedAdvancedId("")
    setSelectedSampleId("")
    applySettings(settingsForRevision(revisionId))
    setSource(body)
    setReference(body)
    const language = normalizeEditorSourceFormat(saved.sourceFormat)
    setSourceFormat(language)
    setValidationSourceFormat(language)
    setValidation(null)
    setChecker(null)
    setValidationSource("")
    setLabel(saved.label ?? "Workshop revision")
    setNotes(saved.notes ?? "")
    setSelectedRevisionId(revisionId)
    setIsDirty(!localPractice)
  }

  const [readFailures, setReadFailures] = useState(0)
  const statusRequest = useRef(0)
  const refreshTestStatus = async (matchSetId = testResult?.matchSetId) => {
    if (!matchSetId) {
      return
    }
    const request = ++statusRequest.current
    try {
      const response = await fetch(
        `/api/workshop/tests/${encodeURIComponent(matchSetId)}`,
        { cache: "no-store", signal: AbortSignal.timeout(15000) },
      )
      if ([401, 403, 404].includes(response.status)) {
        if (request === statusRequest.current) {
          setReadFailures(-1)
          setTestError(
            "Status unavailable. Check your account and refresh status.",
          )
        }
        return
      }
      if (!response.ok) throw new Error()
      const body = (await response.json()) as SoloSummary
      if (body?.matchSetId !== matchSetId) throw new Error()
      if (request !== statusRequest.current) return
      setReadFailures(0)
      setTestError("")
      if (localPractice)
        setSolo((previous) =>
          previous.map((run) =>
            run.summary.matchSetId === matchSetId
              ? { ...run, summary: body }
              : run,
          ),
        )
      else setGauntlet(body)
    } catch {
      if (request !== statusRequest.current) return
      setReadFailures((count) => Math.max(0, count) + 1)
      setTestError("Showing the last known status. Reconnecting automatically…")
    }
  }

  const launchTest = async (run?: {
    revisionId: string
    opponentId: string
    presetId: string
    startingSide: PlayerSide
    initialInitiative: SoloInitiative
  }) => {
    if (!run && (!selectedRevision || !canLaunchTest)) {
      return
    }
    const revisionId = run?.revisionId ?? selectedRevision!.id
    const presetId = run?.presetId ?? selectedPresetId
    const opponentId = run?.opponentId ?? selectedOpponentId
    statusRequest.current++
    setReadFailures(0)
    setLaunchingTest(true)
    setTestError("")
    try {
      const response = await fetch("/api/workshop/tests", {
        method: "POST",
        headers: accountHeaders,
        body: JSON.stringify({
          revisionId,
          opponentId,
          presetId,
          ...(localPractice
            ? {
                startingSide: run?.startingSide ?? startingSide,
                initialInitiative: run?.initialInitiative ?? initialInitiative,
              }
            : {}),
        }),
      })
      const body = (await response.json()) as SoloSummary & {
        error?: string
      }
      if (!response.ok || !body) {
        setTestError(body?.error ?? "Test launch failed.")
        return
      }
      if (localPractice) {
        setReviewId(undefined)
        setSolo((previous) =>
          [
            {
              revisionId,
              arena: presetId === "smoke-v1" ? "Smoke" : "Standard Cross",
              summary: body,
            },
            ...previous,
          ].slice(0, 12),
        )
      } else setGauntlet(body)
      return true
    } catch {
      setTestError(
        "Could not confirm the launch. Reload history before retrying.",
      )
    } finally {
      setLaunchingTest(false)
    }
  }

  const disabledRun =
    !editorReady ||
    checking ||
    submitting ||
    launchingTest ||
    quick ||
    !!inFlight
  async function runDraft(repeat?: SoloRun) {
    if (disabledRun || runningQuick.current) return
    const input = { source, sourceFormat, label, notes }
    if (repeat) configure(repeat)
    const presetId = repeat
      ? repeat.arena === "Smoke"
        ? "smoke-v1"
        : "standard-v1"
      : selectedPresetId
    const opponentId = repeat
      ? soloOpponentId(
          soloSeat(repeat.summary.matches[0]!).opponent,
          repeat.summary.opponentRevisionId,
        )
      : selectedOpponentId
    runningQuick.current = true
    setQuick(true)
    launchPanel.current?.focus({ preventScroll: true })
    launchPanel.current?.scrollIntoView({ block: "start" })
    const version = draftVersion.current
    try {
      setQuickMessage("Validating in isolation…")
      if (
        !(await validateSource(input.source, input.sourceFormat)) ||
        version !== draftVersion.current
      ) {
        setQuickMessage(
          "Check the editor and validation messages before running.",
        )
        return
      }
      setQuickMessage("Saving an immutable revision…")
      const revision = await submitRevision(input)
      if (!revision || version !== draftVersion.current) {
        setQuickMessage("Submission stopped. Check the revision panel.")
        return
      }
      setQuickMessage("Queuing one Match…")
      const ok = await launchTest({
        revisionId: revision.id,
        opponentId,
        presetId,
        initialInitiative: repeat
          ? (repeat.summary.initialInitiative ?? "first")
          : initialInitiative,
        startingSide: repeat
          ? soloSeat(repeat.summary.matches[0]!).side
          : startingSide,
      })
      setQuickMessage(ok ? "" : "Check Practice Match for the launch status.")
    } finally {
      setQuick(false)
      runningQuick.current = false
    }
  }
  // An edit link can point to an earlier replay. Keep inspection and
  // "Test draft from this start" tied to that Match until the next launch.
  const reviewIndex = Math.max(
    0,
    solo.findIndex((run) => run.summary.matches[0]?.matchId === reviewId),
  )
  const reviewed = solo[reviewIndex]
  const recentMatch = reviewed?.summary.matches[0]
  const earlier = solo.slice(reviewIndex + 1)
  const prior = reviewed && previousSolo(reviewed, earlier)
  const notice = reviewed ? rematchNotice(reviewed, initialData.opponents) : ""
  const launchNotice =
    recentMatch &&
    soloSeat(recentMatch).opponent === "player:" + selectedOpponentId
      ? notice
      : ""
  const configure = (run: SoloRun) => {
    setStartingSide(soloSeat(run.summary.matches[0]!).side)
    setSelectedPresetId(run.arena === "Smoke" ? "smoke-v1" : "standard-v1")
    setInitialInitiative(run.summary.initialInitiative ?? "first")
    setSelectedOpponentId(
      soloOpponentId(
        soloSeat(run.summary.matches[0]!).opponent,
        run.summary.opponentRevisionId,
      ),
    )
  }
  const opened = useRef(false)
  useEffect(() => {
    if (!editorReady || opened.current) return
    opened.current = true
    const query = new URLSearchParams(window.location.search)
    const id = query.get("edit")
    if (!id) return
    const run = initialSolo?.find((r) => r.summary.matches[0]?.matchId === id)
    if (
      !run ||
      !accountHandle ||
      !revisions.some((r) => r.id === run.revisionId)
    ) {
      setQuickMessage(
        "This Match isn’t in your recent solo history. Choose a saved revision to practice.",
      )
      return
    }
    setReviewId(id)
    configure(run)
    void loadRevisionSource(run.revisionId)
    setQuickMessage(
      query.has("rematch")
        ? "Arena selected. Run the saved Strategy or edit a copy."
        : "Edit a copy to try another solo Match.",
    )
  }, [editorReady])
  useEffect(() => {
    if (!testResult || readFailures < 0 || launchingTest) return
    const delay = getTestRefreshDelay(testResult, localPractice)
    if (delay === null) return
    const timeout = window.setTimeout(
      () => {
        void refreshTestStatus(testResult.matchSetId)
      },
      Math.min(15000, delay * 2 ** readFailures),
    )
    return () => window.clearTimeout(timeout)
  }, [localPractice, testResult, readFailures, launchingTest])

  const soloResult = (
    { revisionId, arena, summary }: SoloRun,
    current: boolean,
  ) => {
    const match = summary.matches[0]
    if (!match) return null
    const opponent = soloOpponentLabel(
      soloOpponentId(soloSeat(match).opponent, summary.opponentRevisionId),
    )
    const saved = revisions.find((r) => r.id === revisionId)
    const revision = saved?.label || "Revision " + revisionId.slice(-8)
    return (
      <div className={styles.solo} key={summary.matchSetId}>
        <strong>
          {soloOutcome(match)} · vs {opponent}
        </strong>
        <span>
          {revision} · {arena} · {soloSeat(match).team} ({soloSeat(match).side})
          · {summary.initialInitiative ?? "first"} initiative ·{" "}
          {revisionLabel(revisionId)}
        </span>
        {canOpenReplay(match) && (
          <a
            href={
              getReplayHref(match.matchId) +
              (localPractice ? "?view=player" : "")
            }
          >
            {current ? "Open replay" : "Replay"}
          </a>
        )}
        {current && !isTerminalTestStatus(summary.status) && (
          <button
            type="button"
            onClick={() => void refreshTestStatus(summary.matchSetId)}
          >
            Refresh status
          </button>
        )}
        <details>
          <summary>Details</summary>
          <p className={current ? "workshop-test-status" : undefined}>
            {getTestStatusCopy(summary.status)}
          </p>
          <p>MatchSet ID: {summary.matchSetId}</p>
          <p>Match ID: {match.matchId}</p>
        </details>
      </div>
    )
  }

  const workshop = (
    <main
      id={localPractice ? "private-workshop" : undefined}
      className={
        localPractice ? `workshop-shell ${styles.practice}` : "workshop-shell"
      }
    >
      {localPractice && (
        <a href="#strategy-source" className={styles.skip}>
          Skip to editor
        </a>
      )}
      {room && (
        <p className="app-panel">
          Validate and submit a revision, then choose it in the room.{" "}
          <a href={roomHref(room)}>Return to room</a>
        </p>
      )}
      {localPractice && accountHandle && (
        <section
          ref={launchPanel}
          tabIndex={-1}
          className={styles.first}
          aria-label="Solo practice"
        >
          <div className={styles.intro}>
            {!recentMatch && startingSide === "bottom" && isScoutOpening && (
              <ScoutExample />
            )}
            <div>
              <strong aria-live="polite">
                {quick
                  ? "Preparing your Match"
                  : inFlight
                    ? "Soldiers in play"
                    : recentMatch
                      ? soloOutcome(recentMatch) + " · " + reviewed?.arena
                      : "Your first Match"}
              </strong>
              {quick ? null : recentMatch && reviewed ? (
                <p>
                  {soloOpponentLabel(
                    soloOpponentId(
                      soloSeat(recentMatch).opponent,
                      reviewed.summary.opponentRevisionId,
                    ),
                  )}{" "}
                  · {revisionLabel(reviewed.revisionId)} · You play{" "}
                  {soloSeat(recentMatch).team} ({soloSeat(recentMatch).side})
                  and act {reviewed.summary.initialInitiative ?? "first"}.{" "}
                  {inFlight
                    ? "This can take a minute. The replay will appear here."
                    : recentMatch.status === "failed_system"
                      ? "System failure. No result. Try again when the service recovers."
                      : ""}
                </p>
              ) : (
                <p>
                  {isScoutOpening && startingSide === "bottom"
                    ? "On Standard Cross, a stone hides three squares. What will Scout see after stepping right?"
                    : isVanguard
                      ? "Play Vanguard Pressure on Smoke against trained Reckless."
                      : "Save & run plays the code in your editor against the selected opponent."}{" "}
                  <span className={styles.settingLine}>
                    {settingsLabel({
                      orderContract,
                      visibility,
                      callbacks,
                      coordinateMode,
                    })}{" "}
                    · Unranked
                  </span>
                </p>
              )}
              {recentMatch &&
                canOpenReplay(recentMatch) &&
                !quick &&
                !inFlight &&
                !notice &&
                !prior && (
                  <p className={styles.next}>
                    {isDirty
                      ? "Your edits are in the draft."
                      : "Edit a copy, then save and run it."}{" "}
                    Use the same arena, side, initiative and opponent to compare
                    revisions.
                  </p>
                )}
              {quickMessage && <p role="status">{quickMessage}</p>}
              {draft.status && <p>{draft.status}</p>}
            </div>
          </div>
          <div className={styles.links}>
            <StartingSide
              standard={selectedPresetId === "standard-v1"}
              side={startingSide}
              initiative={initialInitiative}
              onInitiative={setInitialInitiative}
              onChange={setStartingSide}
              disabled={!editorReady || quick || launchingTest}
            />
            {draft.saved && !isDirty && (
              <>
                <button
                  disabled={disabledRun}
                  onClick={() => {
                    const item = draft.saved!
                    setReference("")
                    onSourceChange(item.source)
                    setCallbacks(item.callbacks ?? "classic")
                    setCoordinateMode(item.coordinateMode ?? "global-v1")
                    setVisibility(item.visibility ?? "clear-v1")
                    setOrderContract(item.orderContract ?? "json-v1")
                    setSourceFormat(item.sourceFormat)
                    setLabel(item.label)
                    setNotes(item.notes)
                    focusSource()
                  }}
                >
                  Recover draft
                </button>
                <button
                  onClick={() => {
                    if (window.confirm("Discard the recovered draft?"))
                      draft.clear()
                  }}
                >
                  Discard draft
                </button>
              </>
            )}
            {!quick && recentMatch && canOpenReplay(recentMatch) && (
              <a href={getReplayHref(recentMatch.matchId) + "?view=player"}>
                {reviewIndex
                  ? "Watch selected Match →"
                  : "Watch latest Match →"}
              </a>
            )}
            {(isScoutOpening ||
              (isVanguard &&
                selectedPresetId === "smoke-v1" &&
                selectedOpponentId === "opponent:reckless")) &&
              !isDirty &&
              (!recentMatch || (starter && !submitted)) && (
                <button
                  className="primary"
                  disabled={disabledRun}
                  onClick={() => void runDraft()}
                >
                  {isScoutOpening
                    ? "Run Scout vs Cautious"
                    : "Run Vanguard vs Reckless"}
                </button>
              )}
            {reviewed && recentMatch && !isDirty && !inFlight && !quick && (
              <button
                className={prior ? undefined : "primary"}
                disabled={disabledRun}
                onClick={() => {
                  configure(reviewed)
                  void loadRevisionSource(reviewed.revisionId)
                }}
              >
                {reviewIndex
                  ? "Edit selected Strategy"
                  : "Edit latest Strategy"}
              </button>
            )}
            <div className={styles.shortcuts}>
              <a href="#strategy-source">Code</a>
              <a href="#strategy-settings">Setup</a>
              <a href="#practice-match">Practice</a>
              <a href="/workshop/coach">Coach your team →</a>
            </div>
            {isScoutOpening && !recentMatch && !isDirty && (
              <small>
                Saves your TypeScript revision and starts one Match.
              </small>
            )}
          </div>
          {reviewed && recentMatch && canOpenReplay(recentMatch) && (
            <Inspect
              key={recentMatch.matchId}
              id={recentMatch.matchId}
              prior={prior?.summary.matches[0]?.matchId}
              crossSetting={
                !!prior &&
                prior.summary.opponentRevisionId !==
                  reviewed.summary.opponentRevisionId
              }
              hasEarlier={earlier.length > 0}
              notice={notice}
              onTest={() => void runDraft(reviewed)}
              disabled={disabledRun}
              pending={quick}
            />
          )}
        </section>
      )}
      <div className="workshop-grid">
        <section className="workshop-center workshop-stack">
          <section
            className="workshop-panel workshop-stack workshop-editor-panel"
            id={localPractice ? "draft-editor" : undefined}
            tabIndex={localPractice ? -1 : undefined}
          >
            <div className={localPractice ? styles.toolbar : "workshop-row"}>
              <div>
                <h2 className="workshop-heading">Editor</h2>
                {localPractice && isDirty && (
                  <span className="workshop-chip">Unsaved changes</span>
                )}
                <span
                  className={`workshop-chip ${getDraftStatusClass(draftState)}`}
                >
                  {draftStatus}
                </span>
              </div>
              <button
                type="button"
                disabled={
                  localPractice &&
                  (!editorReady || checking || submitting || submitted)
                }
                onClick={() => void validateSource()}
              >
                Validate source
              </button>
            </div>
            {localPractice && accountHandle && (
              <div ref={editHint} tabIndex={-1} className={styles.suggestion}>
                {isScout &&
                  sourceFormat === "typescript" &&
                  visibility !== "clear-v1" && (
                    <>
                      <span>
                        <strong>Peek or stay?</strong> Signal 1 steps right if
                        open beside cover. Try 2 to face the blocker instead.
                      </span>
                      <button
                        disabled={disabledRun}
                        onClick={() => {
                          setReference(source)
                          onSourceChange(
                            source.replace("signal: 1", "signal: 2"),
                          )
                          setLabel("Scout · face cover")
                          focusSource(4)
                        }}
                      >
                        Change signal to 2
                      </button>
                    </>
                  )}
                {contactExample &&
                  sourceFormat === "typescript" &&
                  source === contactExample.source && (
                    <>
                      <strong>What if you race for the center?</strong>
                      <span>
                        Change centerBias from 1 to 8 to favor the middle. Run
                        both versions and compare which Soldier moves first in
                        Round 3.
                      </span>
                      <button
                        disabled={quick || submitting}
                        onClick={() => {
                          const next = source.replace(
                            '"centerBias": 1',
                            '"centerBias": 8',
                          )
                          setReference(source)
                          onSourceChange(next)
                          setLabel("Vanguard · center 8")
                          focusSource(
                            next
                              .slice(0, next.indexOf('"centerBias"'))
                              .split("\n").length,
                            17,
                          )
                        }}
                      >
                        Change centerBias to 8
                      </button>
                    </>
                  )}
              </div>
            )}
            {localPractice &&
              firstProblem &&
              !validationIsStale &&
              !checking && (
                <div className={styles.problem} role="alert">
                  <strong>
                    {firstProblem.message.replace(
                      /^Strategy source failed to transpile: /,
                      "",
                    )}
                  </strong>
                  {"line" in firstProblem &&
                    lineJump(firstProblem.line, firstProblem.column)}
                </div>
              )}
            {localPractice && (
              <>
                <SourceHelp language={sourceFormat} insert={insert} />
                {completion !== null && (
                  <Completion
                    key={sourceFormat}
                    language={sourceFormat}
                    prefix={completion}
                    insert={insert}
                    close={() => {
                      setCompletion(null)
                      sourceEditor.current?.focus()
                    }}
                  />
                )}
                {reference && isDirty && (
                  <Diff before={reference} after={source} />
                )}
                <label className={styles.wrap}>
                  <input
                    type="checkbox"
                    checked={wrap}
                    onChange={(event) => setWrap(event.target.checked)}
                  />{" "}
                  Wrap lines
                </label>
                <div
                  className={styles.source}
                  style={{ tabSize: sourceFormat === "typescript" ? 2 : 4 }}
                >
                  {/* Match textarea line breaks without writing wrap characters into source. */}
                  <div
                    aria-hidden="true"
                    className={styles.gutter}
                    ref={gutter}
                    style={{ whiteSpace: wrap ? "pre-wrap" : "pre" }}
                  >
                    {source.split("\n").map((text, index) => (
                      <div key={index} data-line={index + 1}>
                        {text ? paint(text, sourceFormat === "python") : " "}
                      </div>
                    ))}
                  </div>
                  <textarea
                    id="strategy-source"
                    ref={sourceEditor}
                    className="editor-frame workshop-source"
                    aria-label="Strategy source"
                    readOnly={!editorReady || quick || submitting}
                    autoCapitalize="off"
                    autoCorrect="off"
                    autoComplete="off"
                    data-language={sourceFormat}
                    style={{ tabSize: sourceFormat === "typescript" ? 2 : 4 }}
                    onKeyDown={(event) => {
                      if (
                        event.ctrlKey &&
                        event.code === "Space" &&
                        !event.currentTarget.readOnly
                      ) {
                        event.preventDefault()
                        setCompletion(
                          source
                            .slice(0, event.currentTarget.selectionStart)
                            .match(/[\w.]*$/)?.[0] ?? "",
                        )
                        return
                      }
                      if (
                        event.key !== "Enter" ||
                        event.nativeEvent.isComposing ||
                        !editorReady
                      )
                        return
                      const editor = event.currentTarget
                      const line =
                        source
                          .slice(0, editor.selectionStart)
                          .split("\n")
                          .pop() ?? ""
                      const indent = line.match(/^\s*/)?.[0] ?? ""
                      const block = line
                        .trimEnd()
                        .endsWith(sourceFormat === "python" ? ":" : "{")
                      if (!indent && !block) return
                      const pad = block
                        ? " ".repeat(sourceFormat === "typescript" ? 2 : 4)
                        : ""
                      event.preventDefault()
                      editor.setRangeText(
                        "\n" + indent + pad,
                        editor.selectionStart,
                        editor.selectionEnd,
                        "end",
                      )
                      onSourceChange(editor.value)
                    }}
                    spellCheck={false}
                    wrap={wrap ? "soft" : "off"}
                    value={source}
                    onChange={(event) => onSourceChange(event.target.value)}
                  />
                </div>
              </>
            )}
            {localPractice && accountHandle && (
              <div className={styles.run}>
                <button
                  className="primary"
                  disabled={disabledRun}
                  onClick={() => void runDraft()}
                >
                  Save &amp; run · {soloOpponentLabel(selectedOpponentId)} /{" "}
                  {selectedPresetId === "smoke-v1" ? "Smoke" : "Standard Cross"}
                </button>
                <span>
                  {launchNotice ||
                    (startingSide === "top" ? "Position B" : "Position A") +
                      " and act " +
                      initialInitiative +
                      "."}
                </span>
              </div>
            )}
            {localPractice && (
              <>
                <Playground
                  key={cycleEditor.version}
                  recorded={cycleEditor.data}
                  clearCycle={() =>
                    setCycleEditor((prev) => ({ version: prev.version + 1 }))
                  }
                  handle={accountHandle ?? ""}
                  draft={{
                    source,
                    sourceFormat,
                    callbacks,
                    coordinateMode,
                    visibility,
                    orderContract,
                  }}
                  revisions={accountHandle ? revisions : []}
                  locked={!editorReady || quick || submitting}
                  loadExample={(program, title) => {
                    if (
                      (isDirty || draft.saved) &&
                      !window.confirm(replaceDraftCopy)
                    )
                      return false
                    setReference("")
                    onSourceChange(program.source)
                    setSelectedTemplateId("")
                    setSelectedSampleId("")
                    setSourceFormat(program.sourceFormat)
                    applySettings(program)
                    setLabel(title)
                    setNotes("")
                    focusSource()
                    return true
                  }}
                />
                <div
                  id="strategy-settings"
                  className={styles.settings}
                  tabIndex={-1}
                >
                  <h3>Strategy setup</h3>
                  {callbacks === "classic" ? (
                    <button
                      type="button"
                      disabled={!editorReady || quick || submitting || checking}
                      onClick={() =>
                        portDraft({
                          orderContract,
                          visibility,
                          coordinateMode,
                          callbacks: "author-v1",
                        })
                      }
                    >
                      Port a copy to Author v1
                    </button>
                  ) : (
                    <>
                      <p>
                        Author v1 · A return MOVE can succeed without earning
                        Advance credit. Check{" "}
                        <code>hasAdvancedThisActivation</code> before the Round
                        ends.
                      </p>
                      <details className={styles.guide}>
                        <summary>Author v1 inputs and Advance rules</summary>
                        <p>{authorGuide}</p>
                      </details>
                    </>
                  )}
                  {sourceFormat === "typescript" && (
                    <details>
                      <summary>Optional geometry helpers</summary>
                      <p>
                        Use distanceToEdge(input.self.position,
                        input.boardBounds) for the nearest edge. Zero means on
                        the edge. step and behind can give points outside the
                        board. cellAt returns null outside the grid and
                        preserves UNKNOWN and WALL.
                      </p>
                      <button
                        type="button"
                        disabled={
                          !editorReady ||
                          quick ||
                          submitting ||
                          checking ||
                          source.includes("function cellsFor(")
                        }
                        onClick={() => {
                          onSourceChange(source + "\n\n" + geometry)
                          focusSource(source.split("\n").length + 2)
                        }}
                      >
                        Append geometry helpers
                      </button>
                    </details>
                  )}
                  <p className="workshop-muted">
                    {coordinateMode === "relative-v1"
                      ? "Player coordinates · You start at the bottom facing UP in either position. RIGHT increases x. UP decreases y."
                      : "Global coordinates · Position A faces UP and Position B faces DOWN. Remove any side-based inversions before playing a player-relative copy."}
                  </p>
                  <button
                    type="button"
                    disabled={!editorReady || quick || submitting || checking}
                    onClick={() =>
                      portDraft({
                        orderContract,
                        visibility,
                        callbacks,
                        coordinateMode:
                          coordinateMode === "global-v1"
                            ? "relative-v1"
                            : "global-v1",
                      })
                    }
                  >
                    Port a copy to{" "}
                    {coordinateMode === "relative-v1" ? "global" : "player"}{" "}
                    coordinates
                  </button>
                  <p className="workshop-muted">
                    Changing language or order format replaces your code. To
                    port a copy, use Keep code below.
                  </p>
                  <label>
                    <span className="workshop-label">Strategy language</span>
                    <select
                      autoComplete="off"
                      value={sourceFormat}
                      disabled={!editorReady || quick || submitting}
                      onChange={(event) => {
                        const starter = initialData.templates.find(
                          (item) => item.sourceFormat === event.target.value,
                        )
                        if (starter)
                          applyTemplate(starter, {
                            orderContract,
                            visibility,
                            callbacks,
                            coordinateMode,
                          })
                      }}
                    >
                      {WORKSHOP_EDITOR_SOURCE_FORMATS.map((format) => (
                        <option key={format} value={format}>
                          {sourceFormatLanguageLabel(format)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="workshop-label">Order format</span>
                    <select
                      autoComplete="off"
                      value={orderContract}
                      disabled={!editorReady || quick || submitting}
                      onChange={(e) => {
                        const example = initialData.templates.find(
                          (t) => t.sourceFormat === sourceFormat,
                        )
                        if (example)
                          applyTemplate(example, {
                            callbacks,
                            coordinateMode,
                            orderContract:
                              e.target.value === "structured-v1"
                                ? "structured-v1"
                                : "json-v1",
                            visibility,
                          })
                      }}
                    >
                      <option value="json-v1">JSON</option>
                      <option value="structured-v1">Structured orders</option>
                    </select>
                  </label>
                  <label>
                    <span className="workshop-label">Visibility</span>
                    <select
                      autoComplete="off"
                      value={visibility}
                      disabled={!editorReady || quick || submitting}
                      onChange={(e) => {
                        const next = e.target.value
                        if (!isLocalVisibility(next)) return
                        portDraft({
                          orderContract,
                          callbacks,
                          coordinateMode,
                          visibility: next,
                        })
                      }}
                    >
                      {Object.entries(visibilityLabels).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="workshop-row">
                  <button
                    type="button"
                    disabled={!editorReady || quick || submitting}
                    onClick={() => {
                      const template = initialData.templates.find(
                        (t) => t.sourceFormat === sourceFormat,
                      )
                      if (template) applyTemplate(template, newStrategy)
                    }}
                  >
                    New Scout · Structured orders · Stone cover
                  </button>
                </div>
                <details className={styles.guide}>
                  <summary>
                    Orders and sight{" "}
                    {visibility !== "clear-v1" && "· Load Peek"}
                  </summary>
                  <p className="workshop-muted">
                    {visibility === "clear-v1"
                      ? "Clear shows all 25 cells."
                      : visibility === "stone-cover-v1"
                        ? "Adjacent terrain stones and STONE Soldiers on either side block sight."
                        : "Adjacent terrain stones and all STONE and ACTIVE Soldiers on either side block sight."}{" "}
                    The commander sees the whole board at Round selection.{" "}
                    {visibility !== "clear-v1" && (
                      <>
                        A <code>?</code> in the Soldier’s view means UNKNOWN.
                        That square may be occupied.{" "}
                      </>
                    )}
                    Changing visibility keeps your code.
                  </p>

                  {visibility !== "clear-v1" && (
                    <div className={styles.hint}>
                      <span>
                        Each Cycle, look for <code>UNKNOWN</code> on the outer
                        ring of the 5×5 grid. A straight blocker hides three
                        cells behind it, a diagonal hides one. Walls stay
                        visible. A hidden square may be empty or occupied.
                      </span>
                      <span>
                        {isScout
                          ? "Scout uses 1 to try a step right beside vertical cover and 2 to face it."
                          : "Peek tries to sidestep when it cannot see two squares ahead."}
                      </span>
                      <button
                        type="button"
                        disabled={!editorReady || quick || submitting}
                        onClick={() => {
                          const ts = initialData.templates.find(
                            (t) => t.sourceFormat === "typescript",
                          )
                          if (ts)
                            applyTemplate(
                              {
                                ...ts,
                                source: peekSource,
                                structuredSource: peekSource,
                                label: "Peek · TypeScript",
                              },
                              {
                                orderContract,
                                visibility,
                                callbacks,
                                coordinateMode,
                              },
                            )
                        }}
                      >
                        Load Peek · TypeScript
                      </button>
                    </div>
                  )}
                  <p className="workshop-muted">
                    Each Round activates 1, 2, 3 or 4 Soldiers, or all your
                    ACTIVE Soldiers if fewer remain. Missing orders go to
                    unselected ACTIVE Soldiers in number order. Their
                    SoldierBrain must handle an omitted objective.
                  </p>
                  {structured ? (
                    <div className={styles.hint}>
                      <span>
                        <strong>Structured orders.</strong> Each soldierId can
                        have an optional objective with exactly three integers.
                        Use targetX and targetY inside the current board,
                        including its edges, and signal from 0 to 15. Omit
                        objective for no advice. Null, extra fields, fractions
                        and strings fail.
                      </span>
                      <span>
                        You define the signal. The target stays fixed while the
                        grid refreshes each Cycle. Validate source checks Blue’s
                        first Smoke selection. Later orders are checked during
                        play.
                      </span>
                    </div>
                  ) : (
                    <p className="workshop-muted">
                      An optional JSON objective can use up to 1,024 bytes. The
                      format menu loads a fresh example.
                    </p>
                  )}
                </details>
                {isScout &&
                  (!accountHandle || sourceFormat !== "typescript") && (
                    <p>
                      Scout aims for (5,5). Signal 1 tries a step right beside
                      vertical cover. Try 2 to face the blocker instead.
                    </p>
                  )}
                <div className="workshop-row">
                  <button
                    type="button"
                    disabled={!editorReady || quick || submitting || checking}
                    onClick={() => {
                      portDraft({
                        callbacks,
                        coordinateMode,
                        orderContract: structured ? "json-v1" : "structured-v1",
                        visibility,
                      })
                    }}
                  >
                    Keep code and switch to{" "}
                    {structured ? "JSON" : "Structured orders"}
                  </button>
                </div>
                <p className="workshop-muted">
                  {sourceFormat === "typescript"
                    ? "Export selectActivations and soldierBrain on the default object."
                    : sourceFormat === "python"
                      ? "Define select_activations and soldier_brain. Use four spaces for indentation."
                      : `${sourceFormatLanguageLabel(sourceFormat)} compiles to WASI. Read one JSON request from stdin and write one response to stdout. Allow up to 45 seconds for validation.`}
                </p>
              </>
            )}
            {localPractice && (
              <details className={styles.guide}>
                <summary>Starting side and memory</summary>
                <p>{memoryGuide}</p>
                <p>
                  Return <code>input.soldierMemory</code> unchanged to keep it.
                  Check explicitly for null (None in Python) so you preserve
                  false, zero and empty strings.
                </p>
              </details>
            )}
            {localPractice && initialData.soldierTraining && (
              <details className={styles.guide}>
                <summary>Soldier training · TypeScript</summary>
                <div className={styles.hint}>
                  <span>
                    Load an editable copy of a solo opponent. Cautious holds the
                    interior. Reckless chases contact. Both check the ledge
                    before moving. Try changing <code>pressure</code> or{" "}
                    <code>edge</code> in the weights.
                  </span>
                  <div className="workshop-row">
                    {initialData.templates
                      .filter(
                        (t) =>
                          t.id === "template:cautious" ||
                          t.id === "template:reckless",
                      )
                      .map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          disabled={!editorReady || quick || submitting}
                          onClick={() =>
                            applyTemplate(
                              t,
                              {
                                orderContract,
                                visibility,
                                callbacks,
                                coordinateMode,
                              },
                              true,
                            )
                          }
                        >
                          Load {t.label}
                        </button>
                      ))}
                  </div>
                  {sourceFormat === "typescript" && (
                    <>
                      <span>
                        To keep your code, append the helper below your draft.
                        In <code>soldierBrain</code>, use{" "}
                        <code>return trainedStep(input)</code> as a fallback. It
                        uses SoldierMemory for attempted Pushes. Your own
                        Actions still take priority.
                      </span>
                      <button
                        type="button"
                        disabled={
                          !editorReady ||
                          quick ||
                          submitting ||
                          /function\s+trainedStep\b/.test(source)
                        }
                        onClick={() => {
                          onSourceChange(
                            source + "\n\n" + initialData.soldierTraining,
                          )
                          focusSource(source.split("\n").length + 2)
                        }}
                      >
                        {/function\s+trainedStep\b/.test(source)
                          ? "Helper included"
                          : "Append trainedStep"}
                      </button>
                    </>
                  )}
                </div>
              </details>
            )}
            {localPractice &&
              !structured &&
              sourceFormat === "typescript" &&
              contactExample &&
              source !== contactExample.source &&
              !source.includes('"doctrine": "vanguard-pressure"') && (
                <div className="workshop-row">
                  <p className="workshop-muted">
                    Load Vanguard Pressure to move into contact, then validate,
                    submit and launch a test against Reckless.
                  </p>
                  <button
                    type="button"
                    disabled={!editorReady || quick || submitting}
                    onClick={() => {
                      if (applyAdvanced(contactExample) && accountHandle) {
                        setSelectedOpponentId("opponent:reckless")
                        setSelectedPresetId("smoke-v1")
                      }
                    }}
                  >
                    Load {contactExample.name} · JSON · Clear
                  </button>
                </div>
              )}
            {!localPractice && (
              <div className="segmented-control" aria-label="Strategy language">
                {WORKSHOP_EDITOR_SOURCE_FORMATS.map((format) => (
                  <button
                    className={sourceFormat === format ? "active" : ""}
                    key={format}
                    type="button"
                    onClick={() => setSourceFormat(format)}
                  >
                    {sourceFormatShortLabel(format)}
                  </button>
                ))}
              </div>
            )}
            {!localPractice && sourceFormatRuntimeCue(sourceFormat) ? (
              <p className="workshop-muted">
                {sourceFormatRuntimeCue(sourceFormat)}
              </p>
            ) : null}
            {!localPractice && (
              <StrategySourceEditor
                language={sourceFormat}
                value={source}
                onChange={onSourceChange}
              />
            )}
          </section>

          {localPractice &&
            (!canCompareSeries ? (
              <section
                className="workshop-panel series-panel"
                id="practice-series"
              >
                <h2 className="workshop-heading">
                  {settingsLabel(practiceSettings)}
                </h2>
                <p>
                  Play a preset or your own revision in a single Match, or pair
                  two revisions with matching orders and visibility in{" "}
                  <a href="/competitions">Competitions</a>. Practice series use
                  JSON and Clear. Select a compatible saved revision or load a
                  fresh example, then validate and submit it.
                </p>
                <button
                  disabled={disabledRun}
                  onClick={() => {
                    const template = initialData.templates.find(
                      (t) => t.sourceFormat === sourceFormat,
                    )
                    if (template) applyTemplate(template, freshJSON)
                  }}
                >
                  Load JSON / Clear starter
                </button>
              </section>
            ) : (
              <PracticeSeriesPanel
                signedIn={Boolean(accountHandle)}
                presetId={selectedPresetId}
                onPresetChange={setSelectedPresetId}
                opponents={practiceOpponents}
                revision={selectedRevision}
                enabled={practiceLaunch.enabled}
                message={practiceLaunch.message}
                revisions={revisions}
              />
            ))}
          <section
            className="workshop-panel workshop-validation-panel"
            hidden={localPractice && !validation && !checker && !checking}
          >
            <h2 className="workshop-heading">Validation</h2>
            <p>
              {draftStatus} ·{" "}
              {checkerDiagnostics.filter((issue) => issue.severity === "error")
                .length ||
                displayedValidation?.errors.length ||
                0}{" "}
              errors ·{" "}
              {checkerDiagnostics.filter(
                (issue) => issue.severity === "warning",
              ).length ||
                displayedValidation?.warnings.length ||
                0}{" "}
              warnings
            </p>
            <p aria-live="polite" role="status">
              {draftStatus}
            </p>
            {validationIsStale ? (
              <div className="validation-empty warning">
                <p>Previous check is stale</p>
                <p className="workshop-muted">
                  Validate this draft before submitting.
                </p>
              </div>
            ) : null}
            {currentChecker?.runtimeService.publicReason ? (
              <div className="validation-empty warning">
                <p>Runtime-service unavailable</p>
                <p className="workshop-muted">
                  {currentChecker.runtimeService.publicReason}
                </p>
              </div>
            ) : null}
            {currentChecker?.toolchain.publicReason ? (
              <div className="validation-empty warning">
                <p>{currentChecker.language.label} toolchain unavailable</p>
                <p className="workshop-muted">
                  {currentChecker.toolchain.publicReason}
                </p>
              </div>
            ) : null}
            {localPractice ? null : currentValidation?.valid ? (
              <div className="validation-empty">
                <p>Ready to submit</p>
                <p className="workshop-muted">
                  Submit and save will revalidate this source.
                </p>
              </div>
            ) : null}
            {checkerDiagnostics.length ? (
              <ul
                className="validation-list"
                data-testid="workshop-checker-diagnostic-list"
              >
                {checkerDiagnostics.map((diagnostic, index) => (
                  <li
                    className={`validation-row ${diagnostic.severity === "warning" ? "warning" : ""}`}
                    data-testid="workshop-checker-diagnostic-row"
                    data-validation-code={diagnostic.code}
                    data-validation-category={diagnostic.category}
                    key={`${diagnostic.code}-${diagnostic.category}-${index}`}
                  >
                    {localPractice ? (
                      <details>
                        <summary>Technical details</summary>{" "}
                        <span className="validation-code">
                          {formatCheckerDiagnosticHeading(diagnostic)}
                        </span>
                        <span>{diagnostic.actionability}</span>
                      </details>
                    ) : (
                      <span className="validation-code">
                        {formatCheckerDiagnosticHeading(diagnostic)}
                      </span>
                    )}{" "}
                    {(() => {
                      const guidance =
                        formatCheckerDiagnosticGuidance(diagnostic)
                      return (
                        <>
                          <span>Constraint: {guidance.constraint}</span>
                          {guidance.message === guidance.constraint ? null : (
                            <span>{guidance.message}</span>
                          )}
                          {guidance.remediation ? (
                            <span>Next: {guidance.remediation}</span>
                          ) : null}
                          {!localPractice && (
                            <span>Action: {guidance.actionability}</span>
                          )}
                          {guidance.reference ? (
                            <span>Reference: {guidance.reference}</span>
                          ) : null}
                          {localPractice ? (
                            lineJump(diagnostic.line, diagnostic.column)
                          ) : diagnostic.line ? (
                            <span>
                              Line/column: {diagnostic.line}
                              {diagnostic.column ? `:${diagnostic.column}` : ""}
                            </span>
                          ) : null}
                        </>
                      )
                    })()}
                  </li>
                ))}
              </ul>
            ) : null}
            {validationIssues.length ? (
              <ul
                className="validation-list"
                data-testid="workshop-validation-guidance-list"
              >
                {validationIssues.map((issue, index) => (
                  <li
                    className={`validation-row ${issue.severity === "warning" ? "warning" : ""}`}
                    data-testid="workshop-validation-guidance-row"
                    data-validation-code={issue.code}
                    key={`${issue.code}-${index}`}
                  >
                    {localPractice ? (
                      <details>
                        <summary>Technical details</summary>{" "}
                        <span className="validation-code">
                          {formatValidationIssueHeading(issue)}
                        </span>
                      </details>
                    ) : (
                      <span className="validation-code">
                        {formatValidationIssueHeading(issue)}
                      </span>
                    )}{" "}
                    {(() => {
                      const guidance = formatValidationIssueGuidance(issue)
                      return (
                        <>
                          <span>Constraint: {guidance.constraint}</span>
                          {guidance.message === guidance.constraint ? null : (
                            <span>{guidance.message}</span>
                          )}
                          {guidance.remediation ? (
                            <span>Next: {guidance.remediation}</span>
                          ) : null}
                          {guidance.reference ? (
                            <span>Reference: {guidance.reference}</span>
                          ) : null}
                        </>
                      )
                    })()}
                  </li>
                ))}
              </ul>
            ) : null}
            {displayedValidation ? (
              <details>
                <summary>Advanced details</summary>
                <dl className="details-grid">
                  <dt>sourceBytes</dt>
                  <dd>{displayedValidation.sourceBytes}</dd>
                  <dt>sourceHash</dt>
                  <dd>{displayedValidation.sourceHash}</dd>
                  {displayedChecker ? (
                    <>
                      <dt>checkerStatus</dt>
                      <dd>{displayedChecker.status}</dd>
                      <dt>provider</dt>
                      <dd>{displayedChecker.language.providerId}</dd>
                      <dt>artifact</dt>
                      <dd>{displayedChecker.artifact.state}</dd>
                    </>
                  ) : null}
                </dl>
              </details>
            ) : null}
          </section>
        </section>

        <aside className="workshop-left workshop-stack">
          <section className="workshop-panel workshop-header-panel">
            <div className="workshop-row">
              <div>
                {!localPractice && (
                  <p className="workshop-muted">Coward's Game</p>
                )}
                <h1 className="workshop-title">Strategy Workshop</h1>
              </div>
              <span
                className={`workshop-chip ${getDraftStatusClass(draftState)}`}
              >
                {localPractice
                  ? draftStatus
                  : draftState === "valid"
                    ? "Valid"
                    : draftState === "invalid"
                      ? "Invalid"
                      : draftState === "stale"
                        ? "Stale"
                        : draftState === "unavailable"
                          ? "Unavailable"
                          : "Draft"}
              </span>
            </div>
            <p className="workshop-muted">
              {localPractice
                ? accountHandle
                  ? `@${accountHandle} · Unranked practice`
                  : "Single-user practice · Sign in to save privately"
                : "Local Player"}
            </p>
            {localPractice && !accountHandle && (
              <nav className={styles.links} aria-label="Player">
                <a href="/auth/sign-in">Sign in</a>
                <a href="/auth/sign-up">Create account</a>
              </nav>
            )}
          </section>
          <section
            className="workshop-panel workshop-revision-panel"
            hidden={localPractice && !revisions.length}
          >
            <div className="workshop-row">
              <h2 className="workshop-heading">Revision history</h2>
              {!localPractice && <span className="workshop-chip">Compare</span>}
            </div>
            {revisions.length === 0 ? (
              <>
                <p>No revisions yet</p>
                <p className="workshop-muted">
                  Submit a valid draft to create the first immutable revision.
                </p>
              </>
            ) : (
              <div className="workshop-list">
                {revisions.map((revision) => (
                  <div
                    className={`workshop-list-row ${revision.id === selectedRevisionId ? "active" : ""}`}
                    key={revision.id}
                    title={revision.sourceHash}
                  >
                    <button
                      type="button"
                      disabled={localPractice && (!editorReady || submitting)}
                      onClick={() => setSelectedRevisionId(revision.id)}
                    >
                      {candidateName(revision.id) ??
                        revision.label ??
                        "Untitled revision"}
                      {localPractice && " · " + revision.id.slice(-8)}
                      {localPractice && " · " + revisionLabel(revision.id)}
                    </button>
                    <p className="workshop-muted">
                      {new Date(revision.createdAt).toLocaleString()} ·{" "}
                      {revision.sourceHash.slice(0, 10)} ·{" "}
                      {revision.sourceBytes} bytes ·{" "}
                      {revision.valid ? "valid" : "invalid"} ·{" "}
                      {localPractice
                        ? sourceFormatLanguageLabel(revision.sourceFormat)
                        : (runtimeDisplayLabel(revision) ??
                          formatUsedInMatches(revision))}
                    </p>
                    {(!localPractice || accountHandle) && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void loadRevisionSource(revision.id)}
                      >
                        Load source
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {selectedRevision && previousRevision ? (
              <div className="starter-detail" data-testid="revision-compare">
                <p className="workshop-label">Revision comparison</p>
                <dl className="details-grid">
                  <dt>current</dt>
                  <dd>
                    {selectedRevision.sourceHash.slice(0, 12)}
                    {localPractice &&
                      " · " + revisionLabel(selectedRevision.id)}
                  </dd>
                  <dt>previous</dt>
                  <dd>
                    {previousRevision.sourceHash.slice(0, 12)}
                    {localPractice &&
                      " · " + revisionLabel(previousRevision.id)}
                  </dd>
                  <dt>byte delta</dt>
                  <dd>
                    {selectedRevision.sourceBytes -
                      previousRevision.sourceBytes}
                  </dd>
                  <dt>validation delta</dt>
                  <dd>
                    {selectedRevision.valid === previousRevision.valid
                      ? "unchanged"
                      : `${previousRevision.valid ? "valid" : "invalid"} -> ${
                          selectedRevision.valid ? "valid" : "invalid"
                        }`}
                  </dd>
                </dl>
              </div>
            ) : null}
          </section>
          <StrategyLibrary collapsible={localPractice}>
            {" "}
            <section className="workshop-panel workshop-template-panel">
              <div className="workshop-row">
                <div>
                  <h2 className="workshop-heading">Advanced Library</h2>
                  <p className="workshop-muted">
                    Advanced seeds are stronger benchmark templates with
                    profile-scoped evidence.
                  </p>
                </div>
                <span className="workshop-chip">Advanced seed</span>
              </div>
              <div className="workshop-list" data-testid="advanced-library">
                {initialData.advancedStrategies.map((advanced) => (
                  <button
                    className={`workshop-list-row ${advanced.id === selectedAdvanced?.id ? "active" : ""}`}
                    aria-pressed={advanced.id === selectedAdvanced?.id}
                    data-advanced-id={advanced.id}
                    key={advanced.id}
                    onClick={() => applyAdvanced(advanced)}
                    type="button"
                  >
                    <span className="workshop-sample-title">
                      {advanced.name}
                    </span>
                    <span className="workshop-muted">
                      {advanced.primaryArchetype}
                    </span>
                    <span className="workshop-muted">
                      {advanced.description}
                    </span>
                    <span className="workshop-chip-row">
                      {advanced.tags.map((tag) => (
                        <span className="workshop-chip valid" key={tag}>
                          {tag}
                        </span>
                      ))}
                    </span>
                  </button>
                ))}
              </div>
              {selectedAdvanced ? (
                <div className="starter-detail" data-testid="advanced-detail">
                  <p className="workshop-label">Doctrine notes</p>
                  <ul>
                    {selectedAdvanced.doctrineNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                  <dl className="details-grid">
                    <dt>archetype</dt>
                    <dd>{selectedAdvanced.primaryArchetype}</dd>
                    <dt>hash</dt>
                    <dd>{selectedAdvanced.sourceHash.slice(0, 16)}</dd>
                    <dt>bytes</dt>
                    <dd>{selectedAdvanced.sourceBytes}</dd>
                    <dt>validation</dt>
                    <dd>
                      {selectedAdvanced.validation.valid ? "valid" : "invalid"}
                    </dd>
                    <dt>memory</dt>
                    <dd>
                      {selectedAdvanced.usesMemory
                        ? "uses memory"
                        : "stateless"}
                    </dd>
                  </dl>
                  {!localPractice && (
                    <button
                      className="primary"
                      disabled={forkingAdvanced}
                      type="button"
                      onClick={() => void forkAdvanced()}
                    >
                      {forkingAdvanced ? "Forking..." : "Fork advanced seed"}
                    </button>
                  )}
                </div>
              ) : null}
            </section>
            <section className="workshop-panel workshop-template-panel">
              <h2 className="workshop-heading">Starter Library</h2>
              <div className="workshop-list" data-testid="starter-library">
                {initialData.starters.map((starter) => (
                  <button
                    className={`workshop-list-row ${starter.id === selectedStarter?.id ? "active" : ""}`}
                    aria-pressed={starter.id === selectedStarter?.id}
                    data-starter-id={starter.id}
                    key={starter.id}
                    onClick={() => applyStarter(starter)}
                    type="button"
                  >
                    <span className="workshop-sample-title">
                      {starter.name}
                    </span>
                    <span className="workshop-muted">
                      {starter.description}
                    </span>
                    <span className="workshop-chip-row">
                      {starter.tags.map((tag) => (
                        <span className="workshop-chip valid" key={tag}>
                          {tag}
                        </span>
                      ))}
                    </span>
                  </button>
                ))}
              </div>
              {selectedStarter ? (
                <div className="starter-detail" data-testid="starter-detail">
                  <p className="workshop-label">Doctrine notes</p>
                  <ul>
                    {selectedStarter.doctrineNotes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                  <dl className="details-grid">
                    <dt>hash</dt>
                    <dd>{selectedStarter.sourceHash.slice(0, 16)}</dd>
                    <dt>bytes</dt>
                    <dd>{selectedStarter.sourceBytes}</dd>
                    <dt>validation</dt>
                    <dd>
                      {selectedStarter.validation.valid ? "valid" : "invalid"}
                    </dd>
                    <dt>memory</dt>
                    <dd>
                      {selectedStarter.usesMemory ? "uses memory" : "stateless"}
                    </dd>
                  </dl>
                  {!localPractice && (
                    <button
                      className="primary"
                      disabled={forkingStarter}
                      type="button"
                      onClick={() => void forkStarter()}
                    >
                      {forkingStarter ? "Forking..." : "Fork to my account"}
                    </button>
                  )}
                </div>
              ) : null}
            </section>
            <section className="workshop-panel workshop-template-panel">
              <h2 className="workshop-heading">Sample Strategies</h2>
              <div className="workshop-list">
                {initialData.templates.map((template) => (
                  <button
                    className={`workshop-list-row ${template.id === selectedTemplate?.id ? "active" : ""}`}
                    aria-pressed={template.id === selectedTemplate?.id}
                    key={template.id}
                    onClick={() => applyTemplate(template)}
                    type="button"
                  >
                    <span>{template.label}</span>
                    {template.experimental ? (
                      <span className="workshop-chip warning">
                        {sourceFormatLanguageLabel(template.sourceFormat)}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
              {initialData.samples.length ? (
                <div
                  className="workshop-list"
                  data-testid="workshop-sample-catalog"
                >
                  <p className="workshop-label">Starter samples</p>
                  {sampleGroups.starters.map((sample) => (
                    <button
                      className={`workshop-list-row ${sample.id === selectedSampleId ? "active" : ""}`}
                      aria-pressed={sample.id === selectedSampleId}
                      data-sample-id={sample.id}
                      data-testid="workshop-sample-row"
                      key={sample.id}
                      onClick={() => applySample(sample)}
                      type="button"
                    >
                      <span className="workshop-sample-title">
                        {sample.label}
                      </span>
                      <span className="workshop-muted">
                        {sample.description}
                      </span>
                      <span className="workshop-chip-row">
                        {getSampleChipLabels(sample).map((label) => (
                          <span className="workshop-chip valid" key={label}>
                            {label}
                          </span>
                        ))}
                      </span>
                    </button>
                  ))}
                  <p className="workshop-label">Failure-mode samples</p>
                  {sampleGroups.failureModes.map((sample) => (
                    <button
                      className={`workshop-list-row ${sample.id === selectedSampleId ? "active" : ""}`}
                      aria-pressed={sample.id === selectedSampleId}
                      data-sample-id={sample.id}
                      data-testid="workshop-sample-row"
                      key={sample.id}
                      onClick={() => applySample(sample)}
                      type="button"
                    >
                      <span className="workshop-sample-title">
                        {sample.label}
                      </span>
                      <span className="workshop-muted">
                        {sample.description}
                      </span>
                      <span className="workshop-chip-row">
                        {getSampleChipLabels(sample).map((label) => (
                          <span className="workshop-chip warning" key={label}>
                            {label}
                          </span>
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="workshop-muted">{replaceDraftCopy}</p>
            </section>
          </StrategyLibrary>{" "}
        </aside>

        <aside className="workshop-right workshop-stack">
          <section className="workshop-panel workshop-stack workshop-submit-panel">
            <h2 className="workshop-heading">Submit revision</h2>
            <label>
              <span className="workshop-label">Revision label</span>
              <input
                value={label}
                autoComplete="off"
                disabled={
                  localPractice && (!editorReady || quick || submitting)
                }
                onChange={(event) => editMetadata(setLabel, event.target.value)}
              />
            </label>
            <label>
              <span className="workshop-label">Notes</span>
              <textarea
                value={notes}
                autoComplete="off"
                disabled={
                  localPractice && (!editorReady || quick || submitting)
                }
                onChange={(event) => editMetadata(setNotes, event.target.value)}
              />
            </label>
            {displayedSubmitBlockedReason ? (
              <p className="workshop-muted">{displayedSubmitBlockedReason}</p>
            ) : null}
            {room && submitted && (
              <a href={roomHref(room)}>Return to room with saved revision</a>
            )}
            {submitMessage ? <p>{submitMessage}</p> : null}
            {submitError ? <p role="alert">{submitError}</p> : null}
            {accountMessage ? <p>{accountMessage}</p> : null}
            {accountError ? <p role="alert">{accountError}</p> : null}
            <button
              className="primary"
              disabled={!submitEnabled || quick}
              type="button"
              onClick={() => void submitRevision()}
            >
              Submit revision
            </button>
            {localPractice && canCompareSeries && (
              <a href="#practice-series">Compare revisions over 20 Matches →</a>
            )}
            {!localPractice && (
              <>
                {" "}
                <button
                  disabled={!submitEnabled || accountSaving}
                  type="button"
                  onClick={() => void saveAccountRevision()}
                >
                  {accountSaving ? "Saving..." : "Save to account"}
                </button>
                <a className="workshop-replay-link" href="/account">
                  Competitive account
                </a>
              </>
            )}
          </section>

          <section
            className="workshop-panel workshop-stack workshop-test-panel"
            id={localPractice ? "practice-match" : undefined}
            tabIndex={localPractice ? -1 : undefined}
          >
            <div className="workshop-row">
              <div>
                <h2 className="workshop-heading">
                  {localPractice ? "Practice Match" : "Gauntlet results"}
                </h2>
                <p className="workshop-muted">
                  {localPractice
                    ? "The selected arena applies to single Matches and series. Practice is unranked."
                    : "Test matrices use immutable revisions and profile-scoped summaries."}
                </p>
              </div>
              <span className="workshop-chip">
                {localPractice ? "Single Match" : "Smoke first"}
              </span>
            </div>
            <label>
              <span className="workshop-label">Revision</span>
              <select
                disabled={localPractice && (!editorReady || submitting)}
                autoComplete="off"
                value={selectedRevisionId}
                onChange={(event) => setSelectedRevisionId(event.target.value)}
              >
                <option value="">Select revision</option>
                {revisions
                  .filter((revision) => revision.valid)
                  .map((revision) => (
                    <option key={revision.id} value={revision.id}>
                      {candidateName(revision.id) ??
                        revision.label ??
                        revision.sourceHash.slice(0, 10)}
                      {localPractice && " · " + revision.id.slice(-8)}
                      {localPractice && " · " + revisionLabel(revision.id)}
                      {localPractice && revision.label
                        ? ` · ${sourceFormatLanguageLabel(revision.sourceFormat)} · ${revision.sourceHash.slice(0, 10)}`
                        : ""}
                    </option>
                  ))}
              </select>
            </label>
            {localPractice && accountHandle && (
              <CandidatePanel
                handle={accountHandle}
                source={source}
                sourceFormat={sourceFormat}
                settings={{
                  coordinateMode,
                  visibility,
                  orderContract,
                  callbacks,
                }}
                revision={selectedRevision}
                book={book}
                setBook={setBook}
                busy={!canLaunchTest}
                refresh={
                  solo[0]?.summary.status === "complete"
                    ? solo[0].summary.matchSetId
                    : ""
                }
                repeat={(s) => {
                  if (selectedRevision)
                    void launchTest({
                      revisionId: selectedRevision.id,
                      presetId:
                        s.arena === "smoke" ? "smoke-v1" : "standard-v1",
                      opponentId: s.opponent.startsWith("strategy-")
                        ? s.opponent
                        : "opponent:" + s.opponent,
                      initialInitiative: s.initialInitiative,
                      startingSide: s.startingSide,
                    })
                }}
              />
            )}
            <label>
              <span className="workshop-label">Opponent</span>
              <select
                autoComplete="off"
                disabled={localPractice && !editorReady}
                value={selectedOpponentId}
                onChange={(event) => setSelectedOpponentId(event.target.value)}
              >
                {initialData.opponents.map((opponent) => (
                  <option key={opponent.id} value={opponent.id}>
                    {opponent.label}
                  </option>
                ))}
                {localPractice && (
                  <PersonalOpponents
                    settings={practiceSettings}
                    revisions={revisions.filter(
                      (r) =>
                        r.valid && r.metadata.tags?.includes("local-practice"),
                    )}
                  />
                )}
              </select>
            </label>
            <label>
              <span className="workshop-label">
                {localPractice ? "Arena" : "Preset"}
              </span>
              <select
                autoComplete="off"
                disabled={localPractice && !editorReady}
                value={selectedPresetId}
                onChange={(event) =>
                  setSelectedPresetId(
                    event.target.value as typeof selectedPresetId,
                  )
                }
              >
                {initialData.presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {localPractice
                      ? preset.id === "smoke-v1"
                        ? "Smoke"
                        : "Standard Cross"
                      : preset.id}
                  </option>
                ))}
              </select>
            </label>
            {localPractice && (
              <StartingSide
                standard={selectedPresetId === "standard-v1"}
                side={startingSide}
                initiative={initialInitiative}
                onInitiative={setInitialInitiative}
                onChange={setStartingSide}
                disabled={!editorReady || quick || launchingTest}
              />
            )}
            <button
              disabled={!canLaunchTest}
              type="button"
              onClick={() => void launchTest()}
            >
              Launch test
            </button>
            {localPractice ? (
              <p className="workshop-muted">
                {inFlight
                  ? "Wait for this Match to finish before launching another."
                  : practiceLaunch.message}{" "}
                {launchNotice}
              </p>
            ) : !canLaunchTest ? (
              <p className="workshop-muted">
                Select a revision to launch a Workshop test.
              </p>
            ) : null}
            {initialSolo === null && (
              <p role="alert">
                Recent Matches could not be loaded. Reload to retry.
              </p>
            )}
            {testError ? <p role="alert">{testError}</p> : null}
            {localPractice && solo[0] && !launchingTest && (
              <div role="status" aria-live="polite">
                {soloResult(solo[0], true)}
              </div>
            )}
            {!localPractice && testResult && !launchingTest ? (
              <div
                aria-live="polite"
                className="workshop-test-result"
                role="status"
              >
                <p className="workshop-test-status">
                  {getTestStatusCopy(testResult.status)}
                </p>
                <p className="workshop-muted workshop-test-meta">
                  MatchSet ID: {testResult.matchSetId} · Status:{" "}
                  {testResult.status} · Match count: {testResult.matchCount}
                </p>
                {!localPractice && (
                  <p className="workshop-muted">
                    Profile summary: W-L-D and reliability are scoped to this
                    exact preset/opponent profile.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => void refreshTestStatus(testResult.matchSetId)}
                >
                  Refresh status
                </button>
                {testResult.scoring.rankings.length ? (
                  <div
                    aria-label="Strategy rankings"
                    className="workshop-score-list"
                  >
                    {testResult.scoring.rankings.map((ranking) => (
                      <div
                        className="workshop-score-row"
                        key={ranking.strategyRevisionId}
                      >
                        <strong title={ranking.strategyRevisionId}>
                          {ranking.strategyRevisionId}
                        </strong>
                        <span className="workshop-muted">
                          wins {ranking.wins}, losses {ranking.losses}, draws{" "}
                          {ranking.draws}, surviving soldiers{" "}
                          {ranking.survivingSoldiers}, survival turns{" "}
                          {ranking.survivalTurns}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
                {testResult.status === "degraded" ? (
                  <p>
                    Some Matches failed, but completed replays are available.
                  </p>
                ) : null}
                {testResult.matches.length ? (
                  <div className="workshop-match-list" aria-label="Matches">
                    {testResult.matches.map((match) => {
                      const replay = getReplayAvailability(match)
                      return (
                        <div className="workshop-match-row" key={match.matchId}>
                          <div className="workshop-match-main">
                            <span
                              className="workshop-match-id"
                              title={match.matchId}
                            >
                              {match.matchId}
                            </span>
                            <span className="workshop-muted">
                              {match.status} · {formatMatchOutcome(match)}
                            </span>
                          </div>
                          <span
                            className="workshop-muted"
                            data-replay-state={replay.state}
                            data-testid="workshop-replay-availability"
                          >
                            {canOpenReplay(match) ? (
                              <>
                                <a
                                  className="workshop-replay-link"
                                  href={
                                    getReplayHref(match.matchId) +
                                    (localPractice ? "?view=player" : "")
                                  }
                                >
                                  {replay.label}
                                </a>
                                {canOpenOwnerReplay(match) ? (
                                  <>
                                    {" · "}
                                    <a
                                      className="workshop-replay-link"
                                      href={getOwnerReplayHref(match.matchId)}
                                    >
                                      Open owner debug
                                    </a>
                                  </>
                                ) : null}
                              </>
                            ) : (
                              replay.reason
                            )}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                ) : null}
              </div>
            ) : null}
            {localPractice && solo.length > 1 && (
              <details className={styles.recent}>
                <summary>
                  Recent solo Matches ({solo.length - 1} earlier)
                </summary>
                {solo.slice(1).map((run) => soloResult(run, false))}
              </details>
            )}
          </section>
          {!localPractice && (
            <WorkshopHeatmap
              profiles={initialData.analytics.profiles}
              runs={initialData.analytics.runs}
              selectedProfileId={initialData.analytics.selectedProfileId}
              selectedRunId={initialData.analytics.selectedRunId}
            />
          )}
        </aside>
      </div>
    </main>
  )
  return (
    <LoadCycle.Provider
      value={
        localPractice
          ? (data) =>
              setCycleEditor((prev) => ({ version: prev.version + 1, data }))
          : null
      }
    >
      {workshop}
    </LoadCycle.Provider>
  )
}
