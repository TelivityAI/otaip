import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  RateHawkAdapter,
  RATEHAWK_PROD_BASE_URL,
  RATEHAWK_SANDBOX_BASE_URL,
  RATEHAWK_SPEC_VERSION,
  buildRateHawkHeaders,
  buildSerpRequest,
  getRateHawkBaseUrl,
  rateHawkCapabilities,
  validateRateHawkConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  keyId: '1234',
  apiKey: 'test-rh-secret',
  residency: 'US',
  defaultCurrency: 'USD',
};

describe('RateHawkAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, Basic auth header, and region/hotel SERP routing', () => {
    const validated = validateRateHawkConfig(CONFIG);
    expect(RATEHAWK_SPEC_VERSION).toBe('3.0.0');
    expect(getRateHawkBaseUrl(validated)).toBe(RATEHAWK_SANDBOX_BASE_URL);
    expect(
      getRateHawkBaseUrl(validateRateHawkConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(RATEHAWK_PROD_BASE_URL);
    expect(buildRateHawkHeaders(validated)['Authorization']).toBe(
      `Basic ${Buffer.from('1234:test-rh-secret').toString('base64')}`,
    );
    expect(
      buildSerpRequest(
        {
          destination: '2395',
          checkIn: '2026-09-15',
          checkOut: '2026-09-17',
          rooms: 1,
          adults: 2,
        },
        validated,
      ).path,
    ).toBe('/api/b2b/v3/search/serp/region');
    expect(() => validateRateHawkConfig({ ...CONFIG, residency: 'USA' })).toThrow();
  });

  it('maps prebook, order info, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new RateHawkAdapter(CONFIG);

    const pre = await adapter.checkRate({ rateKey: 'h-book-abc123' });
    expect(pre.available).toBe(true);
    expect(pre.rateKey).toBe('p-book-xyz789');

    const order = await adapter.getHotelBooking('556677');
    expect(order.status).toBe('confirmed');
    expect(order.totalPrice).toEqual({ amount: '245.00', currency: 'USD' });

    await expect(
      adapter.bookHotel({
        rateKey: 'p-book-xyz789',
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const report = await runLodgingAdapterTck({
      supplierId: 'ratehawk',
      createAdapter: () => new RateHawkAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: rateHawkCapabilities,
      mutationUrlPattern: /\/hotel\/order\/(booking\/finish|cancel)/,
      supportsCancel: true,
      bookingId: 'TCK-REF-1',
      bookingInput: {
        rateKey: 'p-book-xyz789',
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-rh-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
