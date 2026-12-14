import { randomBytes } from "node:crypto"
import { mkdirSync, readFileSync, lstatSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

export function workshopPassword(
  directory: string,
  project: string,
  initialize = false,
) {
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(project))
    throw new Error("Invalid Workshop project")
  const file = join(directory, project + ".password")
  if (initialize) {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    try {
      writeFileSync(file, randomBytes(32).toString("hex"), {
        flag: "wx",
        mode: 0o600,
      })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }
  }
  const info = lstatSync(file, { throwIfNoEntry: false })
  if (
    !info?.isFile() ||
    (info.mode & 0o077) !== 0 ||
    info.uid !== process.getuid?.()
  )
    throw new Error(
      "Run pnpm workshop:up and keep the Workshop password file private (0600).",
    )
  const password = readFileSync(file, "utf8")
  if (!/^[0-9a-f]{64}$/.test(password))
    throw new Error("Invalid Workshop credential file")
  return password
}

export function workshopConnection(initialize = false) {
  const project = process.env.COMPOSE_PROJECT_NAME || "cowards-workshop"
  const directory = join(
    process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
    "cowards-game",
  )
  const port = process.env.COWARDS_WORKSHOP_PG_PORT || "55432"
  if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)
    throw new Error("Invalid Workshop port")
  const url = new URL(`postgresql://cowards@127.0.0.1:${port}/cowards_workshop`)
  url.password = workshopPassword(directory, project, initialize)
  return url
}
