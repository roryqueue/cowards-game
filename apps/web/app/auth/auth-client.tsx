"use client"

import { withRoom, roomHref } from "../room-invitation.js"
import { useEffect, useState } from "react"

interface AuthClientProps {
  starter?: "" | "1" | "new" | "classic"
  room?: string
  mode: "sign-in" | "sign-up"
}

export function AuthClient({ mode, starter, room = "" }: AuthClientProps) {
  // A native submit before hydration discards controlled fields and focus.
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const [username, setUsername] = useState("")
  const [handle, setHandle] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [password, setPassword] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  const [errors, setErrors] = useState<Record<string, string>>({})
  const submit = async (form: HTMLFormElement) => {
    if (submitting) return
    const problems: Record<string, string> = {}
    if (mode === "sign-up") {
      const valid = /^[a-z0-9][a-z0-9_-]{2,31}$/
      const format =
        "Use 3–32 letters (a–z), digits, underscores or hyphens. Start with a letter or digit."
      if (!valid.test(username.trim().toLowerCase())) problems.username = format
      if (!valid.test(handle.trim().replace(/^@/, "").toLowerCase()))
        problems.handle = format
      if (!displayName.trim()) problems.displayName = "Enter a display name."
      if (
        new TextEncoder().encode(password).length < 12 ||
        !/[a-z]/i.test(password) ||
        !/[0-9]/.test(password)
      )
        problems.password =
          "Use at least 12 bytes with a letter (a–z) and a digit. A 12-character English passphrase with a digit works."
    }
    setError("")
    setErrors(problems)
    const first = Object.keys(problems)[0]
    if (first) {
      form.querySelector<HTMLInputElement>("#" + first)?.focus()
      return
    }
    setSubmitting(true)
    try {
      const response = await fetch(
        mode === "sign-in" ? "/api/auth/sign-in" : "/api/auth/sign-up",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            username,
            password,
            ...(mode === "sign-up" ? { handle, displayName } : {}),
          }),
        },
      )
      const body = (await response.json()) as { error?: string }
      if (!response.ok) {
        setError(body.error ?? "Authentication failed.")
        return
      }
      if ("BroadcastChannel" in window) {
        const session = new BroadcastChannel("workshop-session")
        session.postMessage("changed")
        session.close()
      }
      window.location.assign(
        room
          ? roomHref(room)
          : starter
            ? "/workshop?starter=" + starter
            : "/account",
      )
    } catch {
      setError(
        "Unable to reach the server. Check your connection and try again.",
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="app-page">
      <section className="app-panel auth-panel">
        <div className="app-section-header">
          <div>
            <p className="workshop-muted">Coward's Game</p>
            <h1>{mode === "sign-in" ? "Sign in" : "Create account"}</h1>
          </div>
          <a
            href={
              withRoom(
                mode === "sign-in" ? "/auth/sign-up" : "/auth/sign-in",
                room,
              ) + (!room && starter ? "?starter=" + starter : "")
            }
          >
            {mode === "sign-in" ? "Create account" : "Sign in"}
          </a>
        </div>
        {!room && starter && (
          <p>
            {starter === "1"
              ? "Continue to Vanguard Pressure vs Reckless on Smoke."
              : starter === "classic"
                ? "Start a JSON / Clear Strategy."
                : "Start with Scout on Standard Cross."}{" "}
            You’ll choose when to launch.
          </p>
        )}
        {room && (
          <p>
            After signing in or creating an account, you’ll return to the
            competition room.
          </p>
        )}
        <form
          className="app-form-stack"
          onInput={(event) => {
            const field = (event.target as HTMLInputElement).id
            setErrors((current) => ({ ...current, [field]: "" }))
          }}
          onSubmit={(event) => {
            event.preventDefault()
            void submit(event.currentTarget)
          }}
        >
          <label>
            <span className="workshop-label">Username</span>
            <input
              disabled={!ready || submitting}
              autoComplete="username"
              id="username"
              aria-invalid={!!errors.username}
              aria-describedby={errors.username ? "username-error" : undefined}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          {errors.username && (
            <p role="alert" id="username-error">
              {errors.username}
            </p>
          )}
          {mode === "sign-up" ? (
            <>
              <label>
                <span className="workshop-label">Public handle</span>
                <input
                  disabled={!ready || submitting}
                  autoComplete="nickname"
                  id="handle"
                  aria-invalid={!!errors.handle}
                  aria-describedby={errors.handle ? "handle-error" : undefined}
                  value={handle}
                  onChange={(event) => setHandle(event.target.value)}
                />
              </label>
              {errors.handle && (
                <p role="alert" id="handle-error">
                  {errors.handle}
                </p>
              )}
              <label>
                <span className="workshop-label">Display name</span>
                <input
                  disabled={!ready || submitting}
                  autoComplete="name"
                  id="displayName"
                  aria-invalid={!!errors.displayName}
                  aria-describedby={
                    errors.displayName ? "displayName-error" : undefined
                  }
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
              </label>
              {errors.displayName && (
                <p role="alert" id="displayName-error">
                  {errors.displayName}
                </p>
              )}
            </>
          ) : null}
          <label>
            <span className="workshop-label">Password</span>
            <input
              disabled={!ready || submitting}
              autoComplete={
                mode === "sign-in" ? "current-password" : "new-password"
              }
              type="password"
              id="password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          {errors.password && (
            <p role="alert" id="password-error">
              {errors.password}
            </p>
          )}
          {mode === "sign-up" ? (
            <p className="workshop-muted">
              Use 3–32 lowercase letters, digits, underscores or hyphens for
              username and handle. Start with a letter or digit. Use at least 12
              characters including a letter and a digit for your password.
              Self-service recovery is not available. Read the{" "}
              <a href="/account/recovery">recovery expectations</a>.
            </p>
          ) : null}
          {error ? <p role="alert">{error}</p> : null}
          <button
            className="primary"
            disabled={!ready || submitting}
            type="submit"
          >
            {submitting
              ? "Working..."
              : mode === "sign-in"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>
      </section>
    </main>
  )
}
