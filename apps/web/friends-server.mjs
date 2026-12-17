// A single compiled Next listener for the local, unranked alpha. No dev server,
// secondary origin, public bind, forwarded host or general-purpose API surface.
import process from "node:process"
import console from "node:console"
import { createServer } from "node:http"
import next from "next"
import { localWorkshopEnabled } from "@cowards/persistence/local-workshop"

const host = "127.0.0.1"
const port = Number(process.argv[2])
if (
  ![3000, 3187, 3230].includes(port) ||
  process.env.NODE_ENV !== "production" ||
  !localWorkshopEnabled()
)
  throw new Error("Use pnpm serve:friends on the local host.")
const origin = `http://${host}:${port}`
const app = next({ dev: false, hostname: host, port })
await app.prepare()
const handle = app.getRequestHandler()
const pages = new Set([
  "/",
  "/learn",
  "/watch",
  "/account",
  "/account/recovery",
  "/auth/sign-in",
  "/auth/sign-up",
  "/workshop",
  "/workshop/coach",
  "/competitions",
  "/api/workshop/revisions",
  "/api/workshop/coach",
  "/api/workshop/candidates",
  "/api/workshop/sprites",
  "/api/workshop/series",
  "/api/workshop/inspect",
  "/api/workshop/guide",
  "/api/workshop/tests",
  "/api/workshop/replay",
  "/api/local-competitions",
])
const writes = new Set([
  "/api/workshop/playground",
  "/api/workshop/inspect",
  "/api/auth/sign-in",
  "/api/auth/sign-up",
  "/api/auth/sign-out",
  "/api/workshop/revisions",
  "/api/workshop/coach",
  "/api/workshop/candidates",
  "/api/workshop/sprites",
  "/api/workshop/validate",
  "/api/workshop/tests",
  "/api/local-competitions",
])
const server = createServer(
  { headersTimeout: 10000, requestTimeout: 20000, maxHeaderSize: 16384 },
  async (req, res) => {
    const refuse = (status) => {
      res.writeHead(status, { connection: "close" })
      res.end()
    }
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.setHeader("Referrer-Policy", "same-origin")
    res.setHeader(
      "Content-Security-Policy",
      "frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; connect-src 'self'",
    )
    if (
      req.headers.host !== host + ":" + port ||
      !req.url.startsWith("/") ||
      (req.headers["sec-fetch-site"] === "cross-site" && req.method !== "GET")
    )
      return refuse(403)
    const path = req.url.split("?")[0]
    if (path.includes("..") || path.includes("\\") || /%2f|%5c|%2e/i.test(path))
      return refuse(400)
    for (const header of Object.keys(req.headers)) {
      if (
        header.startsWith("x-forwarded-") ||
        header.startsWith("x-middleware-") ||
        header.startsWith("x-cowards-") ||
        header === "forwarded"
      )
        delete req.headers[header]
    }
    if (req.method === "POST") {
      if (
        !writes.has(path) ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return refuse(403)
      if (req.headers["transfer-encoding"] || !req.headers["content-length"])
        return refuse(411)
      if (Number(req.headers["content-length"]) > 512 * 1024) return refuse(413)
    } else if (req.method === "GET" || req.method === "HEAD") {
      if (path === "/health") {
        res.end("ok")
        return
      }
      if (
        !pages.has(path) &&
        !path.startsWith("/_next/static/") &&
        !/^\/(matches\/[^/]+\/replay|api\/account\/revisions\/[^/]+\/source|api\/workshop\/tests\/[^/]+)$/.test(
          path,
        )
      )
        return refuse(404)
    } else return refuse(405)
    try {
      await handle(req, res)
    } catch {
      if (!res.headersSent) refuse(500)
      else res.destroy()
    }
  },
)
server.maxConnections = 128
server.listen(port, host, () => console.log("Local friends server · " + origin))
