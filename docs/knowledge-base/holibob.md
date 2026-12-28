# Holibob GraphQL API — Domain Knowledge & Verification Status

Authoritative domain input for a future `@otaip/adapter-holibob` integration.
Every endpoint, header, signing rule, GraphQL operation, and persisted
`operationId` below is taken strictly from verified official public Holibob
sources retrieved on 2026-12-28. **Do not invent missing GraphQL input types,
enums, or nested selection fields** — anything not verified here is recorded as
an open `DOMAIN_QUESTION` below.

## Verified Sources

| Source | Status | Details |
| --- | --- | --- |
| `https://sdk.holibob.tech/v1/shells/node-proxy-starter.zip` | HTTP 200 (37,687 bytes) | Official starter shell `node/1.1.0` (`docs/proxy-contract.md`, `lib/holibob-proxy.js`, `holibob.js`, `server.js`, `examples/on-commit.js`). Last-Modified `2026-12-28T19:08:07Z`. |
| `https://sdk.holibob.tech/v1/docs/proxy-contract.md` | HTTP 200 (55,974 bytes) | Normative storefront proxy HTTP contract. Byte-identical to `docs/proxy-contract.md` inside `node-proxy-starter.zip`. |
| `https://sdk.holibob.tech/v1/storefront-sdk.umd.js` | HTTP 200 (910,744 bytes) | Official browser storefront SDK bundle. Contains 72 persisted `operationId` strings and client call sites; contains **no** raw GraphQL query documents or SDL. |
| npm `holibobauth` (`1.0.5`) | HTTP 200 | Official HMAC-SHA1 helper (`index.js` uses Node `crypto.createHmac`). Published 2020-09-30. |
| `https://webhook.documentation.holibob.tech/` | HTTP 200 | Official Holibob Webhook API OpenAPI `1.0.0` documentation. |
| `https://docs.holibob.tech` | **HTTP 401** | Partner documentation gated; not publicly readable. |
| `https://sdk.holibob.tech/v1/conformance/` | **HTTP 403** | Not publicly readable at verification time. |
| `https://sdk.holibob.tech/v1/storefront-sdk.umd.js.map` / `index.d.ts` / `manifest.json` / `docs/` | **HTTP 403** | No public source map, TypeScript definitions, or persisted-operation manifest. |
| `https://api.sandbox.holibob.tech/graphql` (unauthenticated GET) | HTTP 400 JSON | Reachable; returns `BadRequestError` requiring a non-empty `query` or `persistedQuery` extension. Introspection was **not** probed without credentials. |
| `https://api.production.holibob.tech/graphql` (unauthenticated GET) | HTTP 400 JSON | Reachable. |

## Endpoints

| Environment | URL | Notes |
| --- | --- | --- |
| Production | `https://api.production.holibob.tech/graphql` | Default upstream GraphQL endpoint (`proxy-contract.md` §1). |
| Sandbox | `https://api.sandbox.holibob.tech/graphql` | Alias of production that forces sandbox mode (`README.md`). No supplier commit occurs upstream. |

**Path constraint (normative):** The URL pathname MUST be `/graphql`. That
literal string is baked into the HMAC signature on the verifier side; any other
path fails authentication. Reject non-`/graphql` URLs at construction time.

## Authentication & Request Signing

### 1. Direct HMAC-SHA1 signing (`proxy-contract.md` §2)

Used for:
- Minting a partner session token (`mutation PartnerSessionTokenCreate`)
- Raw `{ "query": string, "variables"?: object }` GraphQL calls
- The server-side commit sequence (§6.6)

Algorithm:
1. Capture the current UTC timestamp in ISO 8601 format **with milliseconds and
   trailing `Z`**, e.g. `2026-09-15T12:00:00.000Z` (`new Date().toISOString()`).
2. Build the canonical string by **plain concatenation with no separator bytes**:

```text
<timestamp><apiKey>POST/graphql<body>
```

   - `"POST"` is uppercase literal.
   - `"/graphql"` is literal.
   - `<body>` is the exact UTF-8 JSON string transmitted on the wire. Serialize
     once, sign that exact string, and transmit that exact string unchanged.
3. Compute:

```text
signature = BASE64( HMAC_SHA1( key = secret, message = UTF8(canonical) ) )
```

   Standard Base64 with padding.

Required headers (case-insensitive on the wire):

| Header | Value |
| --- | --- |
| `X-API-Key` | Partner API key (`HOLIBOB_API_KEY`) |
| `X-Holibob-Date` | Exact timestamp string from step 1 |
| `X-Holibob-Signature` | Base64 HMAC-SHA1 digest from step 3 |
| `Content-Type` | `application/json` |

