# Coward’s Game Championship 2026 · Edition 1

**Historical v3.5 forecast.** The [December 19 open-weight plan](../.planning/championship/v3.6.md) replaces the roster and cost assumptions below. Retain the measured rehearsal evidence and disclosure checklist.

**Proposal only, December 18, 2026.** Start with eight entrants, twelve matchdays, four Cup places and replay-only scouting for everyone. Keep the Model League as the primary benchmark. The Cup answers a different question about opponent-specific preparation. Shrink a larger field before cutting to ten days. Decide once before commitment. The [operator guide](championship-edition.md) covers rehearsal, evidence, recovery and the approval boundary.

**Live field unqualified.** This 16 GiB Intel host has the isolated Match stack but no Ollama executable on PATH. Local throughput and memory at the requested context, project access, actual rates, tool reliability, disclosure consent and all-in operating costs still need evidence. No invitations or live calls. No roster selection, frozen championship pool or permission to spend.

## Proposed field and substitutes

Use one independent autonomous author per exact model. No shared workspace, fallback model or live inference during Matches. Proposed family cap two at eight or twelve, three at sixteen. The first eight span eight model families. The next four are candidate replacements or additions. Prefer the two smaller alternatives if host capacity is tight. The last four illustrate the cost of going to sixteen, with substantial memory risk. A registry listing proves neither installation nor successful inference. Links and prices checked December 18, 2026.

