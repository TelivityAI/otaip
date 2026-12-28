import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  TIQETS_PROD_BASE_URL,
  TIQETS_TEST_BASE_URL,
  TiqetsAdapter,
  buildTiqetsHeaders,
  encodeTiqetsModalityCode,
  getTiqetsBaseUrl,
  tiqetsCapabilities,
  validateTiqetsConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'tiqets-test-key',
  defaultCurrency: 'EUR',
};

describe('TiqetsAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, Token auth header, and post-Feb-2026 test host', () => {
    const validated = validateTiqetsConfig(CONFIG);
    expect(getTiqetsBaseUrl(validated)).toBe(TIQETS_TEST_BASE_URL);
    expect(getTiqetsBaseUrl(validateTiqetsConfig({ ...CONFIG, environment: 'prod' }))).toBe(
      TIQETS_PROD_BASE_URL,
    );
    expect(buildTiqetsHeaders(validated).Authorization).toBe('Token tiqets-test-key');
  });

  it('maps products, retrieves tickets PDF URL, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new TiqetsAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'Paris',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('974157');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '18.00', currency: 'EUR' });

    const booking = await adapter.getActivityBooking('TQ-ORD-1001');
    expect(booking.status).toBe('CONFIRMED');
    expect(booking.voucherUrl).toBe('https://cdn.example.com/tiqets-tickets-1001.pdf');

    await expect(
      adapter.bookActivity({
        activityCode: '974157',
        modalityCode: encodeTiqetsModalityCode({ adultVariantId: 1 }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'tiqets',
      createAdapter: () => new TiqetsAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: tiqetsCapabilities,
      // POST /orders (create), PUT /orders/{id} (confirm step 2), DELETE /orders/{id} (cancel).
      mutationUrlPattern: /\/orders(?:\?|$|\/)/,
      mutationMethod: 'POST',
      cancelMethod: 'DELETE',
      supportsCancel: true,
      bookingId: 'TQ-ORD-1001',
      bookingInput: {
        activityCode: '974157',
        modalityCode: encodeTiqetsModalityCode({ adultVariantId: 1 }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-tiqets-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