Optional observation-only header (never refused or validated upstream):
- `X-Holibob-Proxy-Version: <language>/<version>` (e.g. `node/1.1.0`).

Operational constraints:
- **Clock tolerance:** ±100 minutes with **no nonce or replay cache** (§2.4,
  §11.2). Keep clocks NTP-synchronized, stamp at send time, never rely on the
  wide window, and never log signed requests or headers.
- **No unsigned requests:** Fail at construction time when `apiKey` or `secret`
  is missing or empty (§11.6).
- **Compatibility note on `holibobauth@1.0.5`:** Matches the exact HMAC-SHA1
  concatenation and Base64 output using Node's built-in `crypto.createHmac`,
  emitting lowercase header keys (`x-api-key`, `x-holibob-date`,
  `x-holibob-signature`). Prefer Node's built-in `node:crypto` directly over
  installing `holibobauth` (which lists unused `crypto-js` and `js-base64`
  dependencies in its `package.json`).

#### Official synthetic test vector (`proxy-contract.md` §2.5)

Verified locally with Node `node:crypto`:

- `apiKey`: `11111111-2222-3333-4444-555555555555`
- `secret`: `s3cr3t`
- `date`: `2026-09-15T12:00:00.000Z`
- `body`: `{"query":"mutation PartnerSessionTokenCreate {\n  partnerSessionTokenCreate {\n    token\n    expiresAt\n  }\n}"}`
- Expected `X-Holibob-Signature`: `ZZxWKIGHG/JpDNj4PogkkN8ekZY=` (**MATCHED**)

### 2. Upstream body shapes (`proxy-contract.md` §3–§4)

| Shape | Body | Allowed Auth |
| --- | --- | --- |
| Persisted | `{"operationId": string, "variables"?: object}` | `Authorization: Bearer <partnerSessionToken>` (or HMAC for partner server calls) |
| Raw | `{"query": string, "variables"?: object}` | HMAC-SHA1 **only** |

Never send HMAC headers on bearer-forwarded storefront operations. Omit
`variables` when absent or `null` on persisted calls.

### 3. Partner session token lifecycle (`proxy-contract.md` §5)

- Mint with a **raw** `{query}` body (no `variables` key), HMAC-signed (see
  `PartnerSessionTokenCreate` below).
- Token is scoped server-side to the HMAC principal's channel (no caller scope
  input).
- Expected lifetime is ~10 minutes, but **always read `expiresAt`** (ISO 8601
  instant) — do not hard-code duration.
- Cache per process and share a single in-flight mint promise across concurrent
  callers.
- Treat token as expired if `expiresAt` is unparseable or less than **60 seconds**
  in the future.
- On **HTTP 401** from a forwarded persisted operation, discard the token,
  mint once, and retry exactly once. Do **not** retry HTTP 403. Do **not**
  trigger renewal by matching GraphQL error message text (the contract §11.3
  explicitly flags message-text matching in `node/1.1.0` as a defect).

### 4. Header trust boundary (`proxy-contract.md` §7, §11.4)

- On **bearer-authenticated persisted calls**, only two context headers are
  forwarded (closed named allow-list, **never** an `x-holibob-*` prefix match):
  - `x-holibob-language`
  - `x-holibob-currency`
  (If repeated, take the first non-empty value.)
- **Never forward inbound headers onto HMAC-signed calls.** The API reads
  `x-holibob-security-principal-id` as a principal override on the HMAC path.
  Other known headers in the namespace include `x-holibob-date`,
  `x-holibob-signature`, `x-holibob-application`, `x-holibob-consumer-ip`, and
  `x-holibob-access-control`.

### 5. Partner payment authorisation signing (`proxy-contract.md` §6.6.3)

Required only when `booking.partnerPaymentIntent` is non-null (PARTNER
on-account payment gateway; `null` on card/Stripe channels).

Algorithm (note: **LF-delimited**, opposite of §2.1):

```text
canonical =
  "holibob.partner-payment-authorisation.v1\n" +
  intentId + "\n" +
  bookingId + "\n" +
  String(amount) + "\n" +
  currency + "\n" +
  reference + "\n" +
  authorisedAt

signature = HEX_LOWERCASE( HMAC_SHA256( key = paymentSigningSecret, message = UTF8(canonical) ) )
```

- Delimiter is a single line feed `U+000A`.
- `amount` is the minor-unit integer rendered as a decimal integer string (e.g.
  `"12500"` for `GBP 125.00`).
