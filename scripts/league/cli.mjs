import {
  directory,
  extend,
  prepare,
  provision,
  open,
  freeze,
  locked,
  summary,
} from "./store.mjs"
import { usage } from "./usage.mjs"
import { fixtures } from "./fixtures.mjs"
import { run } from "./director.mjs"
import { report } from "./report.mjs"
process.umask(0o077)
const [id, command, flag] = process.argv.slice(2)
const dir = directory(id)
if (command === "usage") {
  const rows = usage(dir)
  if (flag === "--json") console.log(JSON.stringify(rows))
  else
    console.table(
      rows.map(({ tools, failures, ...row }) => ({
        ...row,
        failed: failures
          ? Object.values(failures).reduce((a, b) => a + b, 0)
          : null,
        toolMs: tools
          ? Object.values(tools).reduce((a, b) => a + b.ms, 0)
          : null,
        bytes: tools
          ? Object.values(tools).reduce((a, b) => a + b.bytes, 0)
          : null,
      })),
    )
} else if (command === "prepare")
  prepare(dir, flag === "fixtures", flag === "challenge", flag === "training")
else if (command !== "status")
  await locked(dir + "/private/director", async () => {
    switch (command) {
      case "fixtures":
        await fixtures(dir)
        break
      case "provision":
        await provision(dir)
        break
      case "extend":
        extend(dir)
        break
      case "open":
        open(dir)
        break
      case "freeze":
        await freeze(dir)
        break
      case "play":
      case "compare":
        await run(dir, command === "compare", flag === "retry")
        report(dir)
        break
      case "report":
        report(dir)
        break
      default:
        throw Error(
          "Use prepare, provision, open, fixtures, status, usage, freeze, play, compare, extend or report",
        )
    }
  })
if (command !== "usage") console.log(summary(dir))
