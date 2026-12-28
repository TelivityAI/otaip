import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  BookingDemandAdapter,
  BOOKING_DEMAND_PROD_BASE_URL,
  BOOKING_DEMAND_SANDBOX_BASE_URL,
  BOOKING_DEMAND_SPEC_VERSION,
  bookingDemandCapabilities,
  buildBookingDemandHeaders,
  encodeBookingDemandRateKey,
  getBookingDemandBaseUrl,
  validateBookingDemandConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  bearerToken: 'test-bearer-token',
  affiliateId: 123456,
  bookerCountry: 'US',
  defaultCurrency: 'EUR',
};

describe('BookingDemandAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('targets v3.3 and validates numeric affiliateId and Bearer headers', () => {
    const validated = validateBookingDemandConfig(CONFIG);
    expect(BOOKING_DEMAND_SPEC_VERSION).toBe('3.3');
    expect(getBookingDemandBaseUrl(validated)).toBe(BOOKING_DEMAND_SANDBOX_BASE_URL);
    expect(
      getBookingDemandBaseUrl(validateBookingDemandConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(BOOKING_DEMAND_PROD_BASE_URL);
    expect(buildBookingDemandHeaders(validated)).toEqual({
      Authorization: 'Bearer test-bearer-token',
      'X-Affiliate-Id': '123456',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
    expect(() => validateBookingDemandConfig({ ...CONFIG, affiliateId: 'abc' })).toThrow();
  });

  it('maps search, preview, order details, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new BookingDemandAdapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: '-2140479',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'EUR',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '310.25', currency: 'EUR' });

    const preview = await adapter.checkRate({ rateKey: offers[0]!.rates[0]!.rateKey });
    expect(preview.available).toBe(true);
    expect(preview.rateKey).toContain('tok-bkd-123');

    const detail = await adapter.getHotelBooking('ORD-BKD-555');
    expect(detail.status).toBe('confirmed');
    expect(detail.crsConfirmation).toBe('RES-999');

    await expect(
      adapter.bookHotel({
        rateKey: preview.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeBookingDemandRateKey({
      accommodationId: 98765,
      productId: 'prod-101',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      adults: 2,
      orderToken: 'tok-bkd-123',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'booking-demand',
      createAdapter: () => new BookingDemandAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: bookingDemandCapabilities,
      mutationUrlPattern: /\/orders\/(create|cancel)/,
      supportsCancel: true,
      bookingId: 'ORD-BKD-555',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-bkd-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
