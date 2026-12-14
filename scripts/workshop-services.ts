import { execFileSync } from "node:child_process"
import { workshopConnection } from "./workshop-credentials.js"
const action = process.argv[2]
const compose = ["compose", "-f", "compose.workshop.yaml"]
if (action === "down") {
  execFileSync("docker", [...compose, "down"], {
    stdio: "inherit",
    env: { ...process.env, COWARDS_POSTGRES_PASSWORD: "unused" },
  })
} else if (action === "up") {
  const { password } = workshopConnection(true)
  const env = { ...process.env, COWARDS_POSTGRES_PASSWORD: password }
  execFileSync("docker", [...compose, "up", "-d", "--wait"], {
    stdio: "inherit",
    env,
  })
  // The image uses POSTGRES_PASSWORD only for empty volumes. Update the
  // existing role over its private Unix socket too. psql hashes it locally.
  execFileSync(
    "docker",
    [
      ...compose,
      "exec",
      "-T",
      "postgres",
      "psql",
      "-X",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "cowards",
      "-d",
      "cowards_workshop",
      "-c",
      "\\password cowards",
    ],
    {
      input: password + "\n" + password + "\n",
      env,
      stdio: ["pipe", "ignore", "inherit"],
    },
  )
} else if (action === "test-go") {
  const url = workshopConnection()
  execFileSync(
    "go",
    [
      "test",
      "-tags",
      "localworkshop",
      "-run",
      "^Test(LocalWorkshop|TrialEvidence)",
      ".",
    ],
    {
      cwd: "apps/go-backend",
      stdio: "inherit",
      env: { ...process.env, COWARDS_GO_BACKEND_TEST_DATABASE_URL: url.href },
    },
  )
} else throw new Error("Expected up, down or test-go")
