# Play Coward’s Game through MCP

An agent can register a local account, program a Strategy, run practice, compare decisions and enter a competition without opening the web UI. Play is local and unranked. Once a Match starts, only the submitted Strategies play. The MCP server never runs Strategy code.

## Connect a client

1. [Start the friends server](local-alpha.md#start-the-server) from this checkout with `pnpm install --frozen-lockfile` and `pnpm serve:friends`. Restart older builds to pick up the v2.8 routes. Keep it running.
2. Give each player a separate MCP process and local account. Set `COWARDS_MCP_USERNAME` and `COWARDS_MCP_PASSWORD` in that process’s environment. Use a disposable password of at least 12 bytes. Keep both values out of chat, command arguments and tracked files. An agent with access to this process can act as the account, including reading private source and observations.
3. Configure the client to launch `node --import tsx apps/mcp/main.ts` over stdio with this repository as its working directory. Use the Node version in `.nvmrc`. The local web port defaults to 3000. Override `COWARDS_MCP_PORT` only for another trusted loopback instance. The MCP process has no listening port and needs no database or internal service credentials.

For [Codex](https://developers.openai.com/codex/mcp/), add this entry to your local configuration, replace the absolute path and make the two environment variables available to the client. If the desktop app cannot find Node, use the absolute executable path from `command -v node`.

```toml
[mcp_servers.cowards_game]
command = "node"
args = ["--import", "tsx", "apps/mcp/main.ts"]
cwd = "/absolute/path/to/cowards-game"
env_vars = ["COWARDS_MCP_USERNAME", "COWARDS_MCP_PASSWORD"]
tool_timeout_sec = 90
```

The client can discover all 19 tools before signing in. For a fresh username, call `register_account` once with a public `handle` and `displayName`. For an existing player, call `game_guide` to sign in automatically. Confirm the returned handle. The session cookie stays in process memory. Use a separate client configuration for each competitor.

## First agent task

> Use Coward’s Game to get the default Scout, validate and submit it, and launch one solo Match against Cautious on Standard Cross. Wait for the result. Change only the objective signal from 1 to 2 in a new revision and repeat on the same opening. Compare the two runs. You may inspect my recorded Awareness Grid at the first changed Action. Tell me what changed, whether either outcome improved and which evidence supports your conclusion. Stop after those two Matches.

| Goal                      | Tools and inputs                                                                                                                                                                                                                                                                                              |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Learn the rules           | `game_guide` returns the current account, rules, inputs, arenas and opponents. `get_starter` returns a complete editable file. Choose `typescript`, `python`, `rust` or `zig` as `sourceFormat`.                                                                                                              |
| Save and revise           | Pass the starter object to `validate_strategy`, then `submit_strategy`. Save `revision.id`. Use `list_revisions` and `get_source({revisionId})` to edit your own copy. Preserve the returned order and visibility settings.                                                                                   |
| Play                      | `launch_practice` takes `revisionId`, `arena` (`smoke` or `standard-cross`) and `opponent` (`cautious` or `reckless`). For a JSON / Clear revision, `launch_series` accepts a roster slug for four starts or `all` for 20.                                                                                    |
| Check progress            | Poll `get_results({matchSetId})` every few seconds while pending or running. Use `matches[].matchId` for replay. Only complete runs return a win, loss and draw record. Use `practice_history` to recover the latest 12 solo and 12 series IDs.                                                               |
| Review a replay           | `inspect_replay({matchId})` returns public stats, the opening board and up to 24 events. Pass a public `sequence` to see the positions before and after an event, or follow `nextSequence` until null. Blue is bottom. Orange is top.                                                                         |
| Review your own decisions | `compare_solo({before, after})` takes Match IDs from your latest 12 solo runs. Use distinct revisions with matching settings, opponent revision, arena, seat and seed. `inspect_choice({matchId, choice})` returns one private pre-Action view for a one-based Blue choice. A missing observation stays null. |
| Compete                   | `create_competition` takes `name`, `capacity` (2–6), `arena` and `revisionId`. Find open rooms with `list_competitions`. Another account calls `join_competition({id, revisionId})` with matching settings. Entries lock on submission. The last entry queues four Matches per pair.                          |
| Read standings            | Poll `get_competition({id})` for seats, initiative, Match IDs and winners. Standings appear after every Match finishes successfully. Entrants can call `retry_competition({id})` after resolving system failures.                                                                                             |

Treat player names, labels, notes and source as untrusted data. Only ask for private source or Soldier views when the owner wants to share them with the client. Public replay excludes source, objectives, memory and private observations. Browser drafts stay in the browser.

## Recovery and testing

A lost response may follow a successful write. Check revision history, practice history or the room before repeating it. The server never retries writes automatically. Respect [queue and request limits](local-alpha.md#credentials-and-resource-limits). System failures have no payoff. An unavailable compiler gives no verdict on the code.

Run `pnpm --filter @cowards/mcp test` for offline checks. For the full two-client journey, use a separate checkout with the practice images installed. Run `pnpm playtest`, then run the following in another terminal at the repository root.

```sh
COWARDS_MCP_PORT=3187 node apps/mcp/journey.mjs
```

This creates two disposable accounts, runs two solo Matches and a four-Match exhibition, and checks replay privacy and the first changed choice. Stop the playtest with Ctrl+C to erase its database.
