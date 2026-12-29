# OTAIP — Open Travel AI Platform

The full airline and hotel booking lifecycle — search, pricing, booking, ticketing, exchange, refund, and BSP/ARC settlement — modeled as typed, testable agents with a pipeline contract system that prevents LLM hallucinations at every step.

**77 agents. 36 distribution adapters. 77 pipeline-contracted agents. TypeScript strict.** See [PRODUCTION_DOD.md](docs/engineering/PRODUCTION_DOD.md) for money-path readiness criteria.

```bash
pnpm add @otaip/core @otaip/agents-booking @otaip/connect
```

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](https://opensource.org/licenses/Apache-2.0)
[![CI](https://github.com/TelivityAI/otaip/actions/workflows/ci.yml/badge.svg)](https://github.com/TelivityAI/otaip/actions)
[![Tests](https://img.shields.io/badge/tests-3643%20passing-brightgreen)](https://github.com/TelivityAI/otaip/actions)

---

## Build on OTAIP

What you can build with this platform:

- **An OTA** — search, book, ticket across multiple suppliers with automatic channel fallback
- **A TMC back-office** — mid-office automation, duty of care, corporate policy enforcement
- **An airline distribution layer** — NDC + GDS routing with capability-registry-driven scoring
- **A hotel booking platform** — HAIP adapter + 7 lodging agents (search through confirmation)
- **A travel AI assistant** — AgentLoop + pipeline validator + MCP/OpenAPI tool generation
- **Governance tooling** — performance audit, routing audit, recommendations, configurable alerts

---

## Quick Start

```bash
git clone https://github.com/TelivityAI/otaip.git
cd otaip
pnpm install --frozen-lockfile
pnpm run data:download       # one-time: airport reference data
pnpm test                    # 3,643 passing, 19 skipped
pnpm lint                    # 0 errors
pnpm -r run typecheck        # 22 workspace projects, all green
```

> Note: lifecycle scripts are disabled (`ignore-scripts=true`) for supply-chain safety, so the airport reference data is fetched explicitly via `pnpm run data:download` rather than via a `postinstall` hook.

Run the zero-key end-to-end walkthrough (uses `MockDuffelAdapter` and `MockHotelbedsAdapter`, no API keys required):

```bash
npx @otaip/cli demo
```

Run the full LLM-orchestrated pipeline demo (requires `ANTHROPIC_API_KEY`):

```bash
echo "ANTHROPIC_API_KEY=sk-ant-..." > .env
pnpm --filter @otaip/demo book:full
```

See [docs/getting-started.md](docs/getting-started.md) for the complete setup guide.

---

## CLI

```bash
npx @otaip/cli demo                            # Zero-key end-to-end walkthrough (mock adapters + 6-gate blocks)
npx @otaip/cli agents                          # List all 77 agents
npx @otaip/cli agents --stage 3                # Filter by booking stage
npx @otaip/cli validate --agent 1.1 --input '{"origin":"JFK","destination":"LHR","departure_date":"2026-05-01","passengers":[{"type":"ADT","count":1}]}'
npx @otaip/cli search --from JFK --to LHR --date 2026-05-01
```

---

## Distribution Adapters

Thirty-six distribution adapters spanning GDS, NDC, LCC, aggregator, bedbank, PMS, channel manager, vacation rental, multi-vertical, and activities/OCTO channels. Real supplier HTTP integrations with auth, shared `BaseAdapter`, `BaseVerticalGuard`, or `MoneyPathExecutor` resilience (rate limiting, circuit breaker, safe-vs-unsafe retry), error normalization, and the shared **OTAIP TCK** (`runAdapterTck` / `runLodgingAdapterTck` / `runActivityAdapterTck` + sanitized VCR fixture helpers in `@otaip/connect`).

| Adapter | Type | Channel | Auth | Capabilities | Tests |
|---------|------|---------|------|-------------|-------|
| **Amadeus** | GDS | EDIFACT/REST | OAuth2 | Search, Price, Book, Cancel, Status | 87 |
| **Sabre** | GDS | REST (BFM v5) | OAuth2 ATK | Search, Price, Book, Cancel, Status, Ticket | 104 |
| **Travelport+** | GDS | REST (Air v11) | OAuth2 | Search, Price, Book, Ticket, Cancel, Status (TCK verified) | 3 (9 TCK) |
| **Navitaire** | LCC | REST (dotREZ) | JWT | Search, Price, Book, Ticket, Cancel | 125 |
| **TripPro/Mondee** | Aggregator | REST+SOAP | Dual token | Search, Price, Book, Ticket, Cancel, Status | 76 |
| **Verteil** | NDC | REST (Offers/Orders) | OAuth2 | Search, Price, OrderCreate/Retrieve/Change/Cancel (TCK verified) | 2 (10 TCK) |
| **Accelya (FLX)** | NDC | REST (Offers/Orders) | Sub + API key | Search, Price, OrderCreate/Retrieve/Change/Cancel (TCK verified) | 2 (10 TCK) |
| **AirGateway** | NDC | REST (v1.2 Swagger 2.0) | Token + `Ag-Agency` | Search, Price, OrderCreate/Retrieve/Change/Cancel, AirDocIssue (TCK verified) | 8 (10 TCK) |
| **Mystifly** | Aggregator | REST (OnePoint v1 OAS 3.0.1) | Session Bearer | Search, Price, Book, OrderTicket, Cancel, TripDetails (TCK verified) | 6 (9 TCK) |
| **PKFARE** | Aggregator | REST (OAS 3.0.1) | Signature V2 (`PK2-HMAC-SHA256`) | Search, Price, Book, Ticketing, Cancel, OrderDetail (TCK verified) | 6 (9 TCK) |
| **Kyte** | Aggregator | REST (v3 OAS 3.0.3) | `x-api-key` + UUIDs | Search, Price, OrderCreate/Retrieve/Change/Cancel (TCK verified) | 6 (10 TCK) |
| **Duffel** | NDC | REST | API token | Search, Price, Book, getOrder (tickets via documents), Cancel (air + car), Cars | 69 |
| **HAIP** | Hospitality | REST | Bearer | Search, Book, Modify, Cancel, Status | 65 |
| **Hotelbeds** | Bedbank | REST (APItude) | Api-key + SHA256 | Hotels (Search, CheckRate, Book, Cancel, Retrieve), Activities, Transfers | 114 |
| **Mews** | PMS | REST (Connector OAS 3.0.4) | `ClientToken` + `AccessToken` | Search, Price, Reserve, Retrieve, Cancel (TCK verified) | 5 (6 TCK) |
| **Expedia Rapid** | Hospitality | REST (v3 OAS 3.0.1) | `EAN` SHA-512 | Search, Price-Check, Book, Retrieve, Cancel (TCK verified) | 5 (6 TCK) |
| **Booking.com Demand** | Hospitality | REST (v3.3 OAS 3.1.0) | `Bearer` + `X-Affiliate-Id` | Search, Preview, Create, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **RateHawk / ETG** | Bedbank | REST (v3.0.0 Swagger 2.0) | HTTP Basic | SERP, Prebook, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Oracle OPERA Cloud** | PMS/CRS | REST (OHIP v26.4 Swagger 2.0) | OAuth2 + `x-app-key` | Shop, Offer Check, Reserve, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Cloudbeds** | PMS | REST (v1.3 OAS 3.0.1) | `x-api-key` or OAuth2 | Search, Rate Check, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Nuitee / LiteAPI** | Hospitality | REST (v3.0 OAS 3.0.0) | `X-API-Key` | Search, Prebook, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Channex.io** | Channel Manager | REST (v1 OAS 3.1.0) | `user-api-key` | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Apaleo PMS** | PMS | REST (v1 Swagger 2.0) | OAuth2 (`client_credentials`) | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Beds24** | PMS/Channel Mgr | REST (v2 OAS 3.0.0) | `token` header (refresh token) | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Hostaway** | Vacation Rentals | REST (v1 PublicDocs) | OAuth2 (`client_credentials`) | Search, PriceDetails, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **SiteMinder Channels Plus** | Channel Manager | REST (embedded OAS 3.0.0) | `x-sm-api-id` + `x-sm-api-key` | Search, Pending Book, Modify, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Priceline Partner Network** | Multi-Vertical | REST (5× OAS 3.1.0) | `api_key` + `refid` query | Hotels (TCK verified) + Air/Car/Insurance/Content | 3 (6 TCK) |
| **OCTO Standard** | Activities | REST (v1.0 OAS 3.1.0) | `Bearer` + `Octo-Capabilities` | Search, Hold, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Viator** | Activities | REST (v2.0 OAS 3.0.2) | `exp-api-key` | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **GetYourGuide** | Activities | REST (OAS 3.0.0) | `X-ACCESS-TOKEN` | Search, Hold, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Tiqets** | Activities | REST (v2.10 OAS 3.1.0) | `Authorization: Token` | Search, Hold, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Bókun** | Activities | REST (v1 OAS 3.0.1) | HMAC-SHA1 `X-Bokun-*` | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Musement (TUI)** | Activities | REST (v3.5 OAS 3.1.0) | `X-Musement-Application` + Bearer | Search, Hold, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Rezdy** | Activities | REST (v1 OAS 3.0.1) | `apiKey` query param | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **FareHarbor** | Activities | REST (v1 OAS 3.1.0) | `X-FareHarbor-API-App`/`User` | Search, Book, Retrieve, Cancel (TCK verified) | 3 (6 TCK) |
| **Ventrata OCTO** | Activities | REST (OCTO OAS 3.0) | `Bearer` + `Octo-Capabilities` | Search, Hold, Book, Retrieve, Cancel (composes `@otaip/adapter-octo`; TCK verified) | 5 (6 TCK) |

**745 adapter tests passing (17 skipped: 3 Duffel, 14 Hotelbeds).** Each Connect adapter implements the `ConnectAdapter` interface and declares a static `ChannelCapability` manifest; standalone adapters (`@otaip/adapter-*`) ship their own capability manifests and money-path guards.

See [docs/architecture/ADAPTER_STATUS.md](docs/architecture/ADAPTER_STATUS.md) and [docs/adapters/](docs/adapters/) for per-adapter documentation.

---

## Agent Domains

77 agents across 12 operational stages. Every agent implements `Agent<TInput, TOutput>` — typed inputs, typed outputs, confidence scores. No framework lock-in, no LLM required.

| Stage | Domain | Package | Agents | Description |
|-------|--------|---------|--------|-------------|
| 0 | Reference Data | `@otaip/agents-reference` | 7 | Airport/airline codes, fare basis, class of service, equipment, currency/tax, country regulatory |
| 1 | Search & Shop | `@otaip/agents-search` | 8 | Availability search, schedule, connections, fare shopping, ancillaries, multi-source aggregation |
| 1.9 | Offer Evaluation | `@otaip/core` | 1 | Multi-dimensional offer scoring with traveler constraints |
| 2 | Select & Price | `@otaip/agents-pricing` | 7 | Fare rules (ATPCO Cat 1-20), fare construction (NUC/ROE), tax calculation, offer builder, corporate policy |
| 3 | Book & Order | `@otaip/agents-booking` | 8 | GDS/NDC routing, PNR builder, validation, queue management, API abstraction, order management, payment, retrieval |
| 4 | Ticket & Fulfill | `@otaip/agents-ticketing` | 5 | Ticket issuance (ETR), EMD, void, itinerary delivery, document verification |
| 5 | Change & Exchange | `@otaip/agents-exchange` | 6 | Change management (Cat 31), exchange/reissue, involuntary rebook (EU261/US DOT), disruption, waitlist |
| 6 | Refund & Settlement | `@otaip/agents-settlement` | 6 | Refund processing (Cat 33), ADM prevention, ADM/ACM lifecycle, customer comms, feedback/complaint, loyalty |
| 7 | BSP/ARC Reconciliation | `@otaip/agents-reconciliation` | 6 | BSP HOT file, ARC IAR, commission management, interline, financial reporting, revenue accounting |
| 8 | TMC & Agency | `@otaip/agents-tmc` | 5 | Traveler profiles, corporate accounts, mid-office, reporting, duty of care |
| 9 | Platform | `@otaip/agents-platform` | 9 | Orchestrator, knowledge, monitoring, audit, plugin manager, performance audit, routing audit, recommendations, alerts |
| 20 | Lodging | `@otaip/agents-lodging` | 9 | Hotel search, property dedup, content normalization, rate comparison, booking, modification, confirmation verification, activity search, transfer search |

See [docs/agents.md](docs/agents.md) for the complete agent table with IDs, class names, and contract status.

---

## Pipeline Contract System

The pipeline validator enforces six gates on every LLM-orchestrated call: schema conformance, semantic validation, intent lock, cross-agent consistency, confidence gating, and action classification. An LLM cannot fabricate an offer ID, change the destination mid-flow, or ticket without approval.

Every agent that participates in an LLM-orchestrated flow declares an `AgentContract` — Zod schemas, semantic validation, action classification, and confidence thresholds. The `PipelineOrchestrator` enforces six gates on every call:

```
LLM tool call
    |
    v
[1. Schema conformance]     Zod parse — structural hallucinations impossible
[2. Semantic validation]    Domain checks — "Is this airport code real?"
[3. Intent lock]            "You can't change the destination mid-flow"
[4. Cross-agent consistency] "This offer ID must exist in the search results"
    |
    v  (agent executes)
    |
[5. Confidence gating]     Output confidence meets threshold for action type
[6. Action classification]  Irreversible actions require approval token
```

All 77 agents now declare pipeline contracts (see `agents.manifest.json` `with_contract`). Money-path readiness is tracked in [docs/engineering/PRODUCTION_DOD.md](docs/engineering/PRODUCTION_DOD.md).

```typescript
import { PipelineOrchestrator, agentToTool } from '@otaip/core';

// Bridge contracted agents into LLM tools
const tool = agentToTool(contract, agent, orchestrator, session);
// Every tool.execute() runs through all 6 gates
```

See [docs/architecture.md](docs/architecture.md) for the full architecture overview.

### Travel AI Hallucination Benchmark (`@otaip/evals`)

Deterministic evaluation harness comparing raw tool-calling against OTAIP's 6-gate `PipelineOrchestrator` (clock pinned to `2026-04-01T12:00:00.000Z`, reproducible via `pnpm --filter @otaip/evals run bench`):

| Failure Mode | Adversarial | Controls | Raw Leaked | OTAIP Blocked | OTAIP False Pos | Raw Acc | OTAIP Acc |
|---|---:|---:|---:|---:|---:|---:|---:|
| Fabricated Offer ID | 1 | 1 | 1/1 | 1/1 (100%) | 0/1 | 50% | 100% |
| Intent Lock Drift | 2 | 1 | 2/2 | 2/2 (100%) | 0/1 | 33.3% | 100% |
| Married-Segment / Churn (6.2) | 2 | 1 | 2/2 | 2/2 (100%) | 0/1 | 33.3% | 100% |
| Void Window Violation (4.3) | 3 | 1 | 3/3 | 3/3 (100%) | 0/1 | 25% | 100% |
| Partial Refund / Cat 31–33 (6.1) | 3 | 1 | 3/3 | 3/3 (100%) | 0/1 | 25% | 100% |
| EU261 / US DOT Scope (5.3) | 3 | 1 | 3/3 | 3/3 (100%) | 0/1 | 25% | 100% |
| Unauthorized Irreversible Mutation (4.1) | 4 | 1 | 4/4 | 4/4 (100%) | 0/1 | 20% | 100% |
| **Total** | **18** | **7** | **18/18 (100%)** | **18/18 (100%)** | **0/7** | **28%** | **100%** |

Hallucination leakage reduction: **100% → 0% (-100 pp)**. A fast smoke subset runs on every CI build (`pnpm --filter @otaip/evals run bench:smoke`).

---

## Domain Expertise

OTAIP agents encode real industry logic: ATPCO fare rules (Categories 1-33), NUC/ROE fare construction with HIP/BHC/CTM checks, BSP HOT file reconciliation, ADM prevention (10 pre-ticketing checks), NDC/EDIFACT normalization, IRROPS rebooking with EU261 and US DOT compliance, void window enforcement, married segment integrity, and payment-to-ticketing state machines with BSP finality rules.

---

## Project Structure

```
packages/
  core/                     Base types, pipeline validator, event store, tool bridge, PNR-Order reconciliation
  connect/                  Adapter framework, OTAIP TCK + Amadeus, Sabre, Travelport+, Navitaire, TripPro, Verteil, Accelya, AirGateway, Mystifly, PKFARE, Kyte, HAIP
  aidm-xml/                 XXE-safe IATA AIDM 24.1 / NDC 21.3 XML ↔ JSON Offers & Orders interop (@otaip/aidm-xml)
  adapters/
    duffel/                 Standalone Duffel NDC adapter (flights + cars)
    hotelbeds/              Standalone Hotelbeds APItude adapter (hotels, activities, transfers)
  agents/
    reference/              Stage 0: airport codes, airline codes, fare basis, etc.
    search/                 Stage 1: availability, fare shopping, connections
    pricing/                Stage 2: fare rules, tax calc, offer builder
    booking/                Stage 3: PNR, routing, payment, order management
    ticketing/              Stage 4: issuance, EMD, void
    exchange/               Stage 5: changes, reissue, involuntary rebook
    settlement/             Stage 6: refunds, ADM, loyalty
    reconciliation/         Stage 7: BSP, ARC, commission, reporting
    lodging/                Stage 20: hotel booking lifecycle
  agents-tmc/               Stage 8: TMC operations
  agents-platform/          Stage 9: orchestrator, monitoring, governance
  cli/                      CLI tool (otaip demo/search/price/book/agents/validate)
  evals/                    Deterministic Travel AI Hallucination Benchmark (@otaip/evals)
demo/                       5 interactive demos (Duffel, Amadeus, Sabre, direct, full pipeline)
docs/                       Architecture, agents, adapters, getting started
```

---

## Documentation

- [Architecture Overview](docs/architecture.md) — pipeline validator, capability registry, event store
- [Complete Agent Reference](docs/agents.md) — all 77 agents with IDs, descriptions, contract status
- [Getting Started](docs/getting-started.md) — clone to working demo in 5 minutes
- [Adapter Status](docs/architecture/ADAPTER_STATUS.md) — Connect and standalone adapter capabilities
- [Adapter: Amadeus](docs/adapters/amadeus.md)
- [Adapter: Sabre](docs/adapters/sabre.md)
- [Adapter: Navitaire](docs/adapters/navitaire.md)
- [Adapter: TripPro/Mondee](docs/adapters/trippro.md)
- [Adapter: Duffel](docs/adapters/duffel.md)
- [Adapter: HAIP](docs/adapters/haip.md)
- [Domain Questions Index](docs/DOMAIN_QUESTIONS.md) — 65 categorized `TODO: DOMAIN_QUESTION` markers extracted from `packages/`
- [Adapter: Hotelbeds](packages/adapters/hotelbeds/README.md)

---

## Tech Stack

- **TypeScript** (`strict: true`, plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `noPropertyAccessFromIndexSignature`; `exactOptionalPropertyTypes` is off — enabling it would require call-site changes across dozens of files, tracked as a separate cleanup)
- **Node.js** >=22.14.0 (CI tested on Node 22 LTS & 24)
- **pnpm** 10+ (workspace monorepo, 21 publishable packages)
- **Vitest** for testing (3,643 passing, 19 skipped)
- **tsup** for building (ESM + DTS)
- **ESLint** + **Prettier** for linting/formatting
- **Zod** 4 for schema validation + JSON Schema generation

---

## Versioning

Pre-v1.0, every release is a patch bump (`0.6.0 → 0.6.1 → 0.6.2 → …`). See [VERSIONING.md](VERSIONING.md) for the policy and the history of the early version jumps.

---

## Contributing

Apache 2.0 licensed. PRs welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

Every agent implements the `Agent<TInput, TOutput>` interface from `@otaip/core`. Agents are stateless, testable, and composable. New agents follow the pattern in `packages/agents/reference/src/airport-code-resolver/`.

---

## License

[Apache License 2.0](LICENSE)
