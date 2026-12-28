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
| Travelport+ (GDS) | Yes | Yes | Yes | Yes | Yes | No | OAuth2 |
| Navitaire | Yes | Yes | Yes | Yes | Yes | No | JWT + Session |
| TripPro/Mondee | Yes | Yes | Yes | Yes | Yes | No | API Key + Token |
| Verteil (NDC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | OAuth2 |
| Accelya FLX (NDC) | Yes | Yes | Yes (`OrderCreate`) | No | Yes (`OrderCancel`) | Yes (`OrderChange`) | Subscription Key + API Key |
| AirGateway (NDC v1.2) | Yes | Yes | Yes (`OrderCreate`) | Yes (`AirDocIssue`) | Yes (`OrderCancel`) | Yes (`OrderChange`) | API Token + `Ag-Agency` + `Ag-Providers` |
| Mystifly (OnePoint REST v1) | Yes | Yes | Yes | Yes (`OrderTicket`) | Yes | No | Session Bearer (`CreateSession`) |
| PKFARE (Buyer API) | Yes | Yes | Yes (`preciseBooking_V8`) | Yes (`ticketing`) | Yes (`cancel`) | No | Signature V2 (`PK2-HMAC-SHA256`) |
| Kyte (API v3) | Yes | Yes | Yes (`flights/book`) | No | Yes (estimate + confirm) | Yes (`reshop/confirm`) | `x-api-key` + correlation UUIDs |
| HAIP (Hotel PMS) | Yes | N/A | Yes | N/A | Yes | Yes | Auth header |

`BookingPipeline` and `PaymentHandoff` in `packages/connect/src/pipeline/` implement a durable saga on top of `MoneyPathExecutor` and `executeReversal` plus a token-only `PaymentProviderAdapter` bridge (`MockPaymentProviderAdapter` for offline tests). Live PSP checkout credentials and settlement finality policies remain deployer-owned.

The **OTAIP TCK** (`runAdapterTck` + sanitized VCR fixture helpers in `packages/connect/src/tck/`) provides a shared conformance harness verifying `ChannelCapability` manifests, search/price mapping, `GuardedConnectAdapter` idempotency, `OUTCOME_UNKNOWN` on 503, rate limiting, circuit breakers, `executeReversal`, health checks, and optional AIDM `OrderOperations`.

## Channel Generators

| Channel | Format | Valid | Tests |
|---------|--------|-------|-------|
| ChatGPT (Custom GPT) | OpenAPI 3.1 | Yes | Yes |
| Claude (MCP Server) | MCP Protocol | Yes | Yes |

## Notes

- All Connect and standalone adapters are tested against mock/sandbox or sanitized VCR fixtures (673 passing tests, 17 skipped across 14 adapters). Production validation requires your own credentials.
- Travelport+, Verteil NDC, Accelya (FLX) NDC, AirGateway NDC v1.2, Mystifly OnePoint REST v1, PKFARE Buyer API, and Kyte API v3 pass the shared OTAIP TCK conformance suite against sanitized VCR fixtures (`packages/connect/src/suppliers/{travelport,verteil,accelya,airgateway,mystifly,pkfare,kyte}/__tests__/fixtures/vcr.json`). Verteil, Accelya, and AirGateway intentionally leave `ndcVersion` and `supportsNdcLevel` unset unless explicitly configured per carrier.
- Verified public specification sources for the Wave A2 air aggregator adapters:
  - **AirGateway v1.2**: Swagger 2.0 `https://api.airgateway.net/v1.2/swagger.json` (34 paths; v2 OAS 3.0.1 also published at `https://docs.airgateway.net/`).
  - **Mystifly v1**: OpenAPI 3.0.1 `https://restapidemo.myfarebox.com/api/docs/v1/swagger.json` (62 paths; response complexTypes cross-verified from OnePoint WSDL `https://onepointdemo.myfarebox.com/V2/OnePoint.svc?singleWsdl`).
  - **PKFARE**: OpenAPI 3.0.1 YAML docs via `https://apifox.pkfare.com/apidoc/docs-site/345083/llms.txt` with Signature V2 (`PK2-HMAC-SHA256`) verified against the published test vector.
  - **Kyte v3 (`v3.1.28`)**: OpenAPI 3.0.3 embedded in `https://docs.gokyte.com/v3/index.html` (25 paths; integer minor-unit currency handling via `decimal.js`).
- `@otaip/aidm-xml` provides XXE-safe bidirectional mapping between OTAIP JSON `Offer`/`Order` schemas and IATA AIDM 24.1 / NDC 21.3 XML envelopes (`OrderCreateRQ/RS`, `OrderViewRS`, `OrderChangeRQ`, `OrderCancelRQ`).
- Both `@otaip/adapter-duffel` (`MockDuffelAdapter`) and `@otaip/adapter-hotelbeds` (`MockHotelbedsAdapter`) ship mock adapters for zero-key development and testing, and power `npx @otaip/cli demo` and the interactive Playground (`examples/ota` + `examples/platform-ui`).
- Hotelbeds uses per-request `Api-key` + `X-Signature` (`SHA256(apiKey + secret + unixTimestamp)`) auth across Hotels, Activities, and Transfers APIs. The sandbox environment is capped at 50 requests/day.
- Navitaire uses stateful sessions — the adapter manages session lifecycle automatically.
- HAIP is hotel-only (PMS integration for property management) and implements `modifyBooking` in addition to search/book/cancel.
