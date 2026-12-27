# Adapter Status

## Standalone Adapters

| Adapter | Package | Search | Price | Book | Ticket | Cancel | Status |
|---------|---------|--------|-------|------|--------|--------|--------|
| Duffel | `@otaip/adapter-duffel` (`packages/adapters/duffel/`) | Yes (Flights, Cars) | Yes | Yes | Via order `documents` / `getOrder` (no separate ticket API) | Flights (`order_cancellations` quote + confirm) & Cars | library (requires credentials) |
| Hotelbeds | `@otaip/adapter-hotelbeds` (`packages/adapters/hotelbeds/`) | Yes (Hotels, Activities, Transfers) | `checkRate` (Hotels) | Yes (Hotels, Activities, Transfers) | N/A | Yes (Hotels simulate/cancel, Activities cancel, Transfers cancel) | library (requires credentials) |
| Travelfusion | `@otaip/adapter-travelfusion` (`packages/adapters/travelfusion/`) | Yes (XML `StartRouting`) | Yes (`ProcessDetails`) | Yes (`StartBooking`) | Per supplier | Per supplier (`CancelBooking`) | library (requires credentials, TCK verified) |

## Connect Framework Adapters

Connect adapters implement real HTTP calls, request/response mapping, authentication, and unit tests. Maturity: **library** / sandbox-tested with mocks — not supplier-certified in CI.

`BaseAdapter` provides shared retry (safe ops only by default), optional rate limiting, circuit breaker, and 429 handling. `createAdapter()` wraps adapters in `GuardedConnectAdapter` by default (HAIP is self-guarded via `MoneyPathExecutor`).

| Adapter | Search | Price | Book | Ticket | Cancel | Modify | Auth |
|---------|--------|-------|------|--------|--------|--------|------|
| Sabre (GDS) | Yes | Yes | Yes | Yes | Yes | No | OAuth2 |
| Amadeus | Yes | Yes | Yes | No | Yes | No | SDK (OAuth) |
| Travelport+ (GDS) | Yes | Yes | Yes | Yes | Yes | No | OAuth2 |
| Navitaire | Yes | Yes | Yes | Yes | Yes | No | JWT + Session |
| TripPro/Mondee | Yes | Yes | Yes | Yes | Yes | No | API Key + Token |
| Verteil (NDC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | OAuth2 |
| Accelya FLX (NDC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | Subscription Key + API Key |
| Mystifly (MyFareBox) | Yes | Yes | Yes | Yes | Yes | No | Session ID (Account/User/Pass) |
| PKFARE | Yes | Yes | Yes | Yes | Yes | No | Partner ID + HMAC-SHA256 |
| Kyte (NDC & LCC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | OAuth2 (+ optional API Key) |
| TPConnects (Iris NDC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | OAuth2 |
| AirGateway (NDC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | API Token |
| HAIP (Hotel PMS) | Yes | N/A | Yes | N/A | Yes | Yes | Auth header |

`BookingPipeline` and `PaymentHandoff` in `packages/connect/src/pipeline/` implement a durable saga on top of `MoneyPathExecutor` and `executeReversal` plus a token-only `PaymentProviderAdapter` bridge (`MockPaymentProviderAdapter` for offline tests). Live PSP checkout credentials and settlement finality policies remain deployer-owned.

The **OTAIP TCK** (`runAdapterTck` + sanitized VCR fixture helpers in `packages/connect/src/tck/`) provides a shared conformance harness verifying `ChannelCapability` manifests, search/price mapping, `GuardedConnectAdapter` idempotency, `OUTCOME_UNKNOWN` on 503, rate limiting, circuit breakers, `executeReversal`, health checks, and optional AIDM `OrderOperations`.

## Channel Generators

| Channel | Format | Valid | Tests |
|---------|--------|-------|-------|
| ChatGPT (Custom GPT) | OpenAPI 3.1 | Yes | Yes |
| Claude (MCP Server) | MCP Protocol | Yes | Yes |

## Notes

- All Connect and standalone adapters are tested against mock/sandbox or sanitized VCR fixtures (664 passing tests, 17 skipped across 16 adapters). Production validation requires your own credentials.
- Travelport+, Verteil NDC, Accelya (FLX) NDC, Mystifly (MyFareBox), PKFARE, Kyte, Travelfusion (`@otaip/adapter-travelfusion`), TPConnects (Iris), and AirGateway pass the shared OTAIP TCK conformance suite against sanitized VCR fixtures. NDC aggregators intentionally leave `ndcVersion` and `supportsNdcLevel` unset unless explicitly configured per carrier.
- `@otaip/aidm-xml` provides XXE-safe bidirectional mapping between OTAIP JSON `Offer`/`Order` schemas and IATA AIDM 24.1 / NDC 21.3 XML envelopes (`OrderCreateRQ/RS`, `OrderViewRS`, `OrderChangeRQ`, `OrderCancelRQ`).
- Both `@otaip/adapter-duffel` (`MockDuffelAdapter`) and `@otaip/adapter-hotelbeds` (`MockHotelbedsAdapter`) ship mock adapters for zero-key development and testing, and power `npx @otaip/cli demo` and the interactive Playground (`examples/ota` + `examples/platform-ui`).
- Hotelbeds uses per-request `Api-key` + `X-Signature` (`SHA256(apiKey + secret + unixTimestamp)`) auth across Hotels, Activities, and Transfers APIs. The sandbox environment is capped at 50 requests/day.
- Navitaire uses stateful sessions — the adapter manages session lifecycle automatically.
- HAIP is hotel-only (PMS integration for property management) and implements `modifyBooking` in addition to search/book/cancel.
