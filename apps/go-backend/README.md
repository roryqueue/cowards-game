# Coward's Game Go backend

## Local Workshop

The [local launcher](../../docs/local-alpha.md#start-the-server) selects `local-workshop` mode. Go owns the PostgreSQL Match queue, claims work, calls the separate runtime service and records results for practice and unranked competitions. Strategy code runs inside isolated containers outside Go.

The worker checks [both seats’ order format and visibility](../../CowardsGameSpec_LocalPlay_v2.0.md#matching-compatibility-and-replay). New drafts use Structured orders and Stone cover. Fixed practice series and their rematches use JSON and Clear. The local queue has no counted authority.

## Read-only fixture mode

Fixture mode serves generated TypeScript parity fixtures. Its routes include

- `GET /health`
- `GET /public/players/{handle}`
- `GET /public/ladders/{seasonId}`
- `GET /public/matchsets/{matchSetId}/summary`
- `GET /public/replays/{matchId}/metadata`
- `GET /public/replays/{matchId}/evidence`
- `GET /public/strategies/{strategyId}`
- `GET /analytics/runs/{runId}/summary` with an operator-configured bearer token mapped to the fixture owner

The service loads committed fixture JSON from `testdata/service-fixtures`, validates the top-level DTO shape, checks every served file against the TypeScript-generated `fixture-manifest.json` SHA-256 manifest, and rejects fixtures containing canonical private service fields before serving. Regenerate and check those fixtures from the repository root:

```sh
pnpm go:parity:generate
pnpm go:parity
```

Run the fixture server from this directory with Go installed. Use a free port if the Workshop is running.

```sh
go test ./...
COWARDS_GO_BACKEND_DATA_MODE=fixtures COWARDS_GO_BACKEND_ADDR=127.0.0.1:8097 go run .
```

The example overrides the default address of `127.0.0.1:8087` with `COWARDS_GO_BACKEND_ADDR`.
The default fixture directory is `testdata/service-fixtures`; override it with `COWARDS_GO_BACKEND_FIXTURE_DIR`.
Owner-scoped analytics reads are disabled until a bearer token is configured with `COWARDS_GO_BACKEND_OWNER_TOKENS`, using comma-separated `token=ownerUserId` pairs. The token resolves a viewer identity locally. An owner ID header grants no access.

## Live mode

The separate `live` mode serves lifecycle and public evidence contracts against the configured database. Strategy execution stays behind the runtime service. The owner-scoped analytics fixture above is for parity checks only.
