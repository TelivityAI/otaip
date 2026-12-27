# Adapter Status

## Standalone Adapters

| Adapter | Package | Search | Price | Book | Ticket | Cancel | Status |
|---------|---------|--------|-------|------|--------|--------|--------|
| Duffel | `@otaip/adapter-duffel` (`packages/adapters/duffel/`) | Yes (Flights, Cars) | Yes | Yes | Via order `documents` / `getOrder` (no separate ticket API) | Flights (`order_cancellations` quote + confirm) & Cars | library (requires credentials) |
| Hotelbeds | `@otaip/adapter-hotelbeds` (`packages/adapters/hotelbeds/`) | Yes (Hotels, Activities, Transfers) | `checkRate` (Hotels) | Yes (Hotels, Activities, Transfers) | N/A | Yes (Hotels simulate/cancel, Activities cancel, Transfers cancel) | library (requires credentials) |

## Connect Framework Adapters

Connect adapters implement real HTTP calls, request/response mapping, authentication, and unit tests. Maturity: **library** / sandbox-tested with mocks — not supplier-certified in CI.

`BaseAdapter` provides shared retry (safe ops only by default), optional rate limiting, circuit breaker, and 429 handling. `createAdapter()` wraps adapters in `GuardedConnectAdapter` by default (HAIP is self-guarded via `MoneyPathExecutor`).

| Adapter | Search | Price | Book | Ticket | Cancel | Modify | Auth |
|---------|--------|-------|------|--------|--------|--------|------|
| Sabre (GDS) | Yes | Yes | Yes | Yes | Yes | No | OAuth2 |
| Amadeus | Yes | Yes | Yes | No | Yes | No | SDK (OAuth) |
| Navitaire | Yes | Yes | Yes | Yes | Yes | No | JWT + Session |
| TripPro/Mondee | Yes | Yes | Yes | Yes | Yes | No | API Key + Token |
| HAIP (Hotel PMS) | Yes | N/A | Yes | N/A | Yes | Yes | Auth header |

`BookingPipeline` and `PaymentHandoff` in `packages/connect/src/pipeline/` implement a durable saga on top of `MoneyPathExecutor` and `executeReversal` plus a token-only `PaymentProviderAdapter` bridge (`MockPaymentProviderAdapter` for offline tests). Live PSP checkout credentials and settlement finality policies remain deployer-owned.

## Channel Generators

| Channel | Format | Valid | Tests |
|---------|--------|-------|-------|
| ChatGPT (Custom GPT) | OpenAPI 3.1 | Yes | Yes |
| Claude (MCP Server) | MCP Protocol | Yes | Yes |

## Roadmap

| Adapter | Coverage | API Type |
|---------|----------|----------|
| Travelport+ | Legacy GDS / REST air distribution | REST |
| Verteil | AF, Finnair, SAS, Oman Air + others | REST (pure NDC) |
| Accelya | LH Group, American NDC | REST (Farelogix-based) |

## Notes

- All Connect and standalone adapters are tested against mock/sandbox fixtures (640 passing tests, 17 skipped across 7 adapters). Production validation requires your own credentials.
- Both `@otaip/adapter-duffel` (`MockDuffelAdapter`) and `@otaip/adapter-hotelbeds` (`MockHotelbedsAdapter`) ship mock adapters for zero-key development and testing, and power `npx @otaip/cli demo` and the interactive Playground (`examples/ota` + `examples/platform-ui`).
- Hotelbeds uses per-request `Api-key` + `X-Signature` (`SHA256(apiKey + secret + unixTimestamp)`) auth across Hotels, Activities, and Transfers APIs. The sandbox environment is capped at 50 requests/day.
- Navitaire uses stateful sessions — the adapter manages session lifecycle automatically.
- HAIP is hotel-only (PMS integration for property management) and implements `modifyBooking` in addition to search/book/cancel.
