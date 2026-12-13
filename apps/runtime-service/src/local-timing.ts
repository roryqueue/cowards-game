// Opt-in local diagnostics. Never include inputs, identities or recordings.
export function timePractice<T>(stage: string, run: () => T): T {
  if (process.env.COWARDS_LOCAL_TIMING !== "1") return run()
  const start = globalThis.performance.now()
  try {
    return run()
  } finally {
    console.log(
      "practice-ms",
      stage,
      (globalThis.performance.now() - start).toFixed(1),
    )
  }
}
