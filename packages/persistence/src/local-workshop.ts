export function checkWorkshopDatabase(value: string) {
  const url = new URL(value)
  if (
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
    !["/cowards_workshop", "/cowards_workshop_test"].includes(url.pathname) ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Use a dedicated loopback cowards_workshop or cowards_workshop_test database.",
    )
  return url
}

export const localWorkshopEnabled = (
  env: Record<string, string | undefined> = process.env,
): boolean => {
  if (env.COWARDS_LOCAL_WORKSHOP !== "1") return false
  // The compiled friends server is still loopback-only. A production build
  // or the Workshop flag by itself must never enable the local trust model.
  if (
    env.NODE_ENV === "production" &&
    !(
      env.COWARDS_LOCAL_SERVE === "1" &&
      env.COWARDS_REQUIRE_ACCOUNT === "1" &&
      env.COWARDS_GO_AUTH_SESSION === "1" &&
      (env.COWARDS_GO_BACKEND_INTERNAL_TOKEN?.length ?? 0) >= 32 &&
      (env.COWARDS_RUNTIME_SERVICE_PRIVATE_ARTIFACT_TOKEN?.length ?? 0) >= 32 &&
      /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(
        env.COWARDS_GO_BACKEND_URL ?? "",
      ) &&
      /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(
        env.COWARDS_RUNTIME_SERVICE_URL ?? "",
      )
    )
  )
    throw new Error("Local Workshop is disabled in production.")
  checkWorkshopDatabase(env.DATABASE_URL ?? "")
  return true
}
