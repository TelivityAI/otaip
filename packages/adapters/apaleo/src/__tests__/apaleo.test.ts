import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  APALEO_API_BASE_URL,
  APALEO_TOKEN_URL,
  ApaleoAdapter,
  apaleoCapabilities,
  encodeApaleoRateKey,
  getApaleoBaseUrl,
  validateApaleoConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  clientId: 'apaleo-test-client-id',
  clientSecret: 'apaleo-test-client-secret',
  defaultPropertyId: 'MUC',
};

describe('ApaleoAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config and resolves API and token URLs', () => {
    const validated = validateApaleoConfig(CONFIG);
    expect(getApaleoBaseUrl(validated)).toBe(APALEO_API_BASE_URL);
    expect(validated.tokenUrl).toBe(APALEO_TOKEN_URL);
    expect(() => validateApaleoConfig({ environment: 'sandbox' })).toThrow();
  });

  it('searches offers, books with OAuth2 + Idempotency-Key, retrieves, cancels, and enforces guard', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new ApaleoAdapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: 'MUC',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'EUR',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '320.50', currency: 'EUR' });
    expect(offers[0]?.rates[0]?.refundable).toBe(true);

    const booking = await adapter.getHotelBooking('APLBK-1-1');
    expect(booking.status).toBe('confirmed');
    expect(booking.pmsConfirmation).toBe('APLBK-1');
    expect(booking.totalPrice).toEqual({ amount: '320.50', currency: 'EUR' });

    await expect(
      adapter.bookHotel({
        rateKey: offers[0]!.rates[0]!.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);

    const cancelled = await adapter.cancelHotelBooking('APLBK-1-1', 'apaleo-cancel-1');
    expect(cancelled.status).toBe('cancelled');
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeApaleoRateKey({
      propertyId: 'MUC',
      arrival: '2026-09-15T15:00:00+02:00',
      departure: '2026-09-17T12:00:00+02:00',
      adults: 2,
      slices: [
        { ratePlanId: 'MUC-BAR', amount: '160.25', currency: 'EUR' },
        { ratePlanId: 'MUC-BAR', amount: '160.25', currency: 'EUR' },
      ],
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'apaleo',
      createAdapter: () => new ApaleoAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: apaleoCapabilities,
      authUrlPattern: /\/connect\/token/,
      mutationUrlPattern: /\/booking\/v1\/(bookings|reservation-actions)/,
      supportsCancel: true,
      bookingId: 'APLBK-1-1',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-apl-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