- `authorisedAt` is an ISO 8601 UTC instant sent verbatim with the signature.
- `amount` and `currency` are signed but **not** sent in
  `partnerAuthorisation`; Holibob recomputes the digest against its stored intent.

#### Official synthetic test vector (`proxy-contract.md` §6.6.3)

Verified locally with Node `node:crypto`:

- `intentId`: `pi_123`
- `bookingId`: `bk_456`
- `amount`: `12500`
- `currency`: `GBP`
- `reference`: `PO-9001`
- `authorisedAt`: `2026-09-15T12:00:00.000Z`
- `paymentSigningSecret`: `psk`
- Expected `signature`: `aeaa02562fa2def228c9d9bbd480aa49e6d3916698682ec36d400d41c9374dd5` (**MATCHED**)

## Verified Raw GraphQL Operations

The following **4** raw GraphQL operations are verbatim-verified from
`docs/proxy-contract.md` and `lib/holibob-proxy.js` (`node/1.1.0`). All require
HMAC-SHA1 signing.

### 1. `PartnerSessionTokenCreate` (mutation)

```graphql
mutation PartnerSessionTokenCreate {
  partnerSessionTokenCreate {
    token
    expiresAt
  }
}
```

- Variables: **none** (omit `variables` key entirely).
- Response path: `data.partnerSessionTokenCreate.{ token: string, expiresAt: string }`.
- Note: `proxy-contract.md` §5.1 states a `DISTRIBUTION_CHANNEL` key takes no
  arguments; server keys acting for a sale agent (`PARTNER_CHANNEL`, `PARTNER`,
  or `COMPANY`) pass `input.origin` or `input.distributionChannelId` (exact
  input type name not published in the contract — see DQ-HB-6).

### 2. `StorefrontServerBookingCommitState` (query)

```graphql
query StorefrontServerBookingCommitState($id: String!) {
  booking(id: $id) {
    id
    canCommit
    isQuestionsComplete
    state
    totalPrice {
      gross
      currency
      grossFormattedText
    }
    partnerPaymentIntent {
      intentId
      amount
      currency
      currencyPrecision
    }
  }
}
```

- Variables: `{ id: string }`.
- Semantics:
  - Missing booking → not found (`404 COMMIT_FAILED`).
  - `canCommit === false` → `409 NOT_COMMITTABLE` with `reason: "QUESTIONS"`
    when `isQuestionsComplete === false`, else `reason: "STATE"`.
  - `partnerPaymentIntent` is `null` on card/Stripe channels; partially shaped
    objects are treated as no intent.

### 3. `StorefrontServerPaymentIntentAuthorise` (mutation)

```graphql
mutation StorefrontServerPaymentIntentAuthorise(
  $bookingSelector: BookingSelector!
  $partnerAuthorisation: PartnerPaymentAuthorisationInput!
) {
  paymentIntentAuthorise(
    bookingSelector: $bookingSelector
    partnerAuthorisation: $partnerAuthorisation
  ) {
    ... on PaymentIntentAuthorisePartner {
      intentId
      reference
    }
  }
}
```

- `BookingSelector`: input object with optional fields `id`, `code`, `reference`
  (`proxy-contract.md` §6.6.3; proxy sets `{ id: bookingId }`).
- `PartnerPaymentAuthorisationInput`: `{ intentId, reference, authorisedAt, signature }`.

### 4. `StorefrontServerBookingCommit` (mutation)

`lib/holibob-proxy.js` (`node/1.1.0`) includes optional `$marketingConsent`;
`proxy-contract.md` §6.6.3 documents the single-argument form without it.

```graphql
mutation StorefrontServerBookingCommit(
  $bookingSelector: BookingSelector!
  $marketingConsent: BookingCommitMarketingConsentInput
) {
  bookingCommit(
    bookingSelector: $bookingSelector
    marketingConsent: $marketingConsent
  ) {
    id
    state
    code
    isComplete
  }
}
```

- `bookingSelector`: `{ id: bookingId }`.
- `marketingConsent` (optional, from `lib/holibob-proxy.js`): `{ email?, phone? }`
  with values in `"OPTED_IN" | "OPTED_OUT"`.
- Response path: `data.bookingCommit.{ id: string, state: string | null, code: string | null, isComplete: boolean }`.
  `code` is the booking reference once assigned.

## Verified Persisted `operationId`s (`storefront-sdk.umd.js`)

