// The synchronous kernel runs here so the local HTTP server can still check
// drafts. Strategy calls remain isolated in separate Docker containers.
import { parentPort, workerData } from "node:worker_threads"
import { tsImport } from "tsx/esm/api"

const { executePractice } = await tsImport(workerData, import.meta.url)
parentPort.on("message", (request) => {
  try {
    parentPort.postMessage(executePractice(request))
  } catch {
    parentPort.postMessage(null)
  }
})
