# Hotelbeds Activities API — Domain Knowledge

Source: vendor brief, May 2026, plus official Hotelbeds public docs
(https://developer.hotelbeds.com/). This file is the authoritative domain input
for the `@otaip/adapter-hotelbeds` Activities surface. Anything missing here is
captured as an open `DOMAIN_QUESTION` at the bottom — never invent.

## Endpoints

| Operation       | Method | Path |
| --------------- | ------ | ---- |
| Availability    | POST   | `/activity-api/3.0/activities/availability` |
| Detail (simple) | POST   | `/activity-api/3.0/activities/details` |
| Detail (full)   | POST   | `/activity-api/3.0/activities/details/full` |
| Booking confirm | PUT    | `/activity-api/3.0/bookings` |
| Preconfirm      | PUT    | `/activity-api/3.0/bookings/preconfirm` |
| Reconfirm       | PUT    | `/activity-api/3.0/bookings/reconfirm` |
| Booking detail  | GET    | `/activity-api/3.0/bookings/{language}/{reference}` |
| Cancellation    | DELETE | `/activity-api/3.0/bookings/{language}/{reference}?cancellationFlag=SIMULATION\|CANCELLATION` |

Base URL is the same Hotelbeds host as Hotels (`api.test.hotelbeds.com` for
sandbox, `api.hotelbeds.com` for production). Path prefix is `/activity-api/3.0`.

## Auth

Identical to Hotels API — `Api-key` + `X-Signature: SHA256(apiKey + secret + utcSeconds)`.
Reuse `buildAuthHeaders()` from `auth.ts`.

## Availability — request

Cited: https://developer.hotelbeds.com/documentation/activities/booking-api/availability/availability-/

```json
{
  "filters": [{
    "searchFilterItems": [{ "type": "destination", "value": "BCN" }]
  }],
  "from": "2026-06-01",
  "to": "2026-06-03",
  "paxes": [{ "age": 30 }, { "age": 8 }],
  "language": "en"
}
```

- `filters` is an **array** of `{ searchFilterItems: [{ type, value }] }`.
- `paxes` is an **array** of `{ age }`.
- Optional `language`, `pagination` (`{ itemsPerPage, page }`, max 100 per page),
  and `order` (`PRICE | NAME | DEFAULT`).
- Filter types beyond `destination`: `GPS`, `service`, `hotel`, `segment`,
  `priceFrom`/`priceTo`, `text` (requires destination/hotel/GPS filter). GPS
  value format: `"lat, lon"` (example: `"41.40529898888071, 2.181130939007672"`).

## Availability — response shape (official)

Cited: https://developer.hotelbeds.com/documentation/activities/booking-api/availability/availability-/

- Modalities with `amountsFrom` / `rateDetails` pricing per pax type.
- **`amount`** — agency price for the modality/pax.
- **`boxOfficeAmount`** — gate/counter price. Official text: *"The Box office
  price is the price value at the gate or counter. It is not the selling price
  of the activity"*. There is **no** Hotels-style `sellingRate` field.
- **`rateClass`**: `NOR` (refundable — read `cancellationPolicies`) or `NRF`
  (non-refundable).
- **`cancellationPolicies[]`**: `{ dateFrom, amount }` — penalty applies from
  `dateFrom` onward. Date/time is **local time in the destination**.
- `freeCancellation` boolean on the rate.

Cited cancellation semantics:
https://developer.hotelbeds.com/documentation/activities/knowledge-base/cancellation-policies/

- `NRF` → non-refundable (cancellation charges apply from confirmation).
- `NOR` → read `cancellationPolicies`; if array absent/null, cancel until the
  last moment without charges.

## Detail (CheckRate) — simple & full

Cited: https://developer.hotelbeds.com/documentation/activities/booking-api/details-checkrate/detail-simple-and-full-request/

- `POST /activity-api/3.0/activities/details` (lighter content)
- `POST /activity-api/3.0/activities/details/full` (full content factsheet)

Request body:

```json
{
  "code": "E-E10-PF2SHOW",
  "modalityCode": "COPA_SHOW",
  "from": "2026-06-01",
  "to": "2026-06-03",
  "language": "en",
  "paxes": [{ "age": 30 }, { "age": 8 }]
}
```

- `modalityCode` and `language` are optional.
- Returns `activity.modalities[].rates[].rateDetails[].rateKey` (valid for
  **30 minutes** and single-use for confirmation).
- May return booking `questions[]` on modalities (`code`, `text`, `required`)
  that must be answered in the confirm/preconfirm request `answers[]`.

## Booking — confirm

Cited: https://developer.hotelbeds.com/documentation/activities/booking-api/booking-and-post-booking/booking-confirm/

`PUT /activity-api/3.0/bookings` (money-path / once-only).

Request body:

```json
{
  "language": "en",
  "clientReference": "REF-12345",
  "holder": {
    "name": "Alex",
    "surname": "Traveler",
    "title": "Mr",
    "email": "[REDACTED]",
    "country": "ES",
    "telephones": ["[REDACTED]"]
  },
  "activities": [{
    "rateKey": "3ajeb1pcqslb8r850t2atsqk4d",
    "from": "2026-06-01",
    "to": "2026-06-01",
    "paxes": [{ "age": 30 }],
    "answers": [{ "question": { "code": "Q1" }, "answer": "Sample" }]
  }]
}
```

- `activities[].rateKey`: rate key returned by Detail (single-use, 30-min TTL).
- `activities[].from` and `to`: `YYYY-MM-DD`; equal for 1-day activities.
- `activities[].answers`: required when Detail returned booking questions.
- Confirm response `booking/@status` restricted values: **`"CONFIRMED"` |
  `"CANCELLED"`**. Always present.
- **`ON_REQUEST` is not a Hotelbeds Activities confirm status.**

### Preconfirm & Reconfirm (two-step hold)

Cited: https://developer.hotelbeds.com/documentation/activities/booking-api/booking-and-post-booking/preconfirm-and-reconfirm/

Optional two-step hold for payment capture flows:

1. `PUT /activity-api/3.0/bookings/preconfirm` — same body as confirm; locks
   allotment for **30 minutes** and returns `status: "PRECONFIRMED"` with a
   booking `reference`.
2. `PUT /activity-api/3.0/bookings/reconfirm` — body `{ "language": "en", "reference": "<booking_reference>" }`;
   confirms the held booking and returns `status: "CONFIRMED"`.

Both mutations are money-path / once-only. **PRECONFIRMED ≠ ON_REQUEST**: it is
a payment-hold lock, not supplier on-request confirmation.

### Booking detail (retrieval)

Cited: https://developer.hotelbeds.com/documentation/activities/booking-api/booking-and-post-booking/booking-details/

`GET /activity-api/3.0/bookings/{language}/{HB_booking_reference}` retrieves
status and the same shape as confirmation. Used to re-check status / content
changes — not an ON_REQUEST poll cadence (ON_REQUEST does not apply).

### Vouchers

Confirm may return `booking/activities/vouchers[]` with `url`, `dateFrom`,
`dateTo` when the supplier generates barcode/QR vouchers. Certification docs
say: if vouchers ≠ null, provide the Hotelbeds PDF/URL; if null, generate your
own voucher. Whether the URL is anonymously accessible / signed is still open
(DQ-A4).

## Cancellation

Official Hotelbeds Activities Booking API cancel:

`DELETE /activity-api/3.0/bookings/{language}/{reference}?cancellationFlag=SIMULATION|CANCELLATION`

Source: https://developer.hotelbeds.com/documentation/activities/booking-api/booking-and-post-booking/cancel/

Two-step: **SIMULATION** previews fees (retryable); **CANCELLATION** is the
hard cancel (money-path / once-only).

OTAIP method: `cancelActivity(bookingReference, flag?, options?)` →
`{ status: 'CANCELLED', cancellationReference }`.

**DQ-A1: CLOSED** (official cancel docs above).

## Sandbox

- Same credentials as Hotels (`HOTELBEDS_API_KEY` / `HOTELBEDS_SECRET`).
- Sandbox returns synthetic activities for major destinations (BCN, PAR, LON, etc.).
- Subject to the same daily request quota as the Hotels sandbox.

## DOMAIN_QUESTIONs

### CLOSED (official docs)

- **DQ-A1** — Cancel path + SIMULATION / CANCELLATION flags.
  Evidence: Cancel docs URL above.
- **DQ-A2** — Net vs selling rate.
  Evidence: Availability docs — `amount` + `boxOfficeAmount` (gate price, explicitly
  *not* selling price). No Hotels-style `sellingRate`. Adapter treats modality
  `amount` as net/agency price; may surface `boxOfficeAmount` when present.
- **DQ-A3** — `ON_REQUEST` confirmation / poll cadence.
  Evidence: Booking Confirm restricted statuses `CONFIRMED` | `CANCELLED`;
  developer portal “No OnRequest or pending stages”; Preconfirm/Reconfirm docs
  for `PRECONFIRMED` (≠ ON_REQUEST); Booking Detail for retrieval.
- **DQ-A5** — Cancellation policy structure.
  Evidence: Cancellation policies KB + Availability — `rateClass` NOR/NRF plus
  `cancellationPolicies[]` of `{ dateFrom, amount }`, destination local time.

### Still open

- **DQ-A4** — `voucherUrl` / vouchers URL access semantics (auth required?
  anonymous? CDN signed?). Validity window fields (`dateFrom`/`dateTo`) are
  documented when vouchers are present; access control is unverified. Adapter
  passes voucher URLs through unmodified.

## Method surface (for the adapter)

```ts
searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]>;
getActivityDetails(request: ActivityDetailRequest): Promise<ActivityDetailResult>;
bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse>;
preconfirmActivity(request: ActivityBookRequest): Promise<ActivityBookResponse>;
reconfirmActivity(bookingReference: string, options?: ActivityReconfirmOptions): Promise<ActivityBookResponse>;
getActivityBooking(bookingReference: string, options?: { language?: string; signal?: AbortSignal }): Promise<ActivityBookResponse>;
cancelActivity(bookingReference: string, flag?: 'SIMULATION' | 'CANCELLATION', options?): Promise<{ status: 'CANCELLED'; cancellationReference: string }>;
```
