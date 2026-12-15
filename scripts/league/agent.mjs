import { resolve } from "node:path"
import { serve } from "../../apps/mcp/league.mjs"
import { directory } from "./store.mjs"
import { author } from "./actions.mjs"
process.umask(0o077)
process.chdir(resolve(import.meta.dirname, "../.."))
const [id, s, n] = process.argv.slice(2)
await serve(author(directory(id), s, Number(n)))
