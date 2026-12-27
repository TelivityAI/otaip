# @otaip/adapter-travelfusion

Standalone OTAIP adapter for Travelfusion Direct Connect XML over HTTPS (LCC and NDC).

## Features

- Implements `ConnectAdapter` (`searchFlights`, `priceItinerary`, `createBooking`, `getBookingStatus`, `cancelBooking`, `healthCheck`) extending `BaseAdapter` for shared rate limiting, circuit breaker, and safe-vs-unsafe retry behavior.
- Uses `@otaip/aidm-xml`'s XXE-safe `parseXmlSafe` and `serializeXml` helpers (no DTD/entity expansion, no regex XML parsing).
- Formats all monetary values as decimal strings via `decimal.js`.
- Verified against the shared OTAIP TCK (`runAdapterTck`) using sanitized XML VCR fixtures (`src/__tests__/fixtures/vcr.json`).

## Usage

```typescript
import { TravelfusionAdapter } from '@otaip/adapter-travelfusion';

const adapter = new TravelfusionAdapter({
  environment: 'sandbox',
  loginId: process.env.TRAVELFUSION_LOGIN_ID!,
  defaultCurrency: 'GBP',
});
```

## Notes

Supplier-specific behavior (async polling semantics, cancellation/change eligibility, NDC vs LCC direct-connect transport, and ancillary support) varies across Travelfusion suppliers and is flagged with `TODO: DOMAIN_QUESTION` markers rather than assumed globally.
