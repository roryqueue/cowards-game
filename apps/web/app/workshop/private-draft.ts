import type { CallbackVersion } from "@cowards/spec"
import { classic } from "./local-draft.js"
import {
  isLocalVisibility,
  isCallbackVersion,
  isCoordinateMode,
  type CoordinateMode,
  type LocalVisibility,
  type LocalOrderContract,
} from "@cowards/spec/local-settings"
import { useEffect, useState } from "react"

type Draft = {
  callbacks?: CallbackVersion | undefined
  coordinateMode?: CoordinateMode | undefined
  visibility?: LocalVisibility | undefined
  orderContract?: LocalOrderContract | undefined
  source: string
  sourceFormat: "typescript" | "python" | "rust" | "zig"
  label: string
  notes: string
}
const bytes = (s: string) =>
  Uint8Array.from(globalThis.atob(s), (c) => c.charCodeAt(0))
function encode(bytes: Uint8Array) {
  let s = ""
  for (const byte of bytes) s += String.fromCharCode(byte)
  return globalThis.btoa(s)
}
async function cipher(secret: string) {
  return globalThis.crypto.subtle.importKey(
    "raw",
    bytes(secret),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  )
}
export async function seal(secret: string, draft: Draft) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12))
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await cipher(secret),
    new TextEncoder().encode(JSON.stringify(draft)),
  )
  return encode(iv) + "." + encode(new Uint8Array(encrypted))
}
export async function openDraft(secret: string, value: string): Promise<Draft> {
  const [iv, encrypted] = value.split(".")
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(iv!) },
    await cipher(secret),
    bytes(encrypted!),
  )
  const draft = JSON.parse(new TextDecoder().decode(decrypted))
  if (
    (draft?.callbacks !== undefined && !isCallbackVersion(draft.callbacks)) ||
    (draft?.coordinateMode !== undefined &&
      !isCoordinateMode(draft.coordinateMode)) ||
    (draft?.visibility !== undefined && !isLocalVisibility(draft.visibility)) ||
    (draft?.orderContract !== undefined &&
      !["json-v1", "structured-v1"].includes(draft.orderContract)) ||
    !["typescript", "python", "rust", "zig"].includes(draft?.sourceFormat) ||
    [draft.source, draft.label, draft.notes].some((v) => typeof v !== "string")
  )
    throw Error("Invalid draft")
  return { ...classic, ...draft }
}

// The server derives a separate key per account and launcher. Never persist
// keys or plaintext. Keep a recoverable draft until explicitly discarded or
// the same source is submitted. A starter launch must not evict a draft.
export function usePrivateDraft(
  key: string | undefined,
  handle: string | null | undefined,
  dirty: boolean,
  {
    source,
    sourceFormat,
    label,
    notes,
    callbacks,
    coordinateMode,
    orderContract,
    visibility,
  }: Draft,
) {
  const slot = "cg:draft:" + handle
  const [saved, setSaved] = useState<Draft | null>(null)
  const [status, setStatus] = useState("")
  const [serial, setSerial] = useState(0)
  useEffect(() => {
    if (!key) return
    let cancelled = false
    async function restore(secret: string) {
      try {
        const value = window.localStorage.getItem(slot)
        if (!value) return
        const draft = await openDraft(secret, value)
        if (!cancelled) {
          setSaved(draft)
          setStatus(
            "Private draft available. Recover it before editing. New edits replace it.",
          )
        }
      } catch {
        if (!cancelled)
          setStatus(
            "Draft unavailable. Recovery requires the same server session and browser storage.",
          )
      }
    }
    void restore(key)
    return () => {
      cancelled = true
    }
  }, [key, slot])
  useEffect(() => {
    if (!key || !dirty) return
    let cancelled = false
    const draft = {
      source,
      sourceFormat,
      label,
      notes,
      callbacks,
      coordinateMode,
      orderContract,
      visibility,
    }
    setStatus("Saving draft…")
    void seal(key, draft)
      .then((value) => {
        if (cancelled) return
        window.localStorage.setItem(slot, value)
        setSaved(draft)
        setStatus("Encrypted draft saved in this browser until server restart.")
      })
      .catch(() => {
        if (!cancelled) setStatus("Draft save failed. Keep this tab open.")
      })
    return () => {
      cancelled = true
    }
  }, [
    dirty,
    source,
    sourceFormat,
    label,
    notes,
    callbacks,
    coordinateMode,
    orderContract,
    visibility,
    key,
    slot,
    serial,
  ])
  const clear = () => {
    try {
      window.localStorage.removeItem(slot)
      setSaved(null)
      setStatus("")
      setSerial((n) => n + 1)
    } catch {
      setStatus("Could not clear browser storage.")
    }
  }
  return { saved, status, clear }
}
