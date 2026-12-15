import { readSpriteLibrary } from "../../lib/workshop-read-service-adapter.js"
import { TeamSprites } from "../team-sprites.js"
import type { JSX } from "react"
import {
  getCurrentAccountReadUser,
  listAccountReadRevisions,
} from "../../lib/account-service-boundary.js"
import { CompetitiveInputError } from "../../lib/competitive-errors.js"
import { isGoBackendServiceUnavailableError } from "../../lib/go-backend-service-client.js"
import { runtimeExhibitionStatusLabel } from "../../lib/runtime-labels.js"

export const dynamic = "force-dynamic"

const runtimeDisplayLabel = (revision: {
  runtimeSemantics: {
    languageId: string
    languageLabel: string
    countedPlayLabel: string
  }
}) => runtimeExhibitionStatusLabel(revision.runtimeSemantics)

export default async function AccountPage(): Promise<JSX.Element> {
  let accountUnavailable = false
  let revisionsUnavailable = false
  let user: Awaited<ReturnType<typeof getCurrentAccountReadUser>> = null
  let revisions: Awaited<ReturnType<typeof listAccountReadRevisions>> = []
  try {
    user = await getCurrentAccountReadUser()
  } catch (error) {
    if (
      isGoBackendServiceUnavailableError(error) ||
      (error instanceof CompetitiveInputError && error.status === 401)
    ) {
      accountUnavailable = isGoBackendServiceUnavailableError(error)
    } else {
      throw error
    }
  }
  if (user) {
    try {
      revisions = await listAccountReadRevisions()
    } catch (error) {
      if (isGoBackendServiceUnavailableError(error)) {
        revisionsUnavailable = true
      } else {
        throw error
      }
    }
  }

  if (process.env.COWARDS_LOCAL_WORKSHOP === "1") {
    const library = user
      ? await readSpriteLibrary(user.id).catch(() => null)
      : null
    return (
      <main className="app-page local-account">
        <section className="app-panel">
          <div className="app-section-header">
            <h1>{user ? "@" + user.handle : "Your account"}</h1>
            <div className="app-actions">
              {user ? (
                <form action="/api/auth/sign-out" method="post">
                  <button>Sign out</button>
                </form>
              ) : (
                <>
                  <a href="/auth/sign-up">Create account</a>
                  <a href="/auth/sign-in">Sign in</a>
                </>
              )}
            </div>
          </div>
          {!user && !accountUnavailable && (
            <script
              dangerouslySetInnerHTML={{
                __html:
                  'if ("BroadcastChannel" in window) { const channel = new BroadcastChannel("workshop-session"); channel.postMessage("changed"); channel.close() }',
              }}
            />
          )}
          {accountUnavailable || revisionsUnavailable ? (
            <p role="alert">Account service unavailable. Try again shortly.</p>
          ) : (
            <p>
              Your submitted revisions are private. Other players see your
              handle, language, results and public replays when you enter a
              competition.
            </p>
          )}
          <div className="app-actions">
            <a href="/workshop">Open Workshop</a>
            <a href="/competitions">Browse competitions</a>
          </div>
        </section>
        {user &&
          (library ? (
            <TeamSprites handle={user.handle} library={library} />
          ) : (
            <p role="alert">
              Team sprites are unavailable. Refresh to try again.
            </p>
          ))}
        {user && (
          <section className="app-panel">
            <h2>Your revisions</h2>
            {revisions.length === 0 ? (
              <p>
                Validate and submit a Strategy in the Workshop to enter your
                first competition.
              </p>
            ) : (
              revisions.map((r) => (
                <p key={r.id}>
                  {r.runtimeSemantics.languageLabel} · {r.label} ·{" "}
                  {r.id.slice(-8)} ·{" "}
                  <a
                    href={
                      "/api/account/revisions/" +
                      encodeURIComponent(r.id) +
                      "/source"
                    }
                  >
                    View source
                  </a>
                </p>
              ))
            )}
          </section>
        )}
      </main>
    )
  }
  return (
    <main className="app-page">
      <section className="app-panel">
        <div className="app-section-header">
          <div>
            <p className="workshop-muted">Competitive account</p>
            <h1>{user ? `@${user.handle}` : "Sign in required"}</h1>
          </div>
          <div className="app-actions">
            <a href="/workshop">Workshop</a>
            <a href="/watch">Watch</a>
            <a href="/competitions">Competitions</a>
            <a href="/account/recovery">Recovery expectations</a>
            {user ? (
              <a href={`/players/${user.handle}`}>Public profile</a>
            ) : null}
            {user ? (
              <form action="/api/auth/sign-out" method="post">
                <button type="submit">Sign out</button>
              </form>
            ) : (
              <a href="/auth/sign-in">Sign in</a>
            )}
          </div>
        </div>
        {user ? (
          <>
            <dl className="details-grid">
              <dt>User id</dt>
              <dd>{user.id}</dd>
              <dt>Display name</dt>
              <dd>{user.displayName}</dd>
              <dt>Username</dt>
              <dd>{user.username}</dd>
            </dl>
            <div className="app-section-header compact">
              <h2>Account revisions</h2>
              <a href="/competitions/exhibition%3Astandard-exhibition-v1/enter">
                Enter exhibition
              </a>
            </div>
            {revisionsUnavailable ? (
              <p className="workshop-muted">
                Account revisions are temporarily unavailable. Go-backed
                revision reads failed closed without TypeScript backend
                fallback.
              </p>
            ) : revisions.length ? (
              <div className="app-table" role="table">
                <div className="app-table-row heading" role="row">
                  <span>Revision</span>
                  <span>Hash</span>
                  <span>Status</span>
                  <span>Runtime</span>
                  <span>Source</span>
                </div>
                {revisions.map((revision) => (
                  <div className="app-table-row" role="row" key={revision.id}>
                    <span title={revision.id}>{revision.label}</span>
                    <span>{revision.sourceHash.slice(0, 10)}</span>
                    <span>{revision.valid ? "valid" : "invalid"}</span>
                    <span>{runtimeDisplayLabel(revision)}</span>
                    <a
                      href={`/api/account/revisions/${encodeURIComponent(
                        revision.id,
                      )}/source`}
                    >
                      Owner source
                    </a>
                    <a
                      href={`/strategies/${encodeURIComponent(revision.strategyId)}`}
                    >
                      Public card
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <p className="workshop-muted">
                Save a valid draft from the Workshop to make it eligible for
                exhibition entry.
              </p>
            )}
          </>
        ) : (
          <>
            {accountUnavailable ? (
              <p className="workshop-muted">
                Account services are temporarily unavailable. Go-backed account
                reads failed closed without TypeScript backend fallback.
              </p>
            ) : null}
            <p>
              Anonymous Workshop drafting still works. Competitive revision
              saves and exhibition entry require a session-backed account.
            </p>
          </>
        )}
      </section>
    </main>
  )
}
