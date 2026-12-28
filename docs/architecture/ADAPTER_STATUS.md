# Adapter Status

## Standalone Adapters

| Adapter | Package | Search | Price | Book | Ticket | Cancel | Status |
|---------|---------|--------|-------|------|--------|--------|--------|
| Duffel | `@otaip/adapter-duffel` (`packages/adapters/duffel/`) | Yes (Flights, Cars) | Yes | Yes | Via order `documents` / `getOrder` (no separate ticket API) | Flights (`order_cancellations` quote + confirm) & Cars | library (requires credentials) |
| Hotelbeds | `@otaip/adapter-hotelbeds` (`packages/adapters/hotelbeds/`) | Yes (Hotels, Activities 3.0, Transfers 1.0) | `checkRate` (Hotels) | Yes (Hotels, Activities, Transfers) | N/A | Yes (Hotels simulate/cancel, Activities cancel, Transfers cancel) | library (`HotelbedsActivityAdapter` & `HotelbedsTransferAdapter` TCK verified; requires credentials) |
| Mews | `@otaip/adapter-mews` (`packages/adapters/mews/`) | Yes (Hotels / PMS) | `checkRate` (`reservations/price`) | Yes (`reservations/add`) | N/A | Yes (`reservations/cancel`) | library (public demo available) |
| Expedia Rapid | `@otaip/adapter-expedia-rapid` (`packages/adapters/expedia-rapid/`) | Yes (Hotels) | `checkRate` (price-check link) | Yes (`POST /itineraries`) | N/A | Yes (`DELETE /itineraries/{id}`) | library (`EAN` SHA-512; TCK verified) |
| Booking.com Demand | `@otaip/adapter-booking-demand` (`packages/adapters/booking-demand/`) | Yes (Hotels) | `checkRate` (`/orders/preview`) | Yes (`/orders/create`) | N/A | Yes (`/orders/cancel`) | library (`Bearer` + `X-Affiliate-Id`; TCK verified) |
| RateHawk / ETG | `@otaip/adapter-ratehawk` (`packages/adapters/ratehawk/`) | Yes (Hotels, SERP) | `checkRate` (`prebook`) | Yes (`booking/form` + `finish`) | N/A | Yes (`order/cancel`) | library (HTTP Basic; TCK verified) |
| Oracle OPERA Cloud | `@otaip/adapter-opera-cloud` (`packages/adapters/opera-cloud/`) | Yes (Hotels) | `checkRate` (`offers`) | Yes (`POST /reservations`) | N/A | Yes (`POST /cancellations`) | library (OAuth2 + `x-app-key`; TCK verified) |
| Cloudbeds | `@otaip/adapter-cloudbeds` (`packages/adapters/cloudbeds/`) | Yes (Hotels) | `checkRate` (`getRate`) | Yes (`POST /postReservation`) | N/A | Yes (`PUT /putReservation` `canceled`) | library (`x-api-key` or OAuth2; TCK verified) |
| Nuitee / LiteAPI | `@otaip/adapter-nuitee-liteapi` (`packages/adapters/nuitee-liteapi/`) | Yes (Hotels) | `checkRate` (`prebook`) | Yes (`rates/book`) | N/A | Yes (`PUT /bookings/{id}`) | library (`X-API-Key`; TCK verified) |
| Channex.io | `@otaip/adapter-channex` (`packages/adapters/channex/`) | Yes (Hotels) | N/A | Yes (`POST /bookings`) | N/A | Yes (`GET` + `PUT /bookings/{id}` `cancelled`) | library (`user-api-key`; TCK verified) |
| Ticket Evolution v9 | `@otaip/adapter-ticket-evolution` (`packages/adapters/ticket-evolution/`) | Yes (Events, Listings) | N/A | Yes (`POST /v9/orders`) | N/A | N/A (final sale) | library (`X-Token` + HMAC-SHA256 `X-Signature`; TCK verified) |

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

## Payment Providers & B2B VCC Adapters

Token-only `PaymentProviderAdapter` implementations under `packages/connect/src/payments/` enforce `assertTokenOnlyPayload()` (rejecting raw PAN, CVV, track data, and Luhn-valid digit sequences with `PciPayloadViolationError` before any wire call) and pass `runPaymentProviderTck` against sanitized VCR fixtures.

