import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  BEDS24_API_BASE_URL,
  Beds24Adapter,
  beds24Capabilities,
  encodeBeds24RateKey,
  getBeds24BaseUrl,
  validateBeds24Config,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  refreshToken: 'sanitized-test-refresh-token',
  defaultPropertyId: 1001,
  defaultCurrency: 'EUR',
};

describe('Beds24Adapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config and resolves base URL', () => {
    const validated = validateBeds24Config(CONFIG);
    expect(getBeds24BaseUrl(validated)).toBe(BEDS24_API_BASE_URL);
    expect(() => validateBeds24Config({ environment: 'sandbox' })).toThrow();
  });

  it('exchanges refreshToken, maps offers, retrieves booking, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new Beds24Adapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: '1001',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'EUR',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '240.50', currency: 'EUR' });

    const booking = await adapter.getHotelBooking('900123');
    expect(booking.status).toBe('confirmed');
    expect(booking.totalPrice).toEqual({ amount: '240.50', currency: 'EUR' });

    await expect(
      adapter.bookHotel({
        rateKey: offers[0]!.rates[0]!.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeBeds24RateKey({
      propertyId: 1001,
      roomId: 322790,
      offerId: 1,
      arrival: '2026-09-15',
      departure: '2026-09-17',
      numAdult: 2,
      numChild: 0,
      price: '240.50',
      currency: 'EUR',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'beds24',
      createAdapter: () => new Beds24Adapter(CONFIG),
      fixture: FIXTURE,
      capabilities: beds24Capabilities,
      authUrlPattern: /\/authentication\/token/,
      mutationUrlPattern: /\/bookings/,
      supportsCancel: true,
      bookingId: '900123',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-b24-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
