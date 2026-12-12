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
  if (env.NODE_ENV === "production")
    throw new Error("Local Workshop is disabled in production.")
  checkWorkshopDatabase(env.DATABASE_URL ?? "")
  return true
}
