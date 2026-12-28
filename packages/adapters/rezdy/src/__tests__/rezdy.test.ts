import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  REZDY_PROD_BASE_URL,
  REZDY_STAGING_BASE_URL,
  RezdyAdapter,
  buildRezdyUrl,
  encodeRezdyModalityCode,
  getRezdyBaseUrl,
  rezdyCapabilities,
  validateRezdyConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'staging' as const,
  apiKey: 'rezdy-test-api-key',
  defaultCurrency: 'AUD',
};

describe('RezdyAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, base URLs, and apiKey query param builder', () => {
    const validated = validateRezdyConfig(CONFIG);
    expect(getRezdyBaseUrl(validated)).toBe(REZDY_STAGING_BASE_URL);
    expect(
      getRezdyBaseUrl(validateRezdyConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(REZDY_PROD_BASE_URL);
    expect(buildRezdyUrl(REZDY_STAGING_BASE_URL, '/categories', validated)).toContain(
      'apiKey=rezdy-test-api-key',
    );
  });

  it('maps marketplace products, retrieves booking, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new RezdyAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'Sydney',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('PRZ001');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '89.50', currency: 'AUD' });

    const booking = await adapter.getActivityBooking('RYK4EM1');
    expect(booking.status).toBe('CONFIRMED');

    await expect(
      adapter.bookActivity({
        activityCode: 'PRZ001',
        modalityCode: encodeRezdyModalityCode({ optionLabel: 'Adult' }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'rezdy',
      createAdapter: () => new RezdyAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: rezdyCapabilities,
      mutationUrlPattern: /\/bookings(?:\/[^/?]+)?(?:\?|$)/,
      mutationMethod: 'POST',
      cancelMethod: 'DELETE',
      supportsCancel: true,
      bookingId: 'RYK4EM1',
      bookingInput: {
        activityCode: 'PRZ001',
        modalityCode: encodeRezdyModalityCode({ optionLabel: 'Adult' }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-rezdy-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
