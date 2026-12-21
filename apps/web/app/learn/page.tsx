import type { JSX } from "react"

export const dynamic = "force-dynamic"

function RequiredActivations() {
  return (
    <p>
      <strong>Required Activations.</strong> Each team activates 1, 2, 3 then 4
      distinct Soldiers in successive Rounds of a Phase. If fewer are ACTIVE,
      all must activate. The Commander picks the order. The game fills gaps in
      Soldier number order, skipping those already chosen and giving no
      objective. Your last Soldier must activate every Round and Advance to
      avoid removal. In each of 12 Cycles the teams alternate in the same order,
      starting with the team that has initiative. Initiative switches every
      Round.
    </p>
  )
}

export default function LearnPage(): JSX.Element {
  if (process.env.COWARDS_LOCAL_WORKSHOP === "1")
    return (
      <main className="app-page">
        <section className="app-panel">
          <p className="workshop-muted">Local alpha · Unranked</p>
          <h1>Play your first Match</h1>
          <p>
            You program a Strategy. Once the Match starts, both sides play
            automatically. Keep at least one Soldier ACTIVE while the other side
            loses its last one. Losing both sides’ last Soldiers together means
            a draw.
          </p>
          <p>
            Your Strategy starts at the bottom facing UP. Pick Position A or B
            to see the arena from opposite sides, then choose who acts first. In
            replay, switch between both teams and Spectator at any event.
          </p>
          <p>
            <a href="/">Predict three moves</a> in the staged lesson or{" "}
            <a href="/matches/vanguard-trained/replay">
              watch a recorded Match
            </a>
            . Try Highlights, then pause and rewind a Push.
          </p>
          <p>
            <a href="/workshop?starter=new">Run Scout vs Cautious</a> on
            Standard Cross. The Commander sees the board at Round start and
            sends a target and a signal. Each Cycle the Soldier sees a fresh 5×5
            grid. A question mark could hide a Soldier, a stone or empty ground.
          </p>
          <p>
            <strong>Example · Blue at (3,5).</strong> The stone just above hides
            three squares. Scout uses signal 1 to step right and see around it.
            Choose Inspect my decisions and find Blue choice 8. What changes
            next Cycle? Try signal 2 to face the stone and compare revisions.
          </p>
          <p>
            <a href="/workshop?starter=1">
              Play the recorded Vanguard Strategy
            </a>{" "}
            with JSON orders and Clear visibility.
          </p>
        </section>
        <section className="app-panel" id="rules">
          <h2>Read the board</h2>
          <RequiredActivations />
          <p>
            <strong>Facing and Backstab.</strong> In Arcade, look at the
            Soldier’s face. A visible back means it faces up. Classic uses
            arrows. An ACTIVE enemy directly behind it at the start or end of a
            Cycle makes it STONE. A push over the edge also makes a Soldier
            FALLEN.
          </p>
          <p>
            <strong>Earn an Advance.</strong> Move into a square other than the
            one you left on your previous successful MOVE. Returning is legal
            but earns no new credit, even with a Push. Being pushed clears that
            history and earns nothing. Once earned, credit lasts for this
            Activation. At Round end all selected ACTIVE Soldiers without credit
            become FALLEN together. Their squares are empty.
          </p>
          <p>
            <strong>Shrinking bounds.</strong> The outer ring disappears as the
            board contracts. Soldiers caught outside fall. At the final 2 × 2
            resolution, more ACTIVE Soldiers wins. Equal counts draw.
          </p>
        </section>
        <details className="app-panel" id="trust">
          <summary>How results and privacy work</summary>
          <p>
            The Chronicle records the Match. Replay reconstructs the public
            events. Strategy source, private memory and objectives stay out of
            public replays. Practice and local competitions do not award ladder
            points.
          </p>
        </details>
      </main>
    )
  return (
    <main className="app-page">
      <section className="app-panel">
        <div className="app-section-header">
          <div>
            <p className="workshop-muted">Learn</p>
            <h1>Rules, terms, and trust</h1>
          </div>
          <div className="app-actions">
            <a href="/watch">Watch</a>
            <a href="/competitions">Competitions</a>
            <a href="/workshop">Workshop</a>
          </div>
        </div>
      </section>

      <section className="app-panel" id="rules">
        <div className="app-section-header compact">
          <h2>Rules and terms</h2>
        </div>
        <p>
          A Match is a deterministic contest between Strategy Revisions.
          Soldiers act through Phase, Round, Activation, Cycle, Action, and
          Advance timing on a shrinking board. STONE blocks movement and FALLEN
          Soldiers are removed from active play.
        </p>
        <RequiredActivations />
      </section>

      <section className="app-panel" id="trust">
        <div className="app-section-header compact">
          <h2>Replay and result trust</h2>
        </div>
        <p>
          Public results link to MatchSet summaries and replay-ready Chronicle
          projections when available. Public discovery does not expose private
          code, private memory, hidden objectives, diagnostics, credentials, or
          runtime internals.
        </p>
      </section>

      <section className="app-panel" id="supported-languages">
        <div className="app-section-header compact">
          <h2>Supported Strategy languages</h2>
        </div>
        <p>
          TypeScript, Python, Rust, and Zig can enter counted play when their
          Strategy Revisions carry provider-compatible runtime evidence. The web
          app, API, and Go read paths inspect provider metadata; Strategy code
          executes behind runtime-service, Runtime Broker, and language provider
          boundaries.
        </p>
        <p>
          TypeScript and Python are artifact-proven source-language paths:
          TypeScript stores a validated transpiled JavaScript artifact, and
          Python stores normalized source-bundle provenance with interpreter
          metadata. Rust and Zig are artifact-backed through immutable WASM/WASI
          Preview 1 stdin/stdout JSON artifacts. Provider proof binds source
          hash, source byte count, artifact hash, and artifact byte count for
          these provider paths.
        </p>
        <p>
          Runtime failures fail closed rather than falling back to another
          language. Counted support does not claim broad sandbox certification
          for arbitrary programs; public output omits Strategy source, source
          artifact bytes, StrategyMemory, SoldierMemory, objective payloads, raw
          diagnostics, host paths, environment values, and private runtime
          internals by default.
        </p>
      </section>

      <section className="app-panel" id="competitions">
        <div className="app-section-header compact">
          <h2>Competition formats</h2>
        </div>
        <p>
          Exhibitions are the current signed-in entry path. Trial ladders and
          tournament-style pages appear through public-safe discovery reads when
          configured public projections exist. JS/TS, Python, Rust, and Zig are
          counted Strategy paths through provider validation.
        </p>
      </section>
    </main>
  )
}
