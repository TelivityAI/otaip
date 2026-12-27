# OTAIP Roadmap

This roadmap outlines the planned evolution of the Open Travel AI Platform (OTAIP). Items are grouped into sequential phases; each phase ships standalone value and passes CI before the next begins.

All travel domain rules must come from authoritative specifications and `docs/knowledge-base/`. Where supplier, ATPCO, or IATA rules are absent, OTAIP surfaces `// TODO: DOMAIN_QUESTION` markers rather than inventing behavior.

## Current Baseline (v0.7.x)

- **77 agents** across 12 operational stages (0–9, `core`, 20), including Lodging `20.8` (Activity Search) and `20.9` (Transfer Search)
- **77 pipeline-contracted agents** validated through the 6-gate `PipelineOrchestrator` (see `agents.manifest.json`)
- **10 distribution adapters**: 8 Connect framework adapters (Amadeus, Sabre, Travelport+, Navitaire, TripPro/Mondee, Verteil NDC, Accelya FLX NDC, HAIP) and 2 standalone adapters (`@otaip/adapter-duffel`, `@otaip/adapter-hotelbeds`)
- **IATA AIDM 24.1 / NDC 21.3 interop**: `@otaip/aidm-xml` (XXE-safe bidirectional XML ↔ JSON) + `reconcilePnrWithOrder` in `@otaip/core`
- **Money-path readiness**: 8/8 default-enforced platform criteria in [docs/engineering/PRODUCTION_DOD_SCORECARD.md](docs/engineering/PRODUCTION_DOD_SCORECARD.md)
- **Node.js 22 LTS & 24** compatibility (21 publishable `@otaip/*` packages)

## Phase 1 — Repository Hygiene, Node 22 LTS & OSS Governance

- Canonicalize repository URLs to `TelivityAI/otaip` across package manifests and documentation
- Reconcile agent, contract, adapter, and test counts across `README.md`, `docs/agents.md`, `docs/architecture.md`, `docs/architecture/ADAPTER_STATUS.md`, and `docs/engineering/PRODUCTION_DOD_SCORECARD.md`
- Extend `scripts/generate-manifest.ts --check` in CI to catch agent, contract, and adapter count drift
- Relax `engines.node` to `>=22.14.0` and run CI on a Node 22 + 24 matrix
- Refresh `SECURITY.md`, publish `ROADMAP.md`, and enable npm provenance attestations (`--provenance`) in `.github/workflows/publish.yml`

## Phase 2 — Benchmarks, Zero-Key Demo & Interactive Playground

- **Travel AI Hallucination Benchmark (`@otaip/evals`)**: deterministic harness comparing raw LLM tool-calling against OTAIP's 6-gate `PipelineOrchestrator` across fabricated offer IDs, intent drift, married-segment breaks, void-window rules, Cat 31/33 partial-refund cases, EU261/US DOT eligibility, and unapproved irreversible mutations
- **Zero-Key CLI Demo (`npx @otaip/cli demo`)**: end-to-end search, price, blocked hallucination, approved book, and ticket walkthrough using `MockDuffelAdapter` and `MockHotelbedsAdapter`
- **Full-Agent Interactive Playground**: expand the Platform UI playground to dispatch contracted/query agents from `agents.manifest.json` with a live 6-Gate Pipeline Inspector and static/container build

## Phase 3 — Multi-Node Production Infrastructure

- **Multi-Node CAS Persistence** *(implemented)*: `@otaip/persistence-postgres` and `@otaip/persistence-redis` implementing `CompareAndSwapPersistenceAdapter` and `VersionedAggregateStore` with shared conformance tests for crash recovery and approval replay protection
- **Production `BookingPipeline` Saga & PSP Bridge** *(implemented)*: durable saga in `packages/connect/src/pipeline/` built on `MoneyPathExecutor` and `executeReversal`, plus a token-only `PaymentProviderAdapter` interface
- **100% Pipeline Contract Coverage** *(implemented)*: `AgentContract` definitions across 77/77 agents, with `with_contract === total` enforced in `pnpm gen:manifest --check`
- **PII/PCI Redaction Middleware** *(implemented)*: reusable lifecycle and telemetry hooks in `@otaip/core` that scrub passport numbers, DOB, APIS fields, and PAN-like patterns from spans, logs, and LLM context

## Phase 4 — Distribution Expansion & IATA ONE Order Interop

- **Adapter Conformance Kit** *(implemented)*: shared `runAdapterTck` harness and sanitized VCR HTTP fixture helpers in `packages/connect/src/tck/` validating search, price, guarded mutations, rate limiting, circuit breakers, reversal, `OUTCOME_UNKNOWN`, health checks, and optional `OrderOperations`
- **New Distribution Adapters** *(implemented)*: Travelport+, Verteil NDC, and Accelya (FLX) NDC built on `BaseAdapter` / `GuardedConnectAdapter` and verified by the OTAIP TCK
- **IATA AIDM 24.1 XML/JSON Interop** *(implemented)*: `@otaip/aidm-xml` providing XXE-safe bidirectional mapping between OTAIP JSON `Offer`/`Order` schemas and IATA AIDM 24.1 / NDC 21.3 XML envelopes, plus `reconcilePnrWithOrder` in `packages/core/src/orders/bridge.ts`
- **Categorized Domain Questions Index** *(implemented)*: `scripts/extract-domain-questions.ts` (`pnpm gen:domain-questions`) extracts all 65 `TODO: DOMAIN_QUESTION` markers across `packages/` into [docs/DOMAIN_QUESTIONS.md](docs/DOMAIN_QUESTIONS.md) grouped by `ATPCO`, `BSP`, `NDC`, `GDS`, `Lodging`, and `Other`

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup and guidelines. Questions or proposals for roadmap items are welcome via GitHub Issues and Discussions on [TelivityAI/otaip](https://github.com/TelivityAI/otaip).
