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
| [ATPCO](#atpco) | 7 | Fare rules (Categories 1–33), fare construction (NUC/IROE/TPM/MPM), taxes, and penalties. |
| [BSP](#bsp) | 7 | BSP HOT / ARC IAR reconciliation, settlement, commission recall, ADM/ACM, and remittance rules. |
| [NDC](#ndc) | 26 | IATA NDC / ONE Order / AIDM XML & JSON flows, Offer/Order servicing, and carrier schema profiles. |
| [GDS](#gds) | 21 | GDS commands, PNR structure, queue workflows, TTL policies, married segments, and passive status codes. |
| [Lodging](#lodging) | 3 | Hotel, activity, and transfer mapping, cancellation rules, rates, and bedbank integrations. |
| [Other](#other) | 21 | Cross-cutting domain questions (e.g. MCT, IRROPS/EU261, US DOT, or payment finality). |
| **Total** | **85** | All `TODO: DOMAIN_QUESTION` markers under `packages/` |

## ATPCO

Fare rules (Categories 1–33), fare construction (NUC/IROE/TPM/MPM), taxes, and penalties.

| Location | Question |
|---|---|
| [`packages/agents/exchange/src/change-management/types.ts:297`](../packages/agents/exchange/src/change-management/types.ts#L297) | DQ-W1 — per-carrier map from free-text codes → effect |
| [`packages/agents/exchange/src/change-management/types.ts:313`](../packages/agents/exchange/src/change-management/types.ts#L313) | DQ-W4 — carrier class-substitution tables |
| [`packages/agents/pricing/src/fare-construction/fare-engine.ts:285`](../packages/agents/pricing/src/fare-construction/fare-engine.ts#L285) | confirm EMS percentage bands against current IATA |
| [`packages/agents/pricing/src/tax-calculation/tax-engine.ts:155`](../packages/agents/pricing/src/tax-calculation/tax-engine.ts#L155) | fail closed with DomainInputRequired for missing |
| [`packages/agents/settlement/src/refund-processing/refund-engine.ts:130`](../packages/agents/settlement/src/refund-processing/refund-engine.ts#L130) | DQ-W1 — what is the waiver type and its specific effect? |
| [`packages/agents/settlement/src/refund-processing/refund-engine.ts:172`](../packages/agents/settlement/src/refund-processing/refund-engine.ts#L172) | DQ-W4 — carrier class-substitution tables |
| [`packages/agents/settlement/src/refund-processing/types.ts:237`](../packages/agents/settlement/src/refund-processing/types.ts#L237) | DQ-W1 — per-carrier map from free-text codes → effect |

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
| [`packages/adapters/travelfusion/src/capabilities.ts:11`](../packages/adapters/travelfusion/src/capabilities.ts#L11) | Confirm per-carrier Travelfusion transport type (NDC vs LCC direct-connect) and servicing parity (cancel, change, refund, SSR, seat maps) before asserting carrier_restrictions. |
| [`packages/agents/booking/src/gds-ndc-router/router-engine.ts:143`](../packages/agents/booking/src/gds-ndc-router/router-engine.ts#L143) | plating vs marketing vs operating channel precedence. |
| [`packages/agents/booking/src/gds-ndc-router/types.ts:124`](../packages/agents/booking/src/gds-ndc-router/types.ts#L124) | plating vs marketing vs operating channel precedence |
| [`packages/aidm-xml/src/mapper.ts:48`](../packages/aidm-xml/src/mapper.ts#L48) | Confirm exact target XML namespace URIs, Party/Sender OrgID codes, and AugmentationPoint extensions per carrier/trading partner for IATA AIDM 24.1 vs NDC 21.3 envelopes. |
| [`packages/connect/src/suppliers/accelya/capabilities.ts:11`](../packages/connect/src/suppliers/accelya/capabilities.ts#L11) | Confirm carrier-specific Accelya FLX NDC profiles (e.g. schema version, corporate/private fare support, mixed-content PNR limits, and servicing parity) before adding carrier_restrictions. |
| [`packages/connect/src/suppliers/accelya/order-operations.ts:35`](../packages/connect/src/suppliers/accelya/order-operations.ts#L35) | Confirm Accelya FLX carrier-specific endorsement, waiver, and corporate/account-code payload requirements during OrderCreate. |
| [`packages/connect/src/suppliers/accelya/order-operations.ts:67`](../packages/connect/src/suppliers/accelya/order-operations.ts#L67) | Confirm carrier-specific Accelya FLX OrderReshop vs OrderChange sequencing and partial-exchange residual handling. |
| [`packages/connect/src/suppliers/accelya/order-operations.ts:83`](../packages/connect/src/suppliers/accelya/order-operations.ts#L83) | Confirm Accelya FLX OrderCancel void-window vs refund-quote behavior for ticketed orders per carrier. |
| [`packages/connect/src/suppliers/airgateway/capabilities.ts:11`](../packages/connect/src/suppliers/airgateway/capabilities.ts#L11) | Confirm per-carrier AirGateway NDC schema version, servicing parity (exchange/refund/void/seat/SSR), and supportsNdcLevel before asserting carrier_restrictions. |
| [`packages/connect/src/suppliers/airgateway/order-operations.ts:64`](../packages/connect/src/suppliers/airgateway/order-operations.ts#L64) | Confirm AirGateway OrderReshop/OrderChange workflow and Cat 31/33 penalty settlement rules per carrier. |
| [`packages/connect/src/suppliers/airgateway/order-operations.ts:76`](../packages/connect/src/suppliers/airgateway/order-operations.ts#L76) | Confirm whether AirGateway OrderCancel routes to void vs refund vs pre-ticket release per carrier and coupon status. |
| [`packages/connect/src/suppliers/kyte/capabilities.ts:11`](../packages/connect/src/suppliers/kyte/capabilities.ts#L11) | Confirm per-carrier Kyte NDC schema version, LCC vs NDC servicing parity (exchange/refund/void/seat/SSR), and supportsNdcLevel before asserting carrier_restrictions. |
| [`packages/connect/src/suppliers/kyte/order-operations.ts:69`](../packages/connect/src/suppliers/kyte/order-operations.ts#L69) | Confirm Kyte orderChange reshop/reprice behavior across LCC direct-connect vs NDC carriers and Cat 31/33 penalty rules. |
| [`packages/connect/src/suppliers/kyte/order-operations.ts:82`](../packages/connect/src/suppliers/kyte/order-operations.ts#L82) | Confirm whether Kyte orderCancel performs void, refund, or LCC credit-shell retention per carrier. |
| [`packages/connect/src/suppliers/tpconnects/capabilities.ts:11`](../packages/connect/src/suppliers/tpconnects/capabilities.ts#L11) | Confirm per-carrier TPConnects Iris NDC schema version, servicing parity (exchange/refund/void/seat/SSR), and supportsNdcLevel before asserting carrier_restrictions. |
| [`packages/connect/src/suppliers/tpconnects/order-operations.ts:70`](../packages/connect/src/suppliers/tpconnects/order-operations.ts#L70) | Confirm TPConnects Iris OrderChange reshop/reprice workflow and Cat 31/33 penalty settlement rules per carrier. |
| [`packages/connect/src/suppliers/tpconnects/order-operations.ts:86`](../packages/connect/src/suppliers/tpconnects/order-operations.ts#L86) | Confirm whether TPConnects Iris OrderCancel routes to void vs refund vs pre-ticket release per carrier and coupon status. |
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
| [`packages/connect/src/suppliers/mystifly/capabilities.ts:11`](../packages/connect/src/suppliers/mystifly/capabilities.ts#L11) | Confirm per-carrier and per-fare-source Mystifly MyFareBox support for SSR, seat maps, refunds, and exchanges before expanding supportedFunctions. |
| [`packages/connect/src/suppliers/mystifly/index.ts:126`](../packages/connect/src/suppliers/mystifly/index.ts#L126) | Confirm Mystifly MyFareBox ticketing time-limit (TTL) rules, form of payment, and commission/endorsement requirements prior to live issuance. |
| [`packages/connect/src/suppliers/pkfare/capabilities.ts:11`](../packages/connect/src/suppliers/pkfare/capabilities.ts#L11) | Confirm per-carrier PKFARE support for SSR, seat maps, refunds, and exchanges before expanding supportedFunctions. |
| [`packages/connect/src/suppliers/pkfare/index.ts:100`](../packages/connect/src/suppliers/pkfare/index.ts#L100) | Confirm PKFARE ticketing TTL, payment/deposit settlement, and endorsement requirements before live issuance. |
| [`packages/connect/src/suppliers/travelport/capabilities.ts:11`](../packages/connect/src/suppliers/travelport/capabilities.ts#L11) | Confirm per-carrier Travelport+ NDC vs GDS enablement and servicing parity before asserting carrier_restrictions or supportsNdcLevel. |
| [`packages/connect/src/suppliers/travelport/index.ts:119`](../packages/connect/src/suppliers/travelport/index.ts#L119) | Confirm Travelport+ ticketing form-of-payment and commission/endorsement requirements prior to live issuance. |
| [`packages/connect/src/suppliers/travelport/mapper.ts:123`](../packages/connect/src/suppliers/travelport/mapper.ts#L123) | Confirm whether Travelport+ contentSourceList should default to ['GDS'] or require caller selection per channel policy. |

## Lodging

Hotel, activity, and transfer mapping, cancellation rules, rates, and bedbank integrations.

| Location | Question |
|---|---|
| [`packages/adapters/hotelbeds/src/field-mapper.ts:9`](../packages/adapters/hotelbeds/src/field-mapper.ts#L9) | ` rather than |
| [`packages/adapters/hotelbeds/src/field-mapper.ts:63`](../packages/adapters/hotelbeds/src/field-mapper.ts#L63) | do we keep the suffix tier (EST/LUJ/LUX) anywhere? |
| [`packages/adapters/hotelbeds/src/field-mapper.ts:102`](../packages/adapters/hotelbeds/src/field-mapper.ts#L102) | confirm whether downstream agents normalize this or |

## Other

Cross-cutting domain questions (e.g. MCT, IRROPS/EU261, US DOT, or payment finality).

| Location | Question |
|---|---|
| [`packages/adapters/travelfusion/src/index.ts:55`](../packages/adapters/travelfusion/src/index.ts#L55) | Confirm Travelfusion async CheckRouting polling budget and multi-supplier partial-result semantics. |
| [`packages/adapters/travelfusion/src/index.ts:72`](../packages/adapters/travelfusion/src/index.ts#L72) | Confirm Travelfusion StartBooking two-step payment/hold confirmation and asynchronous CheckBooking polling rules per supplier. |
| [`packages/adapters/travelfusion/src/index.ts:89`](../packages/adapters/travelfusion/src/index.ts#L89) | Confirm per-supplier Travelfusion cancellation availability, penalty schedules, and refund vs credit-shell behavior. |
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
| [`packages/connect/src/suppliers/mystifly/index.ts:147`](../packages/connect/src/suppliers/mystifly/index.ts#L147) | Confirm Mystifly cancel vs void window vs refund routing and fare-source cancellation penalty rules. |
| [`packages/connect/src/suppliers/pkfare/auth.ts:11`](../packages/connect/src/suppliers/pkfare/auth.ts#L11) | Confirm exact PKFARE production authentication/signing scheme (partnerId/partnerKey signature algorithm and canonical payload format) before live deployment. |
| [`packages/connect/src/suppliers/pkfare/index.ts:115`](../packages/connect/src/suppliers/pkfare/index.ts#L115) | Confirm PKFARE cancel vs void vs refund routing and supplier-specific cancellation penalty rules. |

## Contributing Resolutions

To resolve an item, open a pull request or GitHub Discussion on [TelivityAI/otaip](https://github.com/TelivityAI/otaip) citing an authoritative specification (IATA, ATPCO, DOT/EU regulation, or vendor public API documentation), update `docs/knowledge-base/`, remove the resolved `TODO: DOMAIN_QUESTION` marker, and run `pnpm gen:domain-questions`.
