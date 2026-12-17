import type { StrategyArtifactSourceFormat } from "@cowards/spec"
import type { DraftSettings } from "../local-draft.js"
import type { WorkshopSubmitResponse } from "../types.js"
import { getAccountRevisionSourceHref } from "../workshop-client-state.js"
import type { Evidence } from "./evidence.js"
import type { Team } from "./team.js"

export type Revision = {
  tested?: boolean
  id: string
  label?: string | undefined
  sourceFormat: StrategyArtifactSourceFormat
}
export function title(r: Revision) {
  return (r.label || r.sourceFormat) + " · " + r.id.slice(-8)
}
export async function post<T>(
  path: string,
  handle: string,
  input: object,
): Promise<T> {
  const res = await fetch("/api/workshop/" + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-workshop-account": handle,
    },
    body: JSON.stringify(input),
  })
  const data = await res.json()
  if (!res.ok)
    throw Error(
      res.status === 422
        ? "This proposal didn’t validate. Check the complete source and try again. " +
            (data.validation?.issues?.[0]?.message ?? "")
        : data.error || "Check your account and try again.",
    )
  return data
}
export async function submit(
  handle: string,
  source: string,
  sourceFormat: string,
  label: string,
  settings: DraftSettings,
) {
  const result = await post<WorkshopSubmitResponse>("revisions", handle, {
    source,
    sourceFormat,
    label,
    ...(settings.orderContract === "structured-v1"
      ? { orderContract: settings.orderContract }
      : {}),
    visibility: settings.visibility,
    callbacks: settings.callbacks,
    coordinateMode: settings.coordinateMode,
  })
  if (!result.ok) throw Error("The Strategy didn’t validate.")
  return result.revision
}
export async function recording(id: string): Promise<Evidence> {
  const r = await fetch("/api/workshop/coach?match=" + encodeURIComponent(id), {
    cache: "no-store",
  })
  if (!r.ok)
    throw Error(
      "This Match is unavailable or its opponent version could not be verified. Start a fresh baseline.",
    )
  return r.json()
}
export async function savedSource(id: string) {
  const r = await fetch(getAccountRevisionSourceHref(id), { cache: "no-store" })
  if (!r.ok)
    throw Error("Couldn’t load your saved Strategy. Check your account.")
  return r.text()
}
export async function checkVersion(version: number) {
  const res = await fetch("/api/workshop/coach", { cache: "no-store" })
  if (!res.ok || ((await res.json()) as Team).version !== version)
    throw Error(
      "Your team or account changed. Copy any unsaved text, then reload before submitting.",
    )
}
