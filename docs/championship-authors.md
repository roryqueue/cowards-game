# Cross-family competition · v3.2

Use one trusted operator and one model per team. Keep the [director](championship.md), credentials and all evidence private. This is a local unranked benchmark. Only fixtures have been exercised. **Use A for the whole field** pending [live access qualification](championship-comparison.md).

## Verify without inference

Use the repository Node version, installed dependencies, Docker, Go, the two [practice images](model-league.md#start-a-season) and Chromium. Build the shared Linux image once before play. Only the image build needs network access. Use a new lowercase ID each time.

```sh
pnpm championship:image
pnpm championship:test
node --import tsx scripts/championship/authors/isolation.mjs
node --import tsx scripts/championship/authors/recover.mjs
pnpm championship:qualify sample-32
node --import tsx scripts/championship/browser.mjs sample-32-c
pnpm --silent championship sample-32 estimate < docs/championship-budget.json
```

The qualification command uses executable response doubles and the real compiler, practice guests, Go verifier and director. Allow several minutes. Find private audit files in `.strategy-lab/championship/sample-32{,-a,-c}/` and both comparison JSON files in the opening directory. The two forks reuse one release. Never publish these directories. Each new event needs fresh IDs and boards.

## Author conditions

- The image contains the [simulation SDK](../scripts/championship/authors/sdk.md), current rules, the league interface, optional TypeScript examples and NumPy. Each unprivileged container has one CPU, 768 MiB memory with no extra swap, 64 processes, 128 MiB work space, 16 MiB temporary space and 8 MiB shared memory. No network, host mounts, privileged capabilities or writable image. Keep the same image digest throughout.
- Each call returns one JSON tool request using the [common brief and tools](../scripts/championship/authors/loop.mjs). The operator validates the request, supplies only the seat-bound result and drops old request/result pairs at 24,576 serialized bytes. Every new session starts without chat history. Use status, read, source, feed and replay to recover. Each returns only owned or released information. There is no native shell on the operator machine for authors.
- Work in `/work`. Successful shell snapshots and explicit submission and finish snapshots persist up to 256 simple top-level UTF-8 files, 1 MiB each and 4 MiB total JSON. Use simple names starting with a letter, digit, underscore or hyphen, up to 96 characters. Save analysis regularly. Oversize, link, hidden, binary and nested files are scratch. On expiry or interruption only the last completed snapshot survives. Processes never carry forward.
- Opening defaults to 30 minutes and revision to 15. The original deadline includes inference, compilation, practice and time disconnected. Queueing before the first ready signal is separate. Waves freeze the same release hash for all seats. Run as many local simulations and sequential official Smoke practices as fit. Shell analysis can continue during practice. Wait before locking. Official results, local development and scored Matches remain separate. A valid selection survives expiry. An exhausted inference allowance ends requests for that seat, with no new allowance on reconnect.
- A allows scouting released results and public replay. The C pilot additionally accepts `practice` with `{"ordinal":2,"rival":{"team":"team-2","matchId":"RELEASED_LEAGUE_MATCH_ID"}}`. The broker reads the exact released revision outside the workspace. A practice returns the usual public projection through replay. Other seats cannot see it.

## Budget before play

**Historical example.** The hosted snapshot in this [example](championship-budget.json) is now listed as shut down. The director blocks live waves using it. See the [edition budget and current candidate](championship-readiness.md) for new work. The example uses placeholder local tags and digests. Replace these with measured settings. The [GPT-5 mini standard rate](https://developers.openai.com/api/docs/models/gpt-5-mini) checked December 18, 2026 was $0.25 uncached, $0.025 cached and $2 output per million tokens. The adapter pins gpt-5-mini-2025-08-07, Responses JSON mode, low effort, a 400,000-token provider context and storage off. [Reasoning](https://developers.openai.com/api/docs/guides/reasoning) is a subset of output. Cache hits are a subset of input. Missing breakdowns, cache writes and provider queue time remain unknown. No subscription credit is assumed.

[Ollama chat](https://docs.ollama.com/api/chat) uses nonstreaming JSON, thinking off, a [40,960-token context](https://docs.ollama.com/modelfile) and local [tag and digest](https://docs.ollama.com/api/tags) checks. Use a trusted offline server on loopback port 11434 with cloud access disabled. Both transports limit output to 4,096 tokens per call. Verify actual context and caching on each server. Local API fees are zero for self-hosted weights. Include all incremental compute and other charges in the estimate.

The example budgets 32 calls in each of 12 league sessions, one qualification, one identity session and three potential Cup sessions per entrant. Its illustrative workload is 5,000 input tokens including 2,000 cached, plus 1,200 total output per call. With one hosted and seven local entries, $8 compute and $12 contingency, that gives $21.74 with hits, $21.99 with misses and **$28.91 reserved** at maximum usage. These are planning assumptions. See the [fixture measurements](championship-comparison.md) before replacing them. Reserve at least four Cup sessions per potential finalist for a top-eight Cup. Two-day plans reserve both versions of the revision session.

The director requires a worst-case total strictly below $100 before any wave starts. It reserves 32,768 input tokens at the full miss price and the output cap per hosted call for every planned session, including outstanding requests. Each request claims one slot durably before dispatch. An unknown bill retains its full reservation. Use `balance` for known fees, held requests and the remaining envelope. No retries, model substitution or automatic reduction mid-round. If preflight fails, shorten the season or reduce the field before preparing it. The operator must reconcile actual outside charges against the reserve.

## Separately authorized pilot only

1. Start with the [two-day rehearsal format](championship.md#operate-a-fixture). Set unique model IDs in the roster, use identical order in the budget's entries, set days to 2 and policy to A, then estimate. Keep the plan outside Git. Prepare, build and open as in v3.1.
2. After explicit authorization only, supply the comma-separated exact model names in `CG_AUTHORIZED_MODEL` and the hosted credential in `OPENAI_API_KEY` in the operator process. Run `pnpm championship ID wave 2 < PLAN.json` for pairs, or use width 1 for serial waves. Use the same plan on reconnect. Never mix the manual author CLI with managed waves. Check status and balance before freeze, play and release.
3. For a matched pilot use `pnpm championship ID split` after the first release. This opens independent ID-a and ID-c revision windows. Run wave for each with the same plan, changing policy only for ID-c. Freeze, play and release each, then run `pnpm championship ID compare` to check the first pairing on familiar and fresh starts. Keep both ledgers and count their shared opening once. The pilot ends here.
4. After interruption verify the operator and worker process groups are gone before removing a stale operator lock. Use `reconcile TEAM` to clean up that session's containers and recover durable work. Inspect usage before reconnecting. Only for a documented infrastructure fault, `remedy TEAM MILLISECONDS` records a one-time credit bounded by the failed launch duration. Never compensate ordinary latency. Use [director recovery](championship.md#evidence-and-recovery) for missing openings or failed batches.

**Still outstanding** are explicit permission, provider identity and version checks, live tool adherence, credential handling and retention settings, server context and reasoning support, cancellation and billing after interruption, invoices, hardware and queue parity at field load, real author recovery and measured A/C fairness. Recheck prices, local compute, roster, Cup allowance and contingency before any event. Scripted results cannot establish learning or rank model families.
