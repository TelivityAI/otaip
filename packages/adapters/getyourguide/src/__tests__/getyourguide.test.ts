import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  GYG_PROD_BASE_URL,
  GYG_TEST_BASE_URL,
  GetYourGuideAdapter,
  buildGetYourGuideHeaders,
  encodeGygModalityCode,
  getGetYourGuideBaseUrl,
  getYourGuideCapabilities,
  validateGetYourGuideConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  accessToken: 'gyg-test-token',
  defaultCurrency: 'EUR',
};

describe('GetYourGuideAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, X-ACCESS-TOKEN header, and base URLs', () => {
    const validated = validateGetYourGuideConfig(CONFIG);
    expect(getGetYourGuideBaseUrl(validated)).toBe(GYG_TEST_BASE_URL);
    expect(getGetYourGuideBaseUrl(validateGetYourGuideConfig({ ...CONFIG, environment: 'prod' }))).toBe(
      GYG_PROD_BASE_URL,
    );
    expect(buildGetYourGuideHeaders(validated)['X-ACCESS-TOKEN']).toBe('gyg-test-token');
  });

  it('maps tours, retrieves ticket URL, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new GetYourGuideAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'Paris',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('42001');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '22.50', currency: 'EUR' });

    const booking = await adapter.getActivityBooking('GYG-BK-HASH-1');
    expect(booking.status).toBe('CONFIRMED');
    expect(booking.voucherUrl).toBe('https://cdn.example.com/gyg-ticket-1.pdf');

    await expect(
      adapter.bookActivity({
        activityCode: '42001',
        modalityCode: offers[0]!.modalities[0]!.code,
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'getyourguide',
      createAdapter: () => new GetYourGuideAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: getYourGuideCapabilities,
      mutationUrlPattern: /\/bookings(?:\/|$)/,
      supportsCancel: true,
      bookingId: 'GYG-BK-HASH-1',
      bookingInput: {
        activityCode: '42001',
        modalityCode: encodeGygModalityCode({
          optionId: 42001,
          price: '22.50',
          datetime: '2026-09-15T10:00:00',
        }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-gyg-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