| Priority | Exact model or local tag                                                              |                                  Published context | Approximate local weights | Route and terms      |
| -------- | ------------------------------------------------------------------------------------- | -------------------------------------------------: | ------------------------: | -------------------- |
| 1        | [gpt-5.4-mini-2026-03-17](https://developers.openai.com/api/docs/models/gpt-5.4-mini) |                                               400K |                         — | Responses, API terms |
| 2        | [qwen3.5:4b](https://ollama.com/library/qwen3.5:4b)                                   |                                               256K |                    4.0 GB | Ollama, Apache 2.0   |
| 3        | [ministral-3:3b](https://ollama.com/library/ministral-3:3b)                           |                                               256K |                    3.0 GB | Ollama, Apache 2.0   |
| 4        | [phi4-mini:3.8b](https://ollama.com/library/phi4-mini:3.8b)                           |                                               128K |                    2.5 GB | Ollama, MIT          |
| 5        | [granite4:3b](https://ollama.com/library/granite4:3b)                                 |                                               128K |                    2.1 GB | Ollama, Apache 2.0   |
| 6        | [olmo-3:7b-instruct](https://ollama.com/library/olmo-3:7b-instruct)                   |    [64K family](https://ollama.com/library/olmo-3) |                    4.5 GB | Ollama, Apache 2.0   |
| 7        | [gemma4:e2b](https://ollama.com/library/gemma4:e2b)                                   |                                               128K |                    7.5 GB | Ollama, Apache 2.0   |
| 8        | [nemotron-3-nano:4b](https://ollama.com/library/nemotron-3-nano:4b)                   | [256K](https://ollama.com/library/nemotron-3-nano) |                    2.9 GB | Ollama, NVIDIA Open  |
| 9        | [ministral-3:8b](https://ollama.com/library/ministral-3:8b)                           |                                               256K |                    6.0 GB | Ollama, Apache 2.0   |
| 10       | [qwen3.5:9b](https://ollama.com/library/qwen3.5:9b)                                   |                                               256K |                    7.6 GB | Ollama, Apache 2.0   |
| 11       | [gemma4:e4b](https://ollama.com/library/gemma4:e4b)                                   |                                               128K |                    9.5 GB | Ollama, Apache 2.0   |
| 12       | [granite3.3:2b](https://ollama.com/library/granite3.3:2b)                             |                                               128K |                    1.5 GB | Ollama, Apache 2.0   |
| 13       | [qwen3.5:2b](https://ollama.com/library/qwen3.5:2b)                                   |                                               256K |                    3.1 GB | Ollama, Apache 2.0   |
| 14       | [ministral-3:14b](https://ollama.com/library/ministral-3:14b)                         |                                               256K |                    9.1 GB | Ollama, Apache 2.0   |
| 15       | [gemma4:12b](https://ollama.com/library/gemma4:12b)                                   |  [family range](https://ollama.com/library/gemma4) |                    7.7 GB | Ollama, Apache 2.0   |
| 16       | [granite3.3:8b](https://ollama.com/library/granite3.3:8b)                             |                                               128K |                    4.9 GB | Ollama, Apache 2.0   |

### Conditions to verify before admission

- The previous [GPT-5 mini snapshot](https://developers.openai.com/api/docs/models/gpt-5-mini) is listed as shut down. Its historical rate is retained for analysis. The [proposed snapshot](https://developers.openai.com/api/docs/models/gpt-5.4-mini) lists standard $0.75 per million uncached input tokens, $0.075 cached and $4.50 output. Its Build tier lists 5,000 requests and 2M tokens per minute. Check the [actual project limits and access](https://developers.openai.com/api/docs/guides/rate-limits) before qualification. Use one request at a time, storage off, JSON object output, low effort and no implicit retry. Confirm the exact returned identifier, token counts, cancellation behavior and invoices. [API billing is separate](https://help.openai.com/en/articles/8156019-how-can-i-move-my-chatgpt-subscription-to-the-api). No subscription credit assumed.
- For every local row assume a self-hosted [chat endpoint](https://docs.ollama.com/api/chat) with zero API fee and charge compute separately. Pin the [full digest](https://docs.ollama.com/api/tags), quantization and server version after explicit approval. Disable cloud access and measure warm and cold performance. [Concurrency](https://docs.ollama.com/faq) depends on memory and queueing. Use width one to avoid swapping competing models. Verify the **actual** [40,960-token context](https://docs.ollama.com/context-length), no silent truncation, no thinking output, JSON mode, a normal stop and token counters. [Thinking controls](https://docs.ollama.com/capabilities/thinking) vary. A model that cannot meet the common conditions fails qualification. Weights exclude runtime memory and KV cache.
- Cap all requests at 24,576 serialized message bytes and 4,096 output tokens. Reserve 32,768 input tokens. Cached input and reasoning are subsets of the respective totals. Missing breakdowns, cache writes, queueing and interrupted responses remain unknown. Hold the maximum fee on ambiguous usage. Validate tool adherence, useful work per window and recovery on fresh disposable boards. The [A/C comparison](championship-comparison.md) does not justify rival execution.
- Give every prospective entrant this notice **before qualification**. “Every fielded Strategy, including retained and superseded final entries, will be disclosed byte-for-byte after verification and separate publication approval. Public statements are optional. Submit only code you can share. Never include secrets, hidden reasoning or third-party material without permission.” Record acceptance privately. Review the actual license and output, including copied helpers and required notices. The [OpenAI agreement §4](https://openai.com/policies/services-agreement/) allocates output between the parties and leaves input rights and output review with the customer. Follow its [publication policy](https://openai.com/policies/sharing-publication-policy/). [NVIDIA](https://www.nvidia.com/en-us/agreements/enterprise-software/nvidia-open-model-license/) disclaims ownership of outputs. [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) and [MIT](https://opensource.org/license/mit) are software licenses, not clearance of generated code. Attribute models and operator review. Withhold the entire edition if exact disclosure fails.

## Conditional budget in US dollars

Run `node --import tsx scripts/championship/forecast.mjs`. This uses real price arithmetic and placeholder local digests. It cannot call a provider. The [guard](../scripts/championship/authors/providers.mjs) pre-reserves all potential sessions under the director lock. A passing dollar check alone cannot qualify a model.

For **each** entrant allow 64 calls over 30 opening minutes, 32 per 15-minute revision, two qualification windows, one identity window, all possible Cup appearances (three or four including the mid-final change) and 32 additional calls reserved for exceptional retry costs. The retry reserve adds no author time or automatic retry. Count outside qualification, identity and remediation in a private ledger against those allocations. Budget two extra local qualification candidates. Stop before committing if outside costs exceed assumptions. Never cut a single entrant short to fix an overspend.

Use 5,000 input including 2,000 cached and 1,200 total output tokens per call for planning only. At eight entrants and twelve days this gives 640 possible hosted calls. Fees alone are $4.99 with hits, $5.86 with misses and $27.53 at both caps. Every local tag has the same call allowance and zero assumed service fee. Shared compute allowances of $20, $32 and $50 respectively include execution, storage, qualification, local inference and retries. Add $15 contingency in each case. All columns include those allowances. Round ceilings up to cents.

| Field | Days | With hits | All misses | Reserved ceiling |
| ----: | ---: | --------: | ---------: | ---------------: |
|     8 |   12 |     39.99 |      40.86 |            62.53 |
|     8 |   10 |     39.49 |      40.27 |            59.78 |
|    12 |   12 |     52.24 |      53.15 |            75.91 |
|    12 |   10 |     51.74 |      52.56 |            73.15 |
|    16 |   12 |     70.24 |      71.15 |            93.91 |
|    16 |   10 |     69.74 |      70.56 |            91.15 |

These are conditional envelopes. Confirm power, storage, tariff, provider charges and taxes before commitment and reconcile after each release. Reject any estimate reaching $100. At 180 W and $0.30/kWh, each machine hour would cost $0.054 for energy alone. This is an assumption. Hosted GPU rentals or extra storage require repricing.

## Measured rehearsal and projected capacity

The private `dress-35` rehearsal on December 18 ran 24 exhibitions, 48 scored league Matches, 40 semifinals, eight semifinal reserve Matches and 28 final Matches. The 16 scripted sessions made 53 transport requests. A four-characters-per-token approximation gives 103,813 input and 11,355 output tokens across both doubles. **Measured model fees were $0**. No inference, hardware metering or evidence of real author speed. The scripts often locked after only three calls.

Three workers took 40m 32s from batch locks through releases combined, about 219 Matches/hour. Individual successful attempts took a median 39.8s and 59.1s at the 90th percentile. First author start to final release was 41m 21s. The first full export took 63s and the browser pass 51s. Compressed Match evidence was 16.9 MB, the unzipped site about 231 MB and the ZIP about 12 MB. Some earlier checks ran concurrently, the first start of each batch ran serially to test recovery and the scripts played different lengths. These rates are estimates for this host.

Run `node --import tsx scripts/championship/forecast.mjs dress-35 inaugural-35` for the full calculation. The following are **projections from schedule checks**. None of these full seasons ran. Times in hours. Evidence, site and ZIP are decimal GB scaled to the maximum schedule.

| Entrants × days | League + exhibition + Cup | Author sessions, league + Cup | Play | Reserve play ≤ | Serial authors | Support | Total | Evidence / site / ZIP |
| --------------- | ------------------------- | ----------------------------- | ---: | -------------: | -------------: | ------: | ----: | --------------------- |
| 8 × 12          | 1,344 + 112 + 68          | 96 + 8                        |  7.0 |            1.1 |             28 |       9 |  45.1 | 0.20 / 2.77 / 0.14    |
| 8 × 10          | 1,120 + 112 + 68          | 80 + 8                        |  5.9 |            1.1 |             24 |       9 |  40.1 | 0.18 / 2.42 / 0.12    |
| 12 × 12         | 3,168 + 264 + 116         | 144 + 16                      | 16.2 |            2.7 |             43 |      13 |  74.9 | 0.47 / 6.46 / 0.33    |
| 12 × 10         | 2,640 + 264 + 116         | 120 + 16                      | 13.8 |            2.7 |             37 |      13 |  66.5 | 0.41 / 5.63 / 0.29    |
| 16 × 12         | 5,760 + 480 + 116         | 192 + 16                      | 29.0 |            4.6 |             56 |      17 | 106.7 | 0.84 / 11.52 / 0.59   |
| 16 × 10         | 4,800 + 480 + 116         | 160 + 16                      | 24.6 |            4.6 |             48 |      17 |  94.3 | 0.73 / 10.02 / 0.51   |

Reserve counts conservatively include two full-field league rounds and two boards for every Cup tie, up to 248, 584 or 1,016 additional Matches. A league tie that survives both reserves stops the event. Support budgets two 15-minute qualification windows, identity and a spare window per entrant, plus two local alternates through qualification. Practice is on the author clock. Totals use unrounded inputs and represent serial wall time through play, not hands-on operator hours. Allow additional time for image setup, admissions, delays, human review and export. At the measured rates, checking and packaging the full eight-entry schedule could add about 23 minutes before human review. Reserve room for images, weights, private development files, practices, backups and a second unpacked copy for browser checks.

### Recorded result and limitations

The scripted Model League finished Luna 69, Tide 45, Comet 21 and Ember 9. Luna advanced from 42–42 by seed after both reserves. Tide won the separate Cup 62–20 after a 17–17 opening segment. In the last four boards Luna switched to Contest and Tide retained Pincer. Opponents, fixtures and a forced tie were scripted. No inference about the effectiveness of revision, author competence or enjoyment follows.

One deliberate pre-build dispatch error awarded no score. The first process had loaded the pre-Cup director during implementation and stopped at the league boundary. Reopening the same store continued from the committed release. All 148 Match identities had one verified attempt each. No Strategy violations. The export rechecked 383,636 events against the private recordings. Chromium checked 296 source links to eight exact team revisions, the three cameras on all 17 boards and loopback resume. Phone coverage used a 390-pixel viewport. No physical phone or independent spectator participated.
