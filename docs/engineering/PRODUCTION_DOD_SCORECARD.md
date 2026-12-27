# Production DoD Scorecard

**PASS means default-enforced on the normal money-path API — not “a class exists if you wire it.”**

OTAIP is a **platform** for building OTA / TMC / airline distribution stacks. This scorecard measures **platform money-path readiness** for builders — not whether the repo contains a finished consumer OTA.

| Enforcement | Meaning |
|---|---|
| `default` | Normal call path cannot bypass the control |
| `opt-in` | Control exists but callers can skip it |
| `unwired` | Primitive only; not on live paths |

Covered money-path surfaces: Connect `createAdapter` (TripPro/Sabre/Travelport+/Navitaire/Amadeus/Verteil/Accelya/HAIP), Duffel (`packages/adapters/duffel/`), Hotelbeds (`packages/adapters/hotelbeds/`), orchestrator live approvals, MCP mutation tools in live mode.

Verified baseline: 77 agents across 12 stages (77/77 pipeline-contracted per `agents.manifest.json`, enforced in CI via `pnpm gen:manifest --check`), 10 distribution adapters (8 Connect + 2 standalone), 3,643 passing tests (19 skipped), 21 publishable `@otaip/*` packages, OTAIP TCK conformance kit (`runAdapterTck`), deterministic `@otaip/evals` hallucination benchmark (18/18 adversarial blocked, 0/7 false positives), and 65 indexed `TODO: DOMAIN_QUESTION` markers (`docs/DOMAIN_QUESTIONS.md`).

| # | Criterion | Status | Enforcement | Evidence |
|---|---|---|---|---|
| 1 | Mutations safe | PASS | default | `createAdapter()` → `GuardedConnectAdapter` (HAIP self-guarded); live refuses raw Connect adapters (`packages/connect/src/__tests__/live-refuse-raw-adapter.test.ts`). Drills: Sabre/Travelport+/Navitaire/TripPro/Amadeus/Verteil/Accelya/HAIP/Duffel/Hotelbeds money-path & OTAIP TCK tests — 503 → one wire; replay → zero; `OUTCOME_UNKNOWN` |
| 2 | Money state survives crash | PASS | default | Effect ledger replay; `listUnresolved` includes aged `pending`; live refuses ephemeral ledgers (`packages/core/src/money-path/__tests__/money-path-executor.test.ts`) |
| 3 | Persistence can do #2 | PASS | default (single-host + multi-node) | Store-declared durability; `FileEffectLedger` + File CAS lockfile (`packages/core/src/persistence/__tests__/cas-persistence.test.ts`), plus `@otaip/persistence-postgres` (transactional `SELECT ... FOR UPDATE` / OCC `UPDATE`) and `@otaip/persistence-redis` (atomic Lua CAS scripts) validated by the shared `runCasConformanceSuite` |
| 4 | Supplier backpressure real | PASS | default | `BaseAdapter` RL+CB on by default; Duffel/Hotelbeds RL+CB on `request()`; HAIP/TripPro mutations via `withRetry` (unsafe → maxRetries 0) — `packages/core/src/rate-limiter/__tests__/rate-limiter.test.ts`, `packages/connect/src/suppliers/haip/__tests__/money-path.test.ts` |
| 5 | Live tickets not invented | PASS | default | `issueTickets` liveMode guard; Duffel maps order documents only |
| 6 | Irreversible LLM gate has teeth | PASS | default | Orchestrator HMAC + durable single-use. MCP live: no tmpdir fallback; requires inject or `OTAIP_MCP_APPROVAL_STORE_PATH`; tokens bind via `mcpMutationApprovalInput(tool, args)` so ticket≠cancel; restart-replay refuses consumed jti (`packages/connect/src/channels/claude/__tests__/mcp-live-approval.test.ts`) |
| 7 | Reversal works | PASS | default | `executeReversal` shared executor; void/refund fail closed without capability; Duffel air cancel via `order_cancellations` confirm (once); Hotelbeds activity/transfer hard cancel once (`money-path` / adapter cancel drills) |
| 8 | Ops see/stop damage | PASS | default | Durable damage visibility = `FileEffectLedger.listUnresolved` across fresh instance (`packages/core/src/effect-ledger/__tests__/file-ledger-crash-visibility.test.ts`) + `OTAIP_MUTATION_KILL_SWITCH=1`. `MutationOpsCollector` is in-process only |

**Score: 8 / 8 PASS** under **default-enforced platform money-path** definition (fault-injection drills + File CAS, Postgres CAS, and Redis CAS conformance suite).

**Platform ready for builders.** `@otaip/persistence-postgres` and `@otaip/persistence-redis` provide multi-node CAS adapters (`durability: 'durable'`); Connect `BookingPipeline` and `PaymentHandoff` implement a durable saga over `MoneyPathExecutor` / `executeReversal` with a token-only `PaymentProviderAdapter` bridge; `@otaip/core` exports reusable PII/PCI redaction hooks for `HookRegistry` and `TelemetryProvider` plus PNR-to-Order reconciliation (`reconcilePnrWithOrder`); `@otaip/connect` exports the OTAIP TCK (`runAdapterTck` + sanitized VCR helpers) validating Travelport+, Verteil NDC, and Accelya (FLX) NDC alongside existing adapters; `@otaip/aidm-xml` provides XXE-safe bidirectional IATA AIDM 24.1 / NDC 21.3 XML ↔ JSON mapping; pipeline contract coverage is **77 / 77 agents** (enforced in CI by `pnpm gen:manifest --check`); and `pnpm gen:domain-questions` keeps `docs/DOMAIN_QUESTIONS.md` synchronized (65 markers). Product app (OTA/TMC/airline UX), live supplier/PSP credentials, and live Postgres/Redis infrastructure remain deployer-owned on top of OTAIP.
