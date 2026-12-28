import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  CLOUDBEDS_PROD_BASE_URL,
  CLOUDBEDS_STAGE_BASE_URL,
  CloudbedsAdapter,
  buildCloudbedsHeaders,
  cloudbedsCapabilities,
  encodeCloudbedsRateKey,
  getCloudbedsBaseUrl,
  validateCloudbedsConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'cbat_test_key',
  defaultPropertyId: '10042',
  defaultCurrency: 'USD',
};

describe('CloudbedsAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports x-api-key or OAuth2 Bearer auth and resolves stage/prod URLs', () => {
    const validated = validateCloudbedsConfig(CONFIG);
    expect(getCloudbedsBaseUrl(validated)).toBe(CLOUDBEDS_STAGE_BASE_URL);
    expect(
      getCloudbedsBaseUrl(validateCloudbedsConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(CLOUDBEDS_PROD_BASE_URL);
    expect(buildCloudbedsHeaders(validated)['x-api-key']).toBe('cbat_test_key');
    expect(
      buildCloudbedsHeaders(
        validateCloudbedsConfig({ environment: 'sandbox', oauthAccessToken: 'tok-cb' }),
      )['Authorization'],
    ).toBe('Bearer tok-cb');
    expect(() => validateCloudbedsConfig({ environment: 'sandbox' })).toThrow();
  });

  it('maps getRate, getReservation, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new CloudbedsAdapter(CONFIG);

    const rateKey = encodeCloudbedsRateKey({
      propertyId: '10042',
      roomTypeId: 'RT-KING',
      startDate: '2026-09-15',
      endDate: '2026-09-17',
      adults: 2,
      children: 0,
      roomRateId: 'RP-BAR',
    });
    const checked = await adapter.checkRate({ rateKey });
    expect(checked.available).toBe(true);
    expect(checked.totalPrice).toEqual({ amount: '389.00', currency: 'USD' });

    const booking = await adapter.getHotelBooking('CB-RES-888');
    expect(booking.status).toBe('confirmed');
    expect(booking.clientReference).toBe('TCK-REF-1');

    await expect(
      adapter.bookHotel({
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeCloudbedsRateKey({
      propertyId: '10042',
      roomTypeId: 'RT-KING',
      startDate: '2026-09-15',
      endDate: '2026-09-17',
      adults: 2,
      children: 0,
      roomRateId: 'RP-BAR',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'cloudbeds',
      createAdapter: () => new CloudbedsAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: cloudbedsCapabilities,
      mutationUrlPattern: /\/(postReservation|putReservation)/,
      supportsCancel: true,
      bookingId: 'CB-RES-888',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-cbd-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
