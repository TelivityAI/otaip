/**
 * Opt-in read-only Ticket Evolution v9 sandbox integration test.
 *
 * Skips automatically when `TICKET_EVOLUTION_API_TOKEN` or
 * `TICKET_EVOLUTION_API_SECRET` is unset. Never places orders.
 */

import { describe, expect, it } from 'vitest';
import {
  loadTicketEvolutionConfigFromEnv,
  TicketEvolutionAdapter,
} from '../index.js';

const hasSandboxCredentials =
  Boolean(process.env['TICKET_EVOLUTION_API_TOKEN']) &&
  Boolean(process.env['TICKET_EVOLUTION_API_SECRET']);

describe.skipIf(!hasSandboxCredentials)('TicketEvolutionAdapter — live sandbox (read-only)', () => {
  it('verifies healthCheck, searchEvents, and listTicketGroups against sandbox', async () => {
    const config = loadTicketEvolutionConfigFromEnv();
    expect(config.environment).toBe('sandbox');

    const adapter = new TicketEvolutionAdapter(config);

    const health = await adapter.healthCheck();
    expect(health.healthy).toBe(true);

    const events = await adapter.searchEvents({ limit: 5 });
    expect(Array.isArray(events)).toBe(true);

    const firstEvent = events[0];
    if (firstEvent) {
      const listings = await adapter.listTicketGroups({ eventId: firstEvent.eventId });
      expect(Array.isArray(listings)).toBe(true);
    }
  });
});