| Provider | Location | Authorize | Capture | Void | Refund | Payment Links | Auth / Webhook |
|----------|----------|-----------|---------|------|--------|---------------|----------------|
| Stripe | `packages/connect/src/payments/stripe/` | Yes (`POST /v1/payment_intents`) | Yes | Yes (`cancel`) | Yes (`POST /v1/refunds`) | Yes (`POST /v1/payment_links`) | Bearer API key / `Stripe-Signature` HMAC-SHA256 |
| Adyen Checkout v72 | `packages/connect/src/payments/adyen/` | Yes (`POST /payments`) | Yes (async ACK) | Yes (`cancels`) | Yes (`refunds`) | Yes (`POST /paymentLinks`) | `X-API-Key` / base64 `hmacSignature` HMAC-SHA256 |
| Checkout.com | `packages/connect/src/payments/checkout-com/` | Yes (`POST /payments`) | Yes (202 ACK) | Yes (`voids`) | Yes (`refunds`) | Yes (`POST /payment-links`) | Bearer Secret Key / `Cko-Signature` HMAC-SHA256 |
| WEX Virtual Payments | `packages/connect/src/payments/wex-vcc/` | Yes (`POST /purchase-logs/v1`) | Yes (`PUT` reconcile) | Yes (`PATCH` close) | Yes (`PATCH` close) | No | Okta OAuth2 Bearer / HMAC-SHA256 |

The **OTAIP TCK** (`runAdapterTck` + sanitized VCR fixture helpers in `packages/connect/src/tck/`) provides a shared conformance harness verifying `ChannelCapability` manifests, search/price mapping, `GuardedConnectAdapter` idempotency, `OUTCOME_UNKNOWN` on 503, rate limiting, circuit breakers, `executeReversal`, health checks, and optional AIDM `OrderOperations`.

## Channel Generators

| Channel | Format | Valid | Tests |
|---------|--------|-------|-------|
| ChatGPT (Custom GPT) | OpenAPI 3.1 | Yes | Yes |
| Claude (MCP Server) | MCP Protocol | Yes | Yes |

## Notes

- All Connect and standalone adapters are tested against mock/sandbox or sanitized VCR fixtures (701 passing tests, 17 skipped across 22 adapters). Production validation requires your own credentials.
- Travelport+, Verteil NDC, Accelya (FLX) NDC, AirGateway NDC v1.2, Mystifly OnePoint REST v1, PKFARE Buyer API, and Kyte API v3 pass the shared OTAIP TCK conformance suite against sanitized VCR fixtures (`packages/connect/src/suppliers/{travelport,verteil,accelya,airgateway,mystifly,pkfare,kyte}/__tests__/fixtures/vcr.json`). Verteil, Accelya, and AirGateway intentionally leave `ndcVersion` and `supportsNdcLevel` unset unless explicitly configured per carrier.
- The 7 Wave A3 standalone lodging adapters (`@otaip/adapter-{expedia-rapid,booking-demand,ratehawk,opera-cloud,cloudbeds,nuitee-liteapi,channex}`) implement `LodgingAdapter` with `BaseVerticalGuard` and pass `runLodgingAdapterTck` against sanitized VCR fixtures (`packages/adapters/*/src/__tests__/fixtures/vcr.json`).
- Verified public specification sources for the Wave A2 air aggregator adapters:
  - **AirGateway v1.2**: Swagger 2.0 `https://api.airgateway.net/v1.2/swagger.json` (34 paths; v2 OAS 3.0.1 also published at `https://docs.airgateway.net/`).
  - **Mystifly v1**: OpenAPI 3.0.1 `https://restapidemo.myfarebox.com/api/docs/v1/swagger.json` (62 paths; response complexTypes cross-verified from OnePoint WSDL `https://onepointdemo.myfarebox.com/V2/OnePoint.svc?singleWsdl`).
  - **PKFARE**: OpenAPI 3.0.1 YAML docs via `https://apifox.pkfare.com/apidoc/docs-site/345083/llms.txt` with Signature V2 (`PK2-HMAC-SHA256`) verified against the published test vector.
  - **Kyte v3 (`v3.1.28`)**: OpenAPI 3.0.3 embedded in `https://docs.gokyte.com/v3/index.html` (25 paths; integer minor-unit currency handling via `decimal.js`).
