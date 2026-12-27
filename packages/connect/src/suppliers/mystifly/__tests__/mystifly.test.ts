import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createVcrFetch, runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { mystiflyCapabilities } from '../capabilities.js';
import { MystiflyAdapter } from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const MYSTIFLY_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  accountNumber: 'MF-ACC-1',
  userName: 'mf-user',
  password: 'mf-password',
  defaultCurrency: 'USD',
};

describe('MystiflyAdapter', () => {
  it('declares conservative aggregator capabilities without invented NDC level', () => {
    expect(mystiflyCapabilities.channelId).toBe('mystifly');
    expect(mystiflyCapabilities.channelType).toBe('aggregator');
    expect(mystiflyCapabilities.supportsNdcLevel).toBeUndefined();
  });

  it('supports ticketing and trip status retrieval via VCR fixtures', async () => {
    const vcr = createVcrFetch(MYSTIFLY_FIXTURE);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vcr.fetch;
    try {
      const adapter = new MystiflyAdapter(CONFIG);
      const ticketed = await adapter.requestTicketing('MF-BK-1001');
      expect(ticketed.status).toBe('ticketed');
      expect(ticketed.ticketNumbers).toEqual(['125-1234567890']);

      const status = await adapter.getBookingStatus('MF-BK-1001');
      expect(status.bookingId).toBe('MF-BK-1001');
      expect(status.airlinePnr).toBe('ABC123');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('passes all 9 applicable OTAIP TCK checks (1 skipped: OrderOperations)', async () => {
    const report = await runAdapterTck({
      supplierId: 'mystifly',
      createAdapter: (opts) => new MystiflyAdapter(CONFIG, opts?.resilience),
      fixture: MYSTIFLY_FIXTURE,
      capabilities: mystiflyCapabilities,
      priceOfferId: 'mf-offer-1',
      bookingId: 'MF-BK-1001',
      mutationUrlPattern: /\/v1\/(Book|OrderTicket|Cancel)\/Flight/,
      authUrlPattern: /\/v1\/Auth\/SessionCreate/,
      searchUrlPattern: /\/v1\/Search\/Flight/,
      supportsTicketing: true,
      supportsCancel: true,
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(9);
    expect(report.skipped).toBe(1);
  });
});
