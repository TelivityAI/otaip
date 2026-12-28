# @otaip/adapter-mews

OTAIP `LodgingAdapter` for the **Mews Connector API** (`POST /api/connector/v1/...`), verified against the official OpenAPI 3.0.4 specification (`https://api.mews.com/swagger/connector/swagger.yaml`).

- **Demo environment:** `https://api.mews-demo.com` (public sandbox)
- **Production environment:** `https://api.mews.com`
- **Authentication:** JSON body credentials (`ClientToken`, `AccessToken`, `Client`)
- **Contract:** `LodgingAdapter` (`@otaip/core`) + `runLodgingAdapterTck` conformance suite against sanitized VCR fixtures.

## Usage

```typescript
import { MewsAdapter } from '@otaip/adapter-mews';

const adapter = new MewsAdapter({
  environment: 'demo',
  clientToken: process.env.MEWS_CLIENT_TOKEN!,
  accessToken: process.env.MEWS_ACCESS_TOKEN!,
  client: 'OTAIP/0.7.4',
  serviceId: process.env.MEWS_SERVICE_ID!,
});

const offers = await adapter.searchHotels({
  destination: 'PRG',
  checkIn: '2026-09-15',
  checkOut: '2026-09-17',
  rooms: 1,
  adults: 2,
  currency: 'EUR',
});
```