- Verified public specification sources for the Wave A1 PSP, B2B VCC, and Lodging PMS adapters:
  - **Stripe**: OpenAPI 3.0 (`https://github.com/stripe/openapi`, `spec3.json`, `2026-09-30.endive`).
  - **Adyen Checkout v72**: OpenAPI 3.1.0 (`https://github.com/Adyen/adyen-openapi`, `yaml/CheckoutService-v72.yaml`).
  - **Checkout.com**: OpenAPI 3.0.1 (`https://api-reference.checkout.com/v1/swagger.json`, `v1.0.0`).
  - **WEX Virtual Payments (EnCompass)**: Swagger 2.0 (`https://services.encompass-suite.com/api/swagger/docs/v1`, Okta OAuth 2.0 issuer `https://cp-wex.okta.com/oauth2/ausc718h9qVT8xzSS357`).
  - **Mews Connector API**: OpenAPI 3.0.4 (`https://api.mews.com/swagger/connector/swagger.yaml`, public demo `https://api.mews-demo.com`).
- Verified public specification sources for the Wave A3 lodging adapters:
  - **Expedia Rapid v3**: OpenAPI 3.0.1 `https://raw.githubusercontent.com/ExpediaGroup/rapid-java-sdk/main/specs.yaml` (`EAN` SHA-512 signature; `DELETE /itineraries/{id}` returns `204`).
  - **Booking.com Demand v3.3**: OpenAPI 3.1.0 `https://developers.booking.com/_bundle/demand/docs/open-api/3.3/demand-api.yaml` (`Bearer` + `X-Affiliate-Id`).
  - **RateHawk / ETG v3.0.0**: Swagger 2.0 `https://api.ratehawk.com/openapi.json` (HTTP Basic; binds only typed core endpoints and omits untyped `proxy.JSONBody` paths).
  - **Oracle OPERA Cloud OHIP**: Swagger 2.0 `oracle/hospitality-api-docs` `distribution/v1/{shop,book}.json` (`26.4.0.0`) and `security/v1/publishedoauth.json` (`26.2.0.0`).
  - **Cloudbeds PMS v1.3**: OpenAPI 3.0.1 `cloudbeds/openapi-specs` `src/pms-v1.3-openapi.yaml` (`x-api-key` or OAuth2 `Bearer`; form-encoded reservation mutations).
  - **Nuitee Connect / LiteAPI v3.0**: OpenAPI 3.0.0 `https://docs.liteapi.travel/openapi/api-{search,booking,hotel-data}.json` (`X-API-Key`; dual `api.liteapi.travel` and `book.liteapi.travel` hosts; non-PAN payment methods only).
  - **Channex.io v1**: OpenAPI 3.1.0 `https://openapi.channex.io/public/openapi.json` (`user-api-key`; `GET` before `PUT /bookings/{id}` cancellation update).
- Verified public specification sources for Event Ticketing adapters:
  - **Ticket Evolution v9**: REST docs `https://victorylive.atlassian.net/wiki/spaces/API` (`X-Token` + HMAC-SHA256 Base64 `X-Signature`; `GET /v9/listings` replaces deprecated `/v9/ticket_groups`; `splits[]` validated pre-order; final-sale secondary-exchange semantics; ships `MockTicketEvolutionAdapter`).
- Hotelbeds Activities 3.0 (`HotelbedsActivityAdapter`) and Transfers 1.0 (`HotelbedsTransferAdapter`) implement canonical `@otaip/core` `ActivityAdapter` and `TransferAdapter` contracts and pass `runActivityAdapterTck` / `runTransferAdapterTck` against sanitized VCR fixtures (`packages/adapters/hotelbeds/src/__fixtures__/vcr-{activities,transfers}-tck.json`).
- **Holibob (Activities GraphQL)**: Public schema verification is complete; adapter implementation remains gated on partner GraphQL SDL and sandbox credentials (`HOLIBOB_API_KEY`, `HOLIBOB_SECRET`).
- `@otaip/aidm-xml` provides XXE-safe bidirectional mapping between OTAIP JSON `Offer`/`Order` schemas and IATA AIDM 24.1 / NDC 21.3 XML envelopes (`OrderCreateRQ/RS`, `OrderViewRS`, `OrderChangeRQ`, `OrderCancelRQ`).
- Both `@otaip/adapter-duffel` (`MockDuffelAdapter`) and `@otaip/adapter-hotelbeds` (`MockHotelbedsAdapter`) ship mock adapters for zero-key development and testing, and power `npx @otaip/cli demo` and the interactive Playground (`examples/ota` + `examples/platform-ui`).
- Hotelbeds uses per-request `Api-key` + `X-Signature` (`SHA256(apiKey + secret + unixTimestamp)`) auth across Hotels, Activities, and Transfers APIs. The sandbox environment is capped at 50 requests/day.
- Navitaire uses stateful sessions — the adapter manages session lifecycle automatically.
- HAIP is hotel-only (PMS integration for property management) and implements `modifyBooking` in addition to search/book/cancel.