The official storefront SDK references **72** persisted `operationId` strings.
The underlying server-side GraphQL documents and full SDL are **not** present in
the SDK bundle.

### Activity lifecycle call sites observed in the SDK bundle

Only the variable keys and GraphQL response root names directly observed at
`.execute(...)` call sites in `storefront-sdk.umd.js` are listed below (no
nested selection guesses):

| `operationId` | Observed `variables` keys | Observed `data.*` root |
| --- | --- | --- |
| `discovery.destinationList.v1` | `destinationCount`, `includeImageList`, plus discovery filter fields | `productDiscovery.recommendedDestinationList.nodes` |
| `discovery.destination.v1` | `where` (`data.boundingBox` or `data.destinationId`), `seenProductIdList`, `pageSize` | *(not extracted verbatim)* |
| `discovery.searchTermList.v1` | discovery filter object | `productDiscovery.recommendedSearchTermList.nodes[].searchTerm` |
| `product.detail.v1` | product selector object | `product` (treats `BAD_USER_INPUT` as `null`) |
| `availability.listOptions.v1` | `{ productId }` | `availabilityList.{ sessionId, optionList.nodes }` |
| `availability.list.v1` | `{ productId, sessionId?, optionList }` (date options use types `START_DATE`, `END_DATE`) | `availabilityList.nodes` |
| `availability.detail.v1` | `{ id }` | `availability` |
| `availability.prepare.v1` | `{ id, input }` | `availability` |
| `booking.create.v1` | `{ consumerTrip: { selector, name? } }` | `bookingCreate.{ id, consumerTrip }` |
| `booking.addAvailability.v1` | `{ bookingId, availabilityId }` | `bookingAddAvailability.id` |
| `booking.removeAvailability.v1` | `{ input: { id } }` | *(response ignored)* |
| `booking.prepare.v1` | `{ id, input }` | `booking` |
| `booking.detail.v1` | `{ id }` | `booking` |
| `booking.paymentIntent.v1` | `{ id }` | `paymentIntent` |
| `booking.authorisePayment.v1` | *(passthrough object)* | `paymentIntentAuthorise` |
| `booking.cancelAvailability.v1` | `{ bookingAvailabilityId, cancellationReason }` | `signalBookingAvailabilityCancellationIntent.sent` |
| `booking.cancelAvailabilityNow.v1` | `{ bookingAvailabilityId, cancellationReason }` | `bookingAvailabilityCancel` |
| `booking.commit.v1` | `{ bookingId, marketingConsent? }` (proxy translates to raw HMAC sequence using `bookingSelector`; excluded from bearer token scope) | `bookingCommit.{ id, state, code, isComplete }` |

### Complete list of 72 persisted `operationId`s in `storefront-sdk.umd.js`

- **Discovery (12):** `discovery.areaPage.v2`, `discovery.attractionPage.v2`,
  `discovery.destination.v1`, `discovery.destinationList.v1`,
  `discovery.destinationPage.v2`, `discovery.guide.v1`,
  `discovery.inputResolve.v1`, `discovery.productList.v2`,
  `discovery.searchTermList.v1`, `discovery.suggestedDestination.v1`,
  `discovery.tagProductList.v1`, `discovery.themePage.v2`
- **Product (6):** `product.askQuestion.v1`, `product.detail.v1`,
  `product.escalateQuestion.v1`, `product.questionSuggestionList.v1`,
  `product.reviewList.v1`, `product.translateReview.v1`
- **Availability (4):** `availability.detail.v1`, `availability.list.v1`,
  `availability.listOptions.v1`, `availability.prepare.v1`
- **Booking (17):** `booking.addAvailability.v1`,
  `booking.amendAvailability.v1`, `booking.applyPromotion.v1`,
  `booking.authorisePayment.v1`, `booking.cancelAvailability.v1`,
  `booking.cancelAvailabilityNow.v1`, `booking.commit.v1`,
  `booking.create.v1`, `booking.detail.v1`, `booking.parkAvailability.v1`,
  `booking.paymentIntent.v1`, `booking.prepare.v1`,
  `booking.removeAvailability.v1`, `booking.removePromotion.v1`,
  `booking.revertAmendment.v1`, `booking.revertCancellation.v1`,
  `booking.unparkAvailability.v1`
