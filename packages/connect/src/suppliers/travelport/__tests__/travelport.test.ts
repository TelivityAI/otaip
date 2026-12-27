import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { createVcrFetch, runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { travelportCapabilities } from '../capabilities.js';
import { TravelportAdapter } from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const TRAVELPORT_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'preprod' as const,
  clientId: 'tp-client',
  clientSecret: 'tp-secret',
  username: 'tp-user',
  password: 'tp-password',
  accessGroup: 'AG-123',
  defaultCurrency: 'USD',
};

describe('TravelportAdapter', () => {
  it('auto-registers in supplier registry', () => {
    expect(listSuppliers()).toContain('travelport');
    const adapter = createAdapter('travelport', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('travelport');
  });

  it('passes OTAIP TCK conformance suite against sanitized VCR fixtures', async () => {
    const report = await runAdapterTck({
      supplierId: 'travelport',
      createAdapter: (opts) => new TravelportAdapter(CONFIG, opts?.resilience),
      fixture: TRAVELPORT_FIXTURE,
      capabilities: travelportCapabilities,
      priceOfferId: 'tp-offer-1',
      bookingId: 'TP8XYZ',
      mutationUrlPattern: /\/air\/(book\/reservation\/reservations|ticket\/tickets)/,
      authUrlPattern: /\/oauth\/oauth20\/token/,
      searchUrlPattern: /\/air\/catalog\/search/,
      supportsTicketing: true,
      supportsCancel: true,
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(9);
  });

  it('maps ticketing and status retrieval accurately', async () => {
    const vcr = createVcrFetch(TRAVELPORT_FIXTURE);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vcr.fetch;
    try {
      const adapter = new TravelportAdapter(CONFIG);
      const status = await adapter.getBookingStatus('TP8XYZ');
      expect(status.status).toBe('held');
      expect(status.pnr).toBe('TP8XYZ');

      const ticketed = await adapter.requestTicketing('TP8XYZ');
      expect(ticketed.status).toBe('ticketed');
      expect(ticketed.ticketNumbers).toEqual(['016-1234567890']);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
