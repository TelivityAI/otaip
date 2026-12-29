# Domain Questions Index

This index is generated automatically from `TODO: DOMAIN_QUESTION` markers across `packages/`.
OTAIP never invents travel-industry domain logic: when authoritative rules are missing from `docs/knowledge-base/`, code surfaces a `TODO: DOMAIN_QUESTION` marker instead of guessing.

Regenerate with:

```bash
pnpm gen:domain-questions
```

## Summary

| Category | Open Questions | Scope |
|---|---:|---|
| [ATPCO](#atpco) | 10 | Fare rules (Categories 1–33), fare construction (NUC/IROE/TPM/MPM), taxes, and penalties. |
| [BSP](#bsp) | 7 | BSP HOT / ARC IAR reconciliation, settlement, commission recall, ADM/ACM, and remittance rules. |
| [NDC](#ndc) | 23 | IATA NDC / ONE Order / AIDM XML & JSON flows, Offer/Order servicing, and carrier schema profiles. |
| [GDS](#gds) | 19 | GDS commands, PNR structure, queue workflows, TTL policies, married segments, and passive status codes. |
| [Lodging](#lodging) | 38 | Hotel, activity, and transfer mapping, cancellation rules, rates, and bedbank integrations. |
| [Other](#other) | 57 | Cross-cutting domain questions (e.g. MCT, IRROPS/EU261, US DOT, or payment finality). |
| **Total** | **154** | All `TODO: DOMAIN_QUESTION` markers under `packages/` |

## ATPCO

Fare rules (Categories 1–33), fare construction (NUC/IROE/TPM/MPM), taxes, and penalties.

| Location | Question |
|---|---|
| [`packages/adapters/octo/src/mapper.ts:198`](../packages/adapters/octo/src/mapper.ts#L198) | [Activities] Confirm how OCTO option.cancellationCutoff (amount + unit before local start time) maps to ActivityCancellationPolicy NOR/NRF and timezone-aware penalty dateFrom values. |
| [`packages/agents/exchange/src/change-management/types.ts:297`](../packages/agents/exchange/src/change-management/types.ts#L297) | DQ-W1 — per-carrier map from free-text codes → effect |
| [`packages/agents/exchange/src/change-management/types.ts:313`](../packages/agents/exchange/src/change-management/types.ts#L313) | DQ-W4 — carrier class-substitution tables |
| [`packages/agents/pricing/src/fare-construction/fare-engine.ts:285`](../packages/agents/pricing/src/fare-construction/fare-engine.ts#L285) | confirm EMS percentage bands against current IATA |
| [`packages/agents/pricing/src/tax-calculation/tax-engine.ts:155`](../packages/agents/pricing/src/tax-calculation/tax-engine.ts#L155) | fail closed with DomainInputRequired for missing |
| [`packages/agents/settlement/src/refund-processing/refund-engine.ts:130`](../packages/agents/settlement/src/refund-processing/refund-engine.ts#L130) | DQ-W1 — what is the waiver type and its specific effect? |
| [`packages/agents/settlement/src/refund-processing/refund-engine.ts:172`](../packages/agents/settlement/src/refund-processing/refund-engine.ts#L172) | DQ-W4 — carrier class-substitution tables |
| [`packages/agents/settlement/src/refund-processing/types.ts:237`](../packages/agents/settlement/src/refund-processing/types.ts#L237) | DQ-W1 — per-carrier map from free-text codes → effect |
| [`packages/connect/src/suppliers/kyte/mapper.ts:311`](../packages/connect/src/suppliers/kyte/mapper.ts#L311) | [LCC] Kyte OfferDetails returns unstructured `disclosures` and `servicingFees`; confirm Cat 31/33 mapping rules per airline. |
| [`packages/connect/src/suppliers/pkfare/mapper.ts:265`](../packages/connect/src/suppliers/pkfare/mapper.ts#L265) | [AGGREGATOR] PKFARE Shopping V10 omits structured Cat 31/33 refund/change flags (separate Penalty V4 endpoint); confirm penalty policy mapping before marking refundable/changeable true. |

## BSP

BSP HOT / ARC IAR reconciliation, settlement, commission recall, ADM/ACM, and remittance rules.

| Location | Question |
|---|---|
| [`packages/agents/pricing/src/tax-calculation/tax-engine.ts:144`](../packages/agents/pricing/src/tax-calculation/tax-engine.ts#L144) | Ticket-tax / payment FX must use licensed **ICER** |
| [`packages/agents/reconciliation/src/bsp-reconciliation/index.ts:67`](../packages/agents/reconciliation/src/bsp-reconciliation/index.ts#L67) | DQ-HOT-1 — market remittance calendar / grace not hardcoded |
| [`packages/agents/settlement/src/adm-prevention/audit-engine.ts:84`](../packages/agents/settlement/src/adm-prevention/audit-engine.ts#L84) | invalid ttl_timezone handling — fail open vs block |
| [`packages/agents/settlement/src/adm-prevention/status-codes.ts:24`](../packages/agents/settlement/src/adm-prevention/status-codes.ts#L24) | Confirm Sabre vs Amadeus GK semantics in each |
| [`packages/agents/settlement/src/adm-prevention/status-codes.ts:26`](../packages/agents/settlement/src/adm-prevention/status-codes.ts#L26) | When gds is UNKNOWN, host-specific codes are |
| [`packages/connect/src/pipeline/booking-flow.ts:270`](../packages/connect/src/pipeline/booking-flow.ts#L270) | Whether payment authorization must precede PNR hold vs follow price-guarantee varies by carrier/market/BSP rules. |
| [`packages/connect/src/pipeline/booking-flow.ts:377`](../packages/connect/src/pipeline/booking-flow.ts#L377) | Auto-ticket timing and void-window eligibility depend on carrier TTL and BSP market rules (not assumed here). |

## NDC

IATA NDC / ONE Order / AIDM XML & JSON flows, Offer/Order servicing, and carrier schema profiles.

| Location | Question |
|---|---|
| [`packages/adapters/duffel/src/cars-mapper.ts:117`](../packages/adapters/duffel/src/cars-mapper.ts#L117) | (DQ-C3 adjacent): unknown payment_type values. |
| [`packages/adapters/duffel/src/duffel-adapter.ts:109`](../packages/adapters/duffel/src/duffel-adapter.ts#L109) | Does Duffel expose RBD / booking class (single letter) on order segments? |
| [`packages/adapters/duffel/src/duffel-adapter.ts:360`](../packages/adapters/duffel/src/duffel-adapter.ts#L360) | ATPCO Cat31/Cat33 filed penalty rules are NOT on a Duffel |
| [`packages/adapters/duffel/src/duffel-adapter.ts:362`](../packages/adapters/duffel/src/duffel-adapter.ts#L362) | Single-letter RBD booking class is not on Duffel order |
| [`packages/agents/booking/src/gds-ndc-router/router-engine.ts:143`](../packages/agents/booking/src/gds-ndc-router/router-engine.ts#L143) | plating vs marketing vs operating channel precedence. |
| [`packages/agents/booking/src/gds-ndc-router/types.ts:124`](../packages/agents/booking/src/gds-ndc-router/types.ts#L124) | plating vs marketing vs operating channel precedence |
| [`packages/aidm-xml/src/mapper.ts:48`](../packages/aidm-xml/src/mapper.ts#L48) | Confirm exact target XML namespace URIs, Party/Sender OrgID codes, and AugmentationPoint extensions per carrier/trading partner for IATA AIDM 24.1 vs NDC 21.3 envelopes. |
| [`packages/connect/src/suppliers/accelya/capabilities.ts:11`](../packages/connect/src/suppliers/accelya/capabilities.ts#L11) | Confirm carrier-specific Accelya FLX NDC profiles (e.g. schema version, corporate/private fare support, mixed-content PNR limits, and servicing parity) before adding carrier_restrictions. |
| [`packages/connect/src/suppliers/accelya/order-operations.ts:35`](../packages/connect/src/suppliers/accelya/order-operations.ts#L35) | Confirm Accelya FLX carrier-specific endorsement, waiver, and corporate/account-code payload requirements during OrderCreate. |
| [`packages/connect/src/suppliers/accelya/order-operations.ts:67`](../packages/connect/src/suppliers/accelya/order-operations.ts#L67) | Confirm carrier-specific Accelya FLX OrderReshop vs OrderChange sequencing and partial-exchange residual handling. |
| [`packages/connect/src/suppliers/accelya/order-operations.ts:83`](../packages/connect/src/suppliers/accelya/order-operations.ts#L83) | Confirm Accelya FLX OrderCancel void-window vs refund-quote behavior for ticketed orders per carrier. |
| [`packages/connect/src/suppliers/airgateway/capabilities.ts:11`](../packages/connect/src/suppliers/airgateway/capabilities.ts#L11) | Confirm per-carrier AirGateway provider NDC versions, servicing parity (exchange/refund/void), and corporate/tour fare support before setting supportsNdcLevel or carrier_restrictions. |
| [`packages/connect/src/suppliers/airgateway/index.ts:130`](../packages/connect/src/suppliers/airgateway/index.ts#L130) | Confirm AirGateway AirDocIssue payment method (agencyCash vs agencyCard vs 3DS session) and ticketing time-limit enforcement per provider. |
| [`packages/connect/src/suppliers/airgateway/index.ts:150`](../packages/connect/src/suppliers/airgateway/index.ts#L150) | Confirm void vs refund vs pre-ticket release selection for AirGateway OrderCancel `type` field per carrier and coupon status. |
| [`packages/connect/src/suppliers/airgateway/mapper.ts:310`](../packages/connect/src/suppliers/airgateway/mapper.ts#L310) | AirGateway AirShoppingOffer exposes free-text `disclosures` rather than structured Cat 31/33 refund/change booleans; confirm carrier-specific disclosure rules before setting refundable/changeable true. |
| [`packages/connect/src/suppliers/airgateway/mapper.ts:332`](../packages/connect/src/suppliers/airgateway/mapper.ts#L332) | AirGateway OfferPrice returns free-text `disclosures` and does not expose structured Cat 31/33 penalty amounts on OfferPriceMedia; confirm whether fare rule lookup is required per carrier. |
| [`packages/connect/src/suppliers/airgateway/order-operations.ts:100`](../packages/connect/src/suppliers/airgateway/order-operations.ts#L100) | Confirm AirGateway OrderChange reshopOfferID requirement and Cat 31/33 exchange penalty handling per provider before live order changes. |
| [`packages/connect/src/suppliers/airgateway/order-operations.ts:123`](../packages/connect/src/suppliers/airgateway/order-operations.ts#L123) | Confirm whether AirGateway OrderCancel should pass type="void", "refund", or "" based on coupon status and carrier void window. |
| [`packages/connect/src/suppliers/verteil/capabilities.ts:11`](../packages/connect/src/suppliers/verteil/capabilities.ts#L11) | Confirm per-carrier Verteil NDC schema version, servicing parity (exchange/refund/void), and NDC level before populating supportsNdcLevel or carrier_restrictions. |
| [`packages/connect/src/suppliers/verteil/order-operations.ts:71`](../packages/connect/src/suppliers/verteil/order-operations.ts#L71) | Confirm Verteil OrderChange reshop/reprice workflow and Cat 31/33 penalty settlement rules per carrier before live changes. |
| [`packages/connect/src/suppliers/verteil/order-operations.ts:87`](../packages/connect/src/suppliers/verteil/order-operations.ts#L87) | Confirm whether Verteil OrderCancel routes to void vs refund vs pre-ticket release per carrier and coupon status. |
| [`packages/core/src/orders/bridge.ts:249`](../packages/core/src/orders/bridge.ts#L249) | Confirm fuzzy passenger name matching rules (middle names, titles, diacritics, truncation, and infant-in-lap association) for PNR-to-Order reconciliation. |
| [`packages/core/src/orders/bridge.ts:294`](../packages/core/src/orders/bridge.ts#L294) | Confirm whether codeshare operating-carrier segments should reconcile as equivalent to marketing-carrier flight numbers across GDS and ONE Order. |

## GDS

GDS commands, PNR structure, queue workflows, TTL policies, married segments, and passive status codes.

| Location | Question |
|---|---|
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:54`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L54) | DQ-N4 — YY century window across hosts |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:60`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L60) | DQ-N7 — Travelport P-Cxx age as-of booking vs first departure. |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:89`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L89) | Amadeus INF without DOB — Service Hub examples always include DDMMMYY |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:161`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L161) | Amadeus CHD without DOB — Service Hub examples always include DDMMMYY |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:172`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L172) | Amadeus INF linked but missing DOB — cannot emit verified (INF/…) form |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:187`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L187) | DQ-N1 — Sabre child age/PTC in name field not cited in public Format Finder |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:209`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L209) | Travelport/Apollo CHD without DOB — cannot build *P-Cxx |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:251`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L251) | Sabre 3INFT requires DOB — name field emitted without SSR when DOB absent |
| [`packages/agents/booking/src/pnr-builder/command-builder.ts:264`](../packages/agents/booking/src/pnr-builder/command-builder.ts#L264) | Apollo/Travelport+ infant name requires *DDMMMYY (and Apollo /P-INF01) |
| [`packages/agents/booking/src/queue-management/queue-engine.ts:133`](../packages/agents/booking/src/queue-management/queue-engine.ts#L133) | DQ-TQ1: Worldspan sign-out glyph (QX‡I vs QX#I) — omitted until resolved. |
| [`packages/agents/booking/src/queue-management/queue-engine.ts:134`](../packages/agents/booking/src/queue-management/queue-engine.ts#L134) | DQ-TQ2: Is QW truly N/A on Worldspan in all markets? |
| [`packages/agents/booking/src/queue-management/queue-engine.ts:229`](../packages/agents/booking/src/queue-management/queue-engine.ts#L229) | DQ-TQ1: Worldspan sign-out QX‡I vs QX#I — omit rather than guess. |
| [`packages/agents/booking/src/queue-management/queue-engine.ts:268`](../packages/agents/booking/src/queue-management/queue-engine.ts#L268) | default Travelport host when caller omits travelport_host? |
| [`packages/agents-tmc/src/mid-office/ttl-policy.ts:38`](../packages/agents-tmc/src/mid-office/ttl-policy.ts#L38) | how should mid-office treat unparseable TTL strings? |
| [`packages/connect/src/suppliers/mystifly/index.ts:131`](../packages/connect/src/suppliers/mystifly/index.ts#L131) | [AGGREGATOR] Confirm Mystifly LCC vs GDS OrderTicket payment/FareSourceCode requirements and ticketing time-limit buffer rules. |
| [`packages/connect/src/suppliers/mystifly/mapper.ts:302`](../packages/connect/src/suppliers/mystifly/mapper.ts#L302) | [AGGREGATOR] Mystifly `PenaltiesInfo` varies by source/GDS; confirm whether changeability can be inferred from PenaltyType='Exchange' or requires /api/v1/StructuredFareRule. |
| [`packages/connect/src/suppliers/travelport/capabilities.ts:11`](../packages/connect/src/suppliers/travelport/capabilities.ts#L11) | Confirm per-carrier Travelport+ NDC vs GDS enablement and servicing parity before asserting carrier_restrictions or supportsNdcLevel. |
| [`packages/connect/src/suppliers/travelport/index.ts:119`](../packages/connect/src/suppliers/travelport/index.ts#L119) | Confirm Travelport+ ticketing form-of-payment and commission/endorsement requirements prior to live issuance. |
| [`packages/connect/src/suppliers/travelport/mapper.ts:123`](../packages/connect/src/suppliers/travelport/mapper.ts#L123) | Confirm whether Travelport+ contentSourceList should default to ['GDS'] or require caller selection per channel policy. |

## Lodging

Hotel, activity, and transfer mapping, cancellation rules, rates, and bedbank integrations.

| Location | Question |
|---|---|
| [`packages/adapters/apaleo/src/index.ts:169`](../packages/adapters/apaleo/src/index.ts#L169) | Confirm Apaleo cancellation fee invoicing/folio posting and guarantee release rules when canceling via reservation-actions/{id}/cancel. |
| [`packages/adapters/apaleo/src/mapper.ts:88`](../packages/adapters/apaleo/src/mapper.ts#L88) | Confirm whether Apaleo totalGrossAmount vs cityTaxes/fees should be exposed separately for corporate billing and cancellation penalty bases. |
| [`packages/adapters/beds24/src/index.ts:182`](../packages/adapters/beds24/src/index.ts#L182) | Confirm Beds24 cancellation workflow (status="cancelled" update vs DELETE /bookings) and cancellation penalty evaluation via allowCancellation. |
| [`packages/adapters/beds24/src/mapper.ts:77`](../packages/adapters/beds24/src/mapper.ts#L77) | Confirm Beds24 property currency resolution and tax-inclusivity for /inventory/rooms/offers prices (offerResponse omits currency code). |
| [`packages/adapters/bokun/src/mapper.ts:86`](../packages/adapters/bokun/src/mapper.ts#L86) | [Activities] Confirm Bókun cancellation policy tier mapping (cancellationPolicies on activity detail) and pricing category ID selection rules. |
| [`packages/adapters/booking-demand/src/index.ts:198`](../packages/adapters/booking-demand/src/index.ts#L198) | Confirm cancellation penalty calculation base and free_cancellation_until timezone rules for Booking.com Demand v3.3 orders. |
| [`packages/adapters/booking-demand/src/mapper.ts:69`](../packages/adapters/booking-demand/src/mapper.ts#L69) | Confirm destination resolution for Booking.com Demand /accommodations/search (city ID vs coordinates vs accommodation ID list). |
| [`packages/adapters/booking-demand/src/mapper.ts:93`](../packages/adapters/booking-demand/src/mapper.ts#L93) | Confirm whether Booking.com Demand should surface price.total vs price.display (tax/charge breakdown treatment). |
| [`packages/adapters/channex/src/index.ts:169`](../packages/adapters/channex/src/index.ts#L169) | Confirm Channex.io cancellation policy evaluation and penalty handling (status=cancelled update omits explicit penalty calculation). |
| [`packages/adapters/channex/src/mapper.ts:136`](../packages/adapters/channex/src/mapper.ts#L136) | Confirm whether Channex.io rate-plan prices are tax-inclusive or net before applying markup or cancellation penalties. |
| [`packages/adapters/cloudbeds/src/index.ts:198`](../packages/adapters/cloudbeds/src/index.ts#L198) | Confirm Cloudbeds cancellation penalty policy and smart-policies v2 reservation policy lookup requirements. |
| [`packages/adapters/cloudbeds/src/mapper.ts:78`](../packages/adapters/cloudbeds/src/mapper.ts#L78) | Confirm whether Cloudbeds roomRate is tax-inclusive or pre-tax and how mandatory fees from /getRoomsFeesAndTaxes should be added. |
| [`packages/adapters/expedia-rapid/src/index.ts:116`](../packages/adapters/expedia-rapid/src/index.ts#L116) | Confirm how destination strings map to Expedia Rapid property_id lists (/regions + /properties/geography vs caller-supplied IDs). |
| [`packages/adapters/expedia-rapid/src/index.ts:202`](../packages/adapters/expedia-rapid/src/index.ts#L202) | Confirm cancellation penalty calculation base and nonrefundable_date_ranges semantics when canceling multi-room Expedia Rapid itineraries. |
| [`packages/adapters/expedia-rapid/src/mapper.ts:94`](../packages/adapters/expedia-rapid/src/mapper.ts#L94) | Confirm whether Expedia Rapid total price should use totals.inclusive or totals.property_inclusive (which includes property-collected resort fees and mandatory local taxes). |
| [`packages/adapters/hostaway/src/index.ts:188`](../packages/adapters/hostaway/src/index.ts#L188) | Confirm Hostaway cancellation actor (`cancelledBy: 'guest' \| 'host'`) and channel-specific cancellationPolicyDetails penalty computation. |
| [`packages/adapters/hostaway/src/mapper.ts:91`](../packages/adapters/hostaway/src/mapper.ts#L91) | Confirm Hostaway stay pricing source (base listing nightly rate × nights vs mandatory priceDetails v2 call including cleaning/taxes/fees) before presenting retail totals. |
| [`packages/adapters/hotelbeds/src/field-mapper.ts:9`](../packages/adapters/hotelbeds/src/field-mapper.ts#L9) | ` rather than |
| [`packages/adapters/hotelbeds/src/field-mapper.ts:63`](../packages/adapters/hotelbeds/src/field-mapper.ts#L63) | do we keep the suffix tier (EST/LUJ/LUX) anywhere? |
| [`packages/adapters/hotelbeds/src/field-mapper.ts:102`](../packages/adapters/hotelbeds/src/field-mapper.ts#L102) | confirm whether downstream agents normalize this or |
| [`packages/adapters/mews/src/index.ts:5`](../packages/adapters/mews/src/index.ts#L5) | Confirm Mews stay-service time-unit boundary rules (property local timezone vs UTC midnight `FirstTimeUnitStartUtc`/`LastTimeUnitStartUtc`, `AgeCategoryId` adult/child mapping, and city tax inclusion in `TotalAmount`) before certifying multi-timezone live bookings. |
| [`packages/adapters/nuitee-liteapi/src/index.ts:181`](../packages/adapters/nuitee-liteapi/src/index.ts#L181) | Confirm Nuitee LiteAPI cancellation_fee vs refund_amount reconciliation rules and mandatory fee treatment. |
| [`packages/adapters/nuitee-liteapi/src/mapper.ts:45`](../packages/adapters/nuitee-liteapi/src/mapper.ts#L45) | Confirm destination resolution strategy for Nuitee LiteAPI /hotels/rates (hotelIds vs cityName/countryCode vs placeId lookup via /data/places). |
| [`packages/adapters/nuitee-liteapi/src/mapper.ts:65`](../packages/adapters/nuitee-liteapi/src/mapper.ts#L65) | Confirm whether Nuitee LiteAPI offers should surface retailRate.total vs suggestedSellingPrice and how mandatoryFees affect refundability. |
| [`packages/adapters/opera-cloud/src/index.ts:186`](../packages/adapters/opera-cloud/src/index.ts#L186) | Confirm OPERA Cloud OHIP cancellation reason code and penalty calculation policy (deposit forfeit vs rate-plan rules). |
| [`packages/adapters/opera-cloud/src/mapper.ts:72`](../packages/adapters/opera-cloud/src/mapper.ts#L72) | Confirm whether OPERA Cloud OHIP offers should display amountAfterTax vs amountBeforeTax for tax-inclusive quoting and cancellation penalty base. |
| [`packages/adapters/priceline/src/index.ts:161`](../packages/adapters/priceline/src/index.ts#L161) | Confirm Priceline PPS partner billing mode (Direct Billing vs tokenized Merchant-of-Record handoff) for live bookings. |
| [`packages/adapters/priceline/src/index.ts:205`](../packages/adapters/priceline/src/index.ts#L205) | Confirm Priceline PPS cancel `ppn_bundle` retrieval flow from `getExpress.LookUp` and cancellation penalty reconciliation rules. |
| [`packages/adapters/priceline/src/mapper.ts:83`](../packages/adapters/priceline/src/mapper.ts#L83) | Confirm Priceline PPS baseline vs display_all_in_total pricing semantics and tax/resort-fee inclusion for agency billing. |
| [`packages/adapters/ratehawk/src/index.ts:203`](../packages/adapters/ratehawk/src/index.ts#L203) | Confirm RateHawk cancellation penalty reporting (amount_payable vs amount_refunded vs amount_sell) and commission adjustment handling. |
| [`packages/adapters/ratehawk/src/mapper.ts:93`](../packages/adapters/ratehawk/src/mapper.ts#L93) | Confirm whether RateHawk offers should surface payment_types[].amount (net payable) vs show_amount (display) and how cancellation_penalties.policies map to refundable status. |
| [`packages/adapters/siteminder/src/index.ts:7`](../packages/adapters/siteminder/src/index.ts#L7) | SiteMinder pmsXchange and SiteConnect SOAP WSDLs require a partner-issued `{RequestorID}` (and `PMSXTEST` covers Rooms/Rates only). Confirm whether partner WSDLs will be provided for PMS push/pull ARI workflows. |
| [`packages/adapters/siteminder/src/index.ts:8`](../packages/adapters/siteminder/src/index.ts#L8) | SiteMinder `POST /reservations/{bookingReferenceId}/confirmation` specifies raw card fields (`cardNumber`, `cardExpiry`, `cardCvv`) in the public OAS. Confirm partner tokenization or VCC proxy contract before enabling automated confirmation; `bookHotel` currently stops at `createPendingReservation` to remain strictly token-only / PCI-safe. |
| [`packages/adapters/siteminder/src/index.ts:189`](../packages/adapters/siteminder/src/index.ts#L189) | Confirm SiteMinder cancellation refund/penalty reconciliation semantics (`POST /reservations/{id}/cancellation` does not return a penalty amount). |
| [`packages/adapters/siteminder/src/mapper.ts:98`](../packages/adapters/siteminder/src/mapper.ts#L98) | Confirm SiteMinder Channels Plus sell vs net rate handling, commission splits, and cancellationPolicy penalty evaluation before exposing retail totals. |
| [`packages/core/src/types/verticals.ts:304`](../packages/core/src/types/verticals.ts#L304) | Confirm canonical nightly rate source for cancellation penalty calculation (rate at booking vs cancellation, CRS vs PMS rate, tax-inclusive vs exclusive) and mandatory/resort fee refundability rules before standardizing penalty structures across LodgingAdapter implementations. |
| [`packages/core/src/types/verticals.ts:398`](../packages/core/src/types/verticals.ts#L398) | Confirm voucher access semantics, ON_REQUEST confirm handling, and cancellation penalty timezone rules for non-bedbank activity suppliers. |
| [`packages/core/src/types/verticals.ts:490`](../packages/core/src/types/verticals.ts#L490) | Confirm pickup/dropoff timezone conventions, round-trip modeling, and ON_REQUEST confirmation semantics across transfer aggregators. |

## Other

Cross-cutting domain questions (e.g. MCT, IRROPS/EU261, US DOT, or payment finality).

| Location | Question |
|---|---|
| [`packages/adapters/bokun/src/index.ts:132`](../packages/adapters/bokun/src/index.ts#L132) | [Activities] Confirm Bókun paymentOption (ENTER_MANUALLY vs chargeRequest/tokenChargeRequest) and seller invoice settlement flow for reserve-and-confirm bookings. |
| [`packages/adapters/bokun/src/index.ts:172`](../packages/adapters/bokun/src/index.ts#L172) | [Activities] Confirm Bókun cancel-booking refund policy flags and product-level vs booking-level cancellation rules. |
| [`packages/adapters/fareharbor/src/index.ts:105`](../packages/adapters/fareharbor/src/index.ts#L105) | [Activities] Confirm FareHarbor live availability `customer_type_rate` resolution, `custom_field_values` collection, and `amount_paid` / invoicing permissions. |
| [`packages/adapters/fareharbor/src/mapper.ts:85`](../packages/adapters/fareharbor/src/mapper.ts#L85) | [Activities] Confirm FareHarbor currency minor-unit exponent (0-decimal vs 2-decimal currencies) and tax-inclusive vs tax-exclusive price selection (`total` vs `total_including_tax`). |
| [`packages/adapters/fareharbor/src/mapper.ts:88`](../packages/adapters/fareharbor/src/mapper.ts#L88) | [Activities] Confirm FareHarbor `effective_cancellation_policy` cutoff mapping to NOR/NRF. |
| [`packages/adapters/getyourguide/src/index.ts:117`](../packages/adapters/getyourguide/src/index.ts#L117) | [Activities] Confirm GetYourGuide Masterbill contract eligibility and required billing/salutation/address fields for POST /{version}/carts confirmation. |
| [`packages/adapters/getyourguide/src/index.ts:194`](../packages/adapters/getyourguide/src/index.ts#L194) | [Activities] Confirm GetYourGuide cancellation cutoff enforcement and non-refundable fee handling on DELETE /{version}/bookings/{booking_hash}. |
| [`packages/adapters/getyourguide/src/mapper.ts:72`](../packages/adapters/getyourguide/src/mapper.ts#L72) | [Activities] Confirm GetYourGuide cancellation_policy mapping to NOR/NRF and category_id resolution across tour options. |
| [`packages/adapters/musement/src/index.ts:118`](../packages/adapters/musement/src/index.ts#L118) | [Activities] Confirm Musement no-payment vs payment flow authorization scope (`no-payment`) and extra_customer_data/participants-info dynamic schema fulfillment. |
| [`packages/adapters/musement/src/index.ts:191`](../packages/adapters/musement/src/index.ts#L191) | [Activities] Confirm Musement `cancellation_reason` taxonomy and partial multi-item order cancellation semantics. |
| [`packages/adapters/musement/src/mapper.ts:54`](../packages/adapters/musement/src/mapper.ts#L54) | [Activities] Confirm Musement refund-policies endpoint evaluation and mapping of free_cancellation + refund cutoffs to NOR/NRF. |
| [`packages/adapters/octo/src/index.ts:154`](../packages/adapters/octo/src/index.ts#L154) | [Activities] Confirm OCTO two-step hold-then-confirm expiry handling and whether ON_HOLD reservations should be auto-confirmed when requiredContactFields or waivers are incomplete. |
| [`packages/adapters/octo/src/index.ts:219`](../packages/adapters/octo/src/index.ts#L219) | [Activities] Confirm OCTO cancellation force flag policy and refund eligibility rules after option.cancellationCutoff has elapsed. |
| [`packages/adapters/rezdy/src/index.ts:128`](../packages/adapters/rezdy/src/index.ts#L128) | [Activities] Confirm Rezdy `paymentOption` (MANUAL_PAYMENT vs AUTOMATED_PAYMENT), `sendNotifications`, and required participant custom field mappings. |
| [`packages/adapters/rezdy/src/mapper.ts:50`](../packages/adapters/rezdy/src/mapper.ts#L50) | [Activities] Confirm Rezdy free-text `terms` / `generalTerms` cancellation policy normalization and automated payment refund rules. |
| [`packages/adapters/tiqets/src/index.ts:116`](../packages/adapters/tiqets/src/index.ts#L116) | [Activities] Confirm Tiqets two-step order create + payment_confirmation_token confirm flow, async ticket fulfilment polling (`pending` -> `done`), and visitor detail requirements. |
| [`packages/adapters/tiqets/src/index.ts:175`](../packages/adapters/tiqets/src/index.ts#L175) | [Activities] Confirm Tiqets cancellation_deadline timezone rules and whether is_currently_cancellable must be checked before DELETE /orders/{orderReferenceId}. |
| [`packages/adapters/tiqets/src/mapper.ts:65`](../packages/adapters/tiqets/src/mapper.ts#L65) | [Activities] Confirm Tiqets cancellation window/policy mapping to NOR/NRF and product variant pricing resolution (per-variant vs headline price). |
| [`packages/adapters/viator/src/index.ts:116`](../packages/adapters/viator/src/index.ts#L116) | [Activities] Confirm Viator booking question answers, hold-before-book vs direct book flow, and required traveler communication fields (email/phone) per product. |
| [`packages/adapters/viator/src/index.ts:158`](../packages/adapters/viator/src/index.ts#L158) | [Activities] Confirm Viator cancel-quote inspection and cancellation reasonCode mapping prior to invoking POST /bookings/{ref}/cancel. |
| [`packages/adapters/viator/src/mapper.ts:82`](../packages/adapters/viator/src/mapper.ts#L82) | [Activities] Confirm Viator merchant vs affiliate retail pricing (RRP vs partnerNetFromPrice) and cancellationPolicy refund schedule mapping beyond FREE_CANCELLATION flag. |
| [`packages/agents/exchange/src/change-management/us-dot-24h.ts:77`](../packages/agents/exchange/src/change-management/us-dot-24h.ts#L77) | timezone when departure is date-only vs local scheduled time. |
| [`packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts:17`](../packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts#L17) | DQ-IRROP-1 per-carrier IRROP threshold catalogue |
| [`packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts:95`](../packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts#L95) | DQ-IRROP-2 per-carrier MCT / misconnect definition |
| [`packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts:119`](../packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts#L119) | DQ-IRROP-6 downgrade → involuntary boundary |
| [`packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts:372`](../packages/agents/exchange/src/involuntary-rebook/rebook-engine.ts#L372) | DQ-IRROP-5 carrier-specific original routing credit |
| [`packages/agents/exchange/src/involuntary-rebook/types.ts:234`](../packages/agents/exchange/src/involuntary-rebook/types.ts#L234) | DQ-IRROP-1 per-carrier IRROP threshold catalogue |
| [`packages/agents/search/src/connection-builder/index.ts:52`](../packages/agents/search/src/connection-builder/index.ts#L52) | DQ-MCT-2 — real domestic/international classification |
| [`packages/agents/search/src/connection-builder/mct-data.ts:14`](../packages/agents/search/src/connection-builder/mct-data.ts#L14) | DQ-MCT-1 online vs interline MCT application when |
| [`packages/agents/search/src/connection-builder/mct-data.ts:16`](../packages/agents/search/src/connection-builder/mct-data.ts#L16) | DQ-MCT-2 DI vs ID mapping for mixed connections. |
| [`packages/agents/search/src/connection-builder/mct-data.ts:17`](../packages/agents/search/src/connection-builder/mct-data.ts#L17) | DQ-MCT-3 codeshare / operating-carrier MCT default. |
| [`packages/agents/search/src/connection-builder/mct-data.ts:18`](../packages/agents/search/src/connection-builder/mct-data.ts#L18) | DQ-MCT-4 full SSIM/aggregator feed ingestion path. |
| [`packages/agents/search/src/connection-builder/mct-data.ts:19`](../packages/agents/search/src/connection-builder/mct-data.ts#L19) | DQ-MCT-5 bags / optional SSIM passenger MCT elements. |
| [`packages/agents/search/src/connection-builder/mct-data.ts:180`](../packages/agents/search/src/connection-builder/mct-data.ts#L180) | DQ-MCT-3 — when override lists arrival/departure |
| [`packages/agents/search/src/connection-builder/mct-data.ts:190`](../packages/agents/search/src/connection-builder/mct-data.ts#L190) | DQ-MCT-1 — unpublished interline / concurrence exceptions |
| [`packages/agents/search/src/connection-builder/mct-data.ts:282`](../packages/agents/search/src/connection-builder/mct-data.ts#L282) | Real interline agreement database (distinct from MCT filings). |
| [`packages/connect/src/payments/adyen/mapper.ts:197`](../packages/connect/src/payments/adyen/mapper.ts#L197) | Confirm Adyen asynchronous modification finality semantics (CheckoutService-v72 returns status 'received' before CAPTURE/CANCELLATION/REFUND webhook) for PaymentTransactionStatus reconciliation. |
| [`packages/connect/src/payments/checkout-com/mapper.ts:142`](../packages/connect/src/payments/checkout-com/mapper.ts#L142) | Confirm Checkout.com asynchronous HTTP 202 action finality semantics (captures/voids/refunds return action_id before webhook confirmation) for PaymentTransactionStatus reconciliation. |
| [`packages/connect/src/payments/shared.ts:25`](../packages/connect/src/payments/shared.ts#L25) | Confirm per-PSP minor-unit exceptions (e.g. Stripe special handling for HUF/ISK/TWD/UGX vs Adyen/Checkout.com ISO 4217 currency tables) before enabling multi-currency settlement outside standard 0/2/3-decimal currencies. |
| [`packages/connect/src/payments/wex-vcc/mapper.ts:86`](../packages/connect/src/payments/wex-vcc/mapper.ts#L86) | Confirm WEX EnCompass B2B VCC capture/settlement and refund lifecycle semantics (merchant-initiated settlement vs purchase-log status updates, partial credit handling) from partner documentation. |
| [`packages/connect/src/payments/wex-vcc/mapper.ts:145`](../packages/connect/src/payments/wex-vcc/mapper.ts#L145) | Confirm WEX EnCompass webhook signature header name and canonical signing algorithm from partner documentation. |
| [`packages/connect/src/suppliers/kyte/capabilities.ts:7`](../packages/connect/src/suppliers/kyte/capabilities.ts#L7) | [LCC] Confirm per-carrier Kyte v3 cancellation/reshop availability (6E, U2, LS, FR, HV, V7, W6) and refundTo options (`originalFoP` vs `voucher` vs `retainTicket`) via `possibleActions` before populating carrier_restrictions. |
| [`packages/connect/src/suppliers/kyte/index.ts:127`](../packages/connect/src/suppliers/kyte/index.ts#L127) | [LCC] Kyte cancellation is a two-step estimate+confirm flow requiring `refundTo` after ticketing; confirm per-carrier `possibleActions` gating and refundTo selection before live cancellations. |
| [`packages/connect/src/suppliers/kyte/mapper.ts:272`](../packages/connect/src/suppliers/kyte/mapper.ts#L272) | [LCC] Kyte shop offers carry fare rules in free-form `disclosures` on OfferDetails; confirm carrier-specific rules before setting refundable/changeable true. |
| [`packages/connect/src/suppliers/kyte/order-operations.ts:113`](../packages/connect/src/suppliers/kyte/order-operations.ts#L113) | [LCC] Confirm Kyte reshopOfferId handoff and payment settlement rules on POST /api/v3/booking/reshop/confirm/{reshopOfferId} per carrier. |
| [`packages/connect/src/suppliers/kyte/order-operations.ts:138`](../packages/connect/src/suppliers/kyte/order-operations.ts#L138) | [LCC] Confirm Kyte `refundTo` target (originalFoP vs voucher vs retainTicket vs points) and `retainItinerary` behavior per carrier and ticketStatus. |
| [`packages/connect/src/suppliers/mystifly/capabilities.ts:7`](../packages/connect/src/suppliers/mystifly/capabilities.ts#L7) | [AGGREGATOR] Confirm per-carrier Mystifly OnePoint void window, refund/reissue PTR SLA, and LCC hold-booking eligibility before expanding carrier_restrictions. |
| [`packages/connect/src/suppliers/mystifly/index.ts:66`](../packages/connect/src/suppliers/mystifly/index.ts#L66) | [AGGREGATOR] Confirm whether tenant uses /api/v2/Search/Flight vs /api/v1/Search/Flight and exact REST envelope wrapping ({ Data, Success, Message } vs bare WCF DTO) in live sandbox. |
| [`packages/connect/src/suppliers/mystifly/index.ts:159`](../packages/connect/src/suppliers/mystifly/index.ts#L159) | [AGGREGATOR] Confirm when Mystifly cancellation must use /api/Void or /api/Refund PTR workflow instead of pre-ticket /api/v1/Booking/Cancel. |
| [`packages/connect/src/suppliers/pkfare/capabilities.ts:7`](../packages/connect/src/suppliers/pkfare/capabilities.ts#L7) | [AGGREGATOR] Confirm PKFARE per-carrier ticketing time-limit (IssueTimeLimit), refund/change/void workflow eligibility, and private/negotiated fare restrictions before expanding carrier_restrictions. |
| [`packages/connect/src/suppliers/pkfare/index.ts:130`](../packages/connect/src/suppliers/pkfare/index.ts#L130) | [AGGREGATOR] Confirm PKFARE ticketing settlement method (prepay wallet balance vs Alipay) and ticket-number polling vs TicketIssuanceNotify webhook handling. |
| [`packages/connect/src/suppliers/pkfare/index.ts:159`](../packages/connect/src/suppliers/pkfare/index.ts#L159) | [AGGREGATOR] PKFARE /json/cancel applies only before ticketing (status TO_BE_PAID); confirm void (/json/voidRequest) vs refund (/json/refundRequest) routing for issued tickets. |
| [`packages/connect/src/suppliers/pkfare/mapper.ts:174`](../packages/connect/src/suppliers/pkfare/mapper.ts#L174) | [AGGREGATOR] PKFARE PrecisePricing V12 accepts segment-level `journeys` alongside `solutionId`; confirm whether live pricing requires full journey arrays or accepts solutionId-only lookup. |
| [`packages/core/src/types/verticals.ts:669`](../packages/core/src/types/verticals.ts#L669) | Confirm pickup/dropoff timezone rules, maximum search radius bounds, driver-age surcharge handling, and deposit/no-show terms across car rental suppliers. |
| [`packages/core/src/types/verticals.ts:773`](../packages/core/src/types/verticals.ts#L773) | Confirm rail domain rules before implementing policy logic: EU Rail Passenger Rights (EC 2021/782) delay compensation, seat reservation separation, open-return validity, and carrier-specific exchange/refund quote semantics. |
| [`packages/core/src/types/verticals.ts:852`](../packages/core/src/types/verticals.ts#L852) | Confirm cruise domain rules before implementing policy logic: deposit schedules, final-payment deadlines, port taxes/gratuities inclusion, option-hold expiry, and stepped cancellation penalty tiers. |
| [`packages/core/src/types/verticals.ts:920`](../packages/core/src/types/verticals.ts#L920) | Confirm travel insurance domain rules before implementing policy logic: underwriting eligibility/age limits, cooling-off free-look periods by jurisdiction, mandatory disclosures, and partial trip-cancellation refund rules. |

## Contributing Resolutions

To resolve an item, open a pull request or GitHub Discussion on [TelivityAI/otaip](https://github.com/TelivityAI/otaip) citing an authoritative specification (IATA, ATPCO, DOT/EU regulation, or vendor public API documentation), update `docs/knowledge-base/`, remove the resolved `TODO: DOMAIN_QUESTION` marker, and run `pnpm gen:domain-questions`.