- **Collections / Favourites / Shares / Trips / Pulse / Sale Agent (33):**
  `collection.addProduct.v1`, `collection.create.v1`, `collection.delete.v1`,
  `collection.detail.v1`, `collection.list.v1`, `collection.moveProduct.v1`,
  `collection.removeProduct.v1`, `collection.savedCountList.v1`,
  `collection.update.v1`, `collectionShare.create.v1`,
  `collectionShare.delete.v1`, `consumerTripShare.create.v1`,
  `consumerTripShare.delete.v1`, `destinationShare.create.v1`,
  `destinationShare.delete.v1`, `favourite.list.v1`, `favourite.set.v1`,
  `productShare.create.v1`, `productShare.delete.v1`, `pulseEvent.answer.v1`,
  `pulseEvent.create.v1`, `saleAgent.collection.v1`,
  `saleAgent.experienceList.v1`, `saleAgent.ownProfile.v1`,
  `saleAgent.profile.v1`, `saleAgent.profileUpdate.v1`,
  `saleAgent.tripCreate.v1`, `saleAgent.tripList.v1`,
  `saleAgent.tripUpdate.v1`, `saleAgentShare.create.v1`,
  `saleAgentShare.delete.v1`, `share.detail.v1`, `trip.detail.v1`

## Webhook API (`https://webhook.documentation.holibob.tech/`, OpenAPI 1.0.0)

Three `application/x-www-form-urlencoded` POST endpoints:
- `POST https://webhook.production.holibob.tech/booking-event/create/{secret}`
- `POST https://webhook.production.holibob.tech/booking-event/update/{secret}` (full payload required, no partial updates)
- `POST /booking-event/delete/{secret}`

Common required body field: `consumerTripPartnerExternalReference`. Optional
consumer fields include `consumerGivenName`, `consumerFamilyName`,
`consumerPartnerExternalReference`, `consumerPhone` (E.164), `consumerEmail`,
`consumerEmailOptIn` (`"true" | "false"`), `consumerCurrency` (ISO 3-char),
`consumerLanguage` (ISO 639-1), `consumerTripArrivalDate`,
`consumerTripReturnDate`, `consumerTripArrivalDateTime`, and
`consumerTripReturnDateTime`.

## Open `DOMAIN_QUESTION`s (blocking Phase 4.2 adapter scaffolding)

Authenticated sandbox introspection (`HOLIBOB_API_KEY` + `HOLIBOB_SECRET`) or
partner-provided GraphQL SDL / `docs.holibob.tech` access is required to close
the questions below. Do **not** guess any schema type or field until resolved.

- **DQ-HB-1 — Raw GraphQL SDL for discovery & product:** Exact query
  signatures, input filter types, pagination fields, and return node fields for
  `productDiscovery` / `discovery.productList.v2` and `product` /
  `product.detail.v1`.
- **DQ-HB-2 — Raw GraphQL SDL for availability & configuration:** Exact input
  types, pricing category structures, option enums, `isValid` semantics, and
  return fields for `availabilityList` and `availability` (`detail` / `prepare`).
- **DQ-HB-3 — Raw GraphQL SDL for booking creation, mutation, and cancellation:**
  Exact input types and return fields for `bookingCreate`,
  `bookingAddAvailability`, `bookingPrepare` (questions/answers + lead
  passenger), `bookingRemoveAvailability`,
  `signalBookingAvailabilityCancellationIntent`, and `bookingAvailabilityCancel`.
- **DQ-HB-4 — Pricing model & currency precision:** Net vs selling rate fields,
  commission fields, tax inclusion semantics, and whether `totalPrice.gross` is
  major or minor units (note: `partnerPaymentIntent.amount` is explicitly
  documented as minor-unit integer).
- **DQ-HB-5 — Booking state enum & confirmation finality:** Exhaustive enum
  values for `Booking.state` (and availability line states), whether async /
  on-request confirmation states exist, and voucher/ticket delivery fields and
  URL access semantics.
- **DQ-HB-6 — `PartnerSessionTokenCreate` non-channel key input:** Exact GraphQL
  input type name when minting with `PARTNER_CHANNEL`, `PARTNER`, or `COMPANY`
  keys (`input.origin` / `input.distributionChannelId`).
- **DQ-HB-7 — Cancellation policy & refund semantics:** Exact cancellation
  policy fields, cutoff timezone rules, staged vs immediate cancel differences
  (`booking.cancelAvailability.v1` vs `booking.cancelAvailabilityNow.v1`), and
  refund amount fields.
- **DQ-HB-8 — GraphQL introspection, error codes, and rate limits:** Whether
  `api.sandbox.holibob.tech/graphql` permits introspection when HMAC-signed,
  the full set of `extensions` error codes (beyond `BAD_USER_INPUT` and
  `extensions.http.status = 401`), and any API rate limits or pagination caps.
