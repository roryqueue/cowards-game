export const TYPESCRIPT_WORKER_RETIRED_ERROR_CODE =
  "TYPESCRIPT_WORKER_RETIRED" as const
export const TYPESCRIPT_WORKER_RETIRED_ERROR_MESSAGE =
  "Direct TypeScript Match worker execution is retired." as const

export class TypeScriptWorkerRetiredError extends Error {
  readonly code = TYPESCRIPT_WORKER_RETIRED_ERROR_CODE

  constructor() {
    super(TYPESCRIPT_WORKER_RETIRED_ERROR_MESSAGE)
    this.name = "TypeScriptWorkerRetiredError"
    Object.defineProperty(this, "stack", { value: undefined })
  }
}

const throwTypeScriptWorkerRetired = (): never => {
  throw new TypeScriptWorkerRetiredError()
}

export const assertTypeScriptWorkerJobOwnershipAllowed = (
  _config?: unknown,
): never => throwTypeScriptWorkerRetired()

export const assertTypeScriptWorkerEntrypointAllowed = (
  _env?: Record<string, string | undefined>,
): never => throwTypeScriptWorkerRetired()

// Keep the old call shape so even stale callers fail before we inspect any input.
export const runWorkerOnce = async (
  _pool: unknown,
  _options?: unknown,
  _dependencies?: unknown,
): Promise<never> => {
  return assertTypeScriptWorkerEntrypointAllowed()
}

export const runWorkerLoop = async (
  _pool: unknown,
  _options?: unknown,
  _dependencies?: unknown,
): Promise<never> => {
  return assertTypeScriptWorkerEntrypointAllowed()
}
