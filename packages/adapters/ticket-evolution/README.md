# @otaip/adapter-ticket-evolution

OTAIP `EventTicketingAdapter` for the **Ticket Evolution v9 REST API** (`https://victorylive.atlassian.net/wiki/spaces/API`).

- **Sandbox base URL:** `https://api.sandbox.ticketevolution.com/v9`
- **Production base URL:** `https://api.ticketevolution.com/v9`
- **Authentication:** `X-Token` + HMAC-SHA256 Base64 `X-Signature` over `<METHOD> <hostname>/v9<path>?<sorted-query-or-raw-body>` (`?` always present)
- **Contract:** `EventTicketingAdapter` (`@otaip/core`) with `BaseVerticalGuard` (`@otaip/connect`) money-path protection on `createOrder` (`POST /v9/orders`), pre-wire `splits[]` validation, and `runEventTicketingAdapterTck` conformance suite against sanitized VCR fixtures.
- **Channel semantics:** secondary-exchange, final sale (`isFinalSale: true`).

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `TICKET_EVOLUTION_API_TOKEN` | Yes (live/sandbox) | API token sent in `X-Token` |
| `TICKET_EVOLUTION_API_SECRET` | Yes (live/sandbox) | HMAC-SHA256 signing secret (never logged) |
| `TICKET_EVOLUTION_ENV` | No | `sandbox` (default) or `production` |
| `TICKET_EVOLUTION_OFFICE_ID` | No | Optional brokerage office ID |

## Usage

```typescript
import {
  TicketEvolutionAdapter,
  loadTicketEvolutionConfigFromEnv,
} from '@otaip/adapter-ticket-evolution';

const adapter = new TicketEvolutionAdapter(loadTicketEvolutionConfigFromEnv());

const events = await adapter.searchEvents({ city: 'Chicago', dateFrom: '2026-09-15' });
const listings = await adapter.listTicketGroups({ eventId: events[0]!.eventId, quantity: 2 });
```

For offline demos and tests without credentials, use `MockTicketEvolutionAdapter`.
