# Ticket Evolution v9 API — Domain Knowledge

Source: official Ticket Evolution / Victory Live v9 REST API documentation
(`https://victorylive.atlassian.net/wiki/spaces/API`). This file captures
verified wire behavior for `@otaip/adapter-ticket-evolution`. Unresolved
commercial and fulfillment policy rules are tracked as open `DOMAIN_QUESTION`
items at the bottom — never invent domain logic.

## Environments & Base URLs

| Environment | Base URL |
|---|---|
| Sandbox | `https://api.sandbox.ticketevolution.com/v9` |
| Production | `https://api.ticketevolution.com/v9` |

Sandbox data is refreshed nightly with auto-generated inventory. Event
listings include `public_notes` / `external_notes` indicating how sandbox test
orders behave (remain `pending`, accepted without fulfillment, rejected, or
accepted and fulfilled according to `format`).

## Authentication (`X-Token` & `X-Signature`)

Source: [Signing requests with X-Signature](https://victorylive.atlassian.net/wiki/spaces/API/pages/983115/Signing+requests+with+X-Signature).

Every API Credential and User Credential request requires:

- `X-Token`: API token
- `X-Signature`: Base64-encoded HMAC-SHA256 digest using the API secret
- `Accept: application/json`

Upload credentials (`/imports`, no `/v9` prefix) use `Authentication-Token`
instead and are outside the scope of this adapter.

### Canonical String Rules

Format:

```text
<METHOD> <hostname><path>?<sorted-query-or-raw-body>
```

1. **Method**: uppercase HTTP method (`GET`, `POST`, `PUT`, `DELETE`).
2. **Hostname**: hostname only — strip protocol (`https://`) and any explicit
   port (e.g. `api.ticketevolution.com` or `api.sandbox.ticketevolution.com`).
3. **Path**: versioned path starting with `/v9/...`.
4. **`?` delimiter**: **always included**, even when both the query string and
   request body are empty (e.g. `GET api.ticketevolution.com/v9/categories?`).
5. **`GET` / `HEAD` requests**: query parameters **must be sorted alphabetically
   by key**. Unsorted query strings fail with HTTP `401`.
6. **`POST`, `PUT`, `DELETE` requests**: when a request body is present, append
   the raw JSON request body immediately after `?` in place of the query string
   (e.g. `POST api.ticketevolution.com/v9/orders?{"orders":[...]}`).

## Verified Endpoints

| Operation | Method | Path | Notes |
|---|---|---|---|
| Events index | `GET` | `/v9/events` | Paginated (`page`, `per_page`). `name` is exact match only; use `/v9/search` for text search. Supports date conditionals (`.eq`, `.not_eq`, `.gt`, `.gte`, `.lt`, `.lte`) on `occurs_at` and `updated_at`. |
| Search | `GET` | `/v9/search` | Required params: `q`, `types` (comma-separated, e.g. `events,performers,venues`). Optional: `fuzzy`, `order_by_popularity`, `page`, `per_page`. Returns `results[]` where `occurs_at` may be `null`. |
| Listings index | `GET` | `/v9/listings` | Required: `event_id`. **Not paginated** — returns all matching `ticket_groups[]`. Optional: `type` (`event` \| `parking`), `quantity`, `section`, `row`, `owned`, `order_by`. |
| Listings show | `GET` | `/v9/listings/:id` | Single listing detail. |
| Orders create | `POST` | `/v9/orders` | Body wraps `orders: [...]` array even for a single order. **Non-idempotent — never auto-retry.** |
| Orders show | `GET` | `/v9/orders/:order_id` | For compound `oid` (`order_group-order_id`), pass only the right-side `order_id` segment in the URL. |
| Orders index | `GET` | `/v9/orders` | Paginated (`per_page` max 10). |
| Categories index | `GET` | `/v9/categories` | Used for lightweight connectivity checks. Official docs note `Supports Pagination: No*` (returns all categories when unfiltered; `per_page` is documented on `/v9/categories/deleted`). |

### Deprecated Endpoints

- `GET /v9/ticket_groups` and `GET /v9/ticket_groups/:ticket_group_id` are
  **deprecated and removed** (redirected to `/v9/listings` as of January 31,
  2023 with a different payload shape). Always use `/v9/listings`.
- On listing items, the boolean `eticket` parameter/property is deprecated in
  favor of the `format` string enum.

## Event Date Quirk (`occurs_at`)

Official docs for [Events](https://victorylive.atlassian.net/wiki/spaces/API/pages/983165/Events)
note that `occurs_at` carries a trailing `Z` indicator even though the value
represents **venue-local wall time**, not UTC. `occurs_at_local` includes the
venue offset when returned by `/v9/events`. Do not apply timezone shifts to
`occurs_at`. TBD events carry time `00:00:00`.

Event states: `shown`, `postponed`, `canceled`.

## Inventory & `splits` Validation

Source: [Listings / Index](https://victorylive.atlassian.net/wiki/spaces/API/pages/2853797930/Listings+Index).

Each listing (`ticket_groups[]`) exposes:

- `available_quantity`: tickets currently available to sell
- `splits`: integer array of **valid purchasable quantities**

Only quantities explicitly present in `splits[]` may be ordered. For example,
if `splits` is `[1, 2, 3, 4, 5, 7]`, attempting to purchase `6` tickets fails.
Callers must validate requested quantity against `splits` before submitting
`POST /v9/orders`.

Monetary fields returned on listings:

- `wholesale_price`: broker/exchange wholesale unit price
- `retail_price`: unit retail price
- `retail_price_inclusive`: all-in retail price when provided
- `service_fee`: optional fee amount
- `face_value`: optional face value

Use decimal arithmetic (`decimal.js`) — never floating-point accumulation.

## Delivery Formats (`format` -> `shipment.type`)

Source: [Listings / Show](https://victorylive.atlassian.net/wiki/spaces/API/pages/2895052808/Listings+Show).

| `format` | Allowed `shipment.type` | Notes |
|---|---|---|
| `Physical` | `FedEx`, `LocalPickup` | Hard/paper ticket shipped or held at Will Call / nearby location. |
| `Eticket` | `Eticket` | PDF download or mobile-displayed barcode PDF. |
| `TM_mobile` | `TMMobile` | Ticketmaster mobile transfer to buyer email. |
| `Flash_seats` | `FlashSeats` | AXS / Flash Seats transfer to buyer email. |
| `Paperless` | `FedEx`, `LocalPickup`, `Paperless` | Gift-card or meet-and-greet entry. |

## Order Types, States & Final Sale Semantics

Source: [Orders / Create](https://victorylive.atlassian.net/wiki/spaces/API/pages/9994275/Orders+Create)
and [Orders / Show](https://victorylive.atlassian.net/wiki/spaces/API/pages/4129639/Orders+Show).

### Order Types

1. **Buy/Sell Order** (standard partner/website flow): brokerage office sells
   to a `Client` (`client_id`, `seller_id`, `payments`, `shipped_items`, `tax`).
2. **Buy Order** (purchase order): brokerage office buys inventory directly
   from another office (`buyer_id`, `shipped_items`).
3. **Sell Order**: sale of owned inventory to a `Client`.

### Order States (`state`, `buyer_state`, `seller_state`)

- `pending`: submitted, awaiting seller acceptance or rejection
- `open`: placed, awaiting fraud review or due diligence before pending to seller
- `pending_substitution`: rejected by fulfilling seller; replacement sought
- `pending_consignment`: consignment purchase order awaiting acceptance
- `accepted`: accepted by seller
- `rejected`: rejected by seller
- `completed`: tickets delivered / e-tickets uploaded
- `canceled`, `canceled_open`, `cancel_proposed`, `canceled_post_acceptance`

### Total Formula

From official `Orders / Create` documentation:

```text
total = sum(price * quantity) + shipping + service_fee + additional_expense + tax - discount
```

### Final Sale

Secondary-market event tickets are **final sale** (`isFinalSale: true`): orders
are not freely cancellable or refundable once accepted by the seller. Post-
acceptance cancellations require mutual agreement or broker-specific workflows.

## Open `DOMAIN_QUESTION` Items

1. **Buyer client creation vs brokerage office orders**: Confirm whether OTAIP
   should create/reuse Ticket Evolution `Client` records for Buy/Sell orders
   (`client_id` + `seller_id`) or place wholesale brokerage Buy Orders
   (`buyer_id`) and handle end-customer settlement outside Ticket Evolution.
2. **Fee, tax, and shipping breakdown**: Confirm `Tax Quotes / Create`
   (`tax_signature`) requirements, `shipping` / `service_fee` calculation
   ownership, and jurisdiction-specific all-in pricing disclosure rules.
3. **Payment method types**: Confirm whether live orders settle via
   `credit_card` (Braintree nonce), `offline` (`is_completed: true`), or
   `evopay`, and whether fraud-prevention fields (`created_by_ip_address`,
   `session_id`) are required.
4. **Substitution handling (`pending_substitution`)**: Confirm automated vs
   manual approval policy, price/section/row equivalence thresholds, and when
   to submit replacement orders via `substitute_order_link_id`.
