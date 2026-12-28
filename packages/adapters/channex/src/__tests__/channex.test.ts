import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  CHANNEX_PROD_BASE_URL,
  CHANNEX_STAGING_BASE_URL,
  ChannexAdapter,
  buildChannexHeaders,
  channexCapabilities,
  encodeChannexRateKey,
  getChannexBaseUrl,
  listStayDates,
  validateChannexConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'channex-test-user-api-key',
  defaultPropertyId: 'prop-uuid-1',
  defaultCurrency: 'USD',
};

describe('ChannexAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, user-api-key header, and staging/prod base URLs', () => {
    const validated = validateChannexConfig(CONFIG);
    expect(getChannexBaseUrl(validated)).toBe(CHANNEX_STAGING_BASE_URL);
    expect(
      getChannexBaseUrl(validateChannexConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(CHANNEX_PROD_BASE_URL);
    expect(buildChannexHeaders(validated)['user-api-key']).toBe('channex-test-user-api-key');
    expect(listStayDates('2026-09-15', '2026-09-17')).toEqual(['2026-09-15', '2026-09-16']);
  });

  it('maps restrictions into stay total, retrieves booking, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new ChannexAdapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: 'prop-uuid-1',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'USD',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '325.50', currency: 'USD' });

    const booking = await adapter.getHotelBooking('chx-bk-uuid-1');
    expect(booking.status).toBe('confirmed');
    expect(booking.totalPrice).toEqual({ amount: '325.50', currency: 'USD' });

    await expect(
      adapter.bookHotel({
        rateKey: offers[0]!.rates[0]!.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeChannexRateKey({
      propertyId: 'prop-uuid-1',
      roomTypeId: 'rt-uuid-1',
      ratePlanId: 'rp-uuid-1',
      arrivalDate: '2026-09-15',
      departureDate: '2026-09-17',
      adults: 2,
      children: 0,
      currency: 'USD',
      days: { '2026-09-15': '150.00', '2026-09-16': '175.50' },
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'channex',
      createAdapter: () => new ChannexAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: channexCapabilities,
      mutationUrlPattern: /\/bookings/,
      supportsCancel: true,
      bookingId: 'chx-bk-uuid-1',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-chx-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
