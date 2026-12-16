# @cowards/runtime-js

JavaScript and TypeScript Strategy Revision authoring support for Coward's Game.

## Safe Public API

The default `@cowards/runtime-js` entrypoint is safe-only. It exports package metadata, deterministic hashing helpers, source validation, transpile-only compilation, immutable Strategy Revision construction, and revision validity checks.

It does not export executable runtime APIs, worker-thread helpers, filesystem access, network access, or engine execution hooks.

## Local execution

The [local runtime service](../../apps/runtime-service/src/local.ts) uses `openPracticeContainer` from `@cowards/runtime-js/worker` for each side. It checks the submitted revision and its settings before dispatch. The web app and Go queue never execute player source. See [local execution and limits](../../docs/local-alpha.md) and the [v3.0.1 local play rules](../../CowardsGameSpec_LocalPlay_v2.0.md).

## Worker adapters

The worker entry point exports `createRuntimeFromRevision`, which adapts a validated Strategy Revision to the engine's synchronous `StrategyRuntime` interface, plus `RUNTIME_TIMEOUT_MS` for the worker bridge default timeout.

## Strategy Authoring Contract

A TypeScript Strategy exports a default object with two synchronous methods.

- `selectActivations(input)` returns activation orders and StrategyMemory.
- `soldierBrain(input)` returns exactly one Action and SoldierMemory.

Each Round, order `activationCount` distinct friendly ACTIVE Soldiers or all of them if fewer remain. The engine preserves a valid list and fills missing slots in Soldier number order without objectives. Handle an absent `input.objective` in every SoldierBrain. See [Round selection](../../CowardsGameSpec_CycleInterleaved_v1.4.md#round-selection) for examples and invalid orders.

The authoring API accepts TypeScript syntax, but support is transpile-only. It does not perform full typechecking or inject helper libraries.

## Historical worker-thread prototype

The Phase 4 prototype used one-shot Node worker threads. Its checks alone cannot isolate hostile code. Current local Matches use the container path above.

## Forbidden Capabilities

Validation rejects imports, dynamic imports, `eval`, `Function`, `process`, `require`, filesystem and HTTP module tokens, `fetch`, clocks, randomness, worker spawning, child processes, WebAssembly, and package installation commands.

The worker harness also shadows key globals at execution time and reports `FORBIDDEN_CAPABILITY` when blocked names are accessed through the prototype runtime boundary.

## Failure Semantics

Runtime execution returns typed violations instead of throwing into the engine:

- `INVALID_OUTPUT` for malformed or Promise-like strategy outputs.
- `OVERSIZED_OUTPUT` for memory or objective payload schema size failures.
- `THROWN_EXCEPTION` for strategy exceptions.
- `FORBIDDEN_CAPABILITY` for blocked runtime access.
- `TIMEOUT` for worker execution timeouts.

The engine remains the owner of memory updates, activation interruption, stoning, and Chronicle event emission.

## Phase 4 Non-Goals

Phase 4 does not provide persistence, match orchestration, Workshop UI, helper injection, multi-language runtimes, strict exhaustive grammar, or production-grade hostile-code isolation.
