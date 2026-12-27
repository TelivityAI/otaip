import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createVcrFetch, runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { buildPkfareAuthHeaders } from '../auth.js';
import { pkfareCapabilities } from '../capabilities.js';
import { PkfareAdapter } from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const PKFARE_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  partnerId: 'pk-partner-1',
  partnerKey: 'pk-secret-key',
  defaultCurrency: 'USD',
};

describe('PkfareAdapter', () => {
  it('declares conservative aggregator capabilities and signs requests deterministically', () => {
    expect(pkfareCapabilities.channelId).toBe('pkfare');
    expect(pkfareCapabilities.channelType).toBe('aggregator');
    expect(pkfareCapabilities.supportsNdcLevel).toBeUndefined();

    const h1 = buildPkfareAuthHeaders(CONFIG, '{"a":1}', '2026-12-27T00:00:00Z');
    const h2 = buildPkfareAuthHeaders(CONFIG, '{"a":1}', '2026-12-27T00:00:00Z');
    expect(h1['X-Signature']).toBe(h2['X-Signature']);
    expect(h1['X-Partner-Id']).toBe('pk-partner-1');
  });

  it('supports ticketing and order detail retrieval via VCR fixtures', async () => {
    const vcr = createVcrFetch(PKFARE_FIXTURE);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vcr.fetch;
    try {
      const adapter = new PkfareAdapter(CONFIG);
      const ticketed = await adapter.requestTicketing('PK-ORD-2001');
      expect(ticketed.status).toBe('ticketed');
      expect(ticketed.ticketNumbers).toEqual(['618-9876543210']);

      const status = await adapter.getBookingStatus('PK-ORD-2001');
      expect(status.bookingId).toBe('PK-ORD-2001');
      expect(status.airlinePnr).toBe('SQ1234');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('passes all 9 applicable OTAIP TCK checks (1 skipped: OrderOperations)', async () => {
    const report = await runAdapterTck({
      supplierId: 'pkfare',
      createAdapter: (opts) => new PkfareAdapter(CONFIG, opts?.resilience),
      fixture: PKFARE_FIXTURE,
      capabilities: pkfareCapabilities,
      priceOfferId: 'pk-sol-1',
      bookingId: 'PK-ORD-2001',
      mutationUrlPattern: /\/(preciseBooking_V2|ticketing|cancel)$/,
      searchUrlPattern: /\/shoppingV2$/,
      supportsTicketing: true,
      supportsCancel: true,
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(9);
    expect(report.skipped).toBe(1);
  });
});
