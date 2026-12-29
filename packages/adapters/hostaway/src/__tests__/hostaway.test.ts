import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  HOSTAWAY_API_BASE_URL,
  HostawayAdapter,
  encodeHostawayRateKey,
  fromHostawayBool,
  getHostawayBaseUrl,
  hostawayCapabilities,
  toHostawayBool,
  validateHostawayConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  clientId: '10450',
  clientSecret: 'sanitized-hostaway-secret',
  defaultCurrency: 'USD',
};

describe('HostawayAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, rejects invalid channelId, and handles 0/1 boolean encoding', () => {
    const validated = validateHostawayConfig(CONFIG);
    expect(getHostawayBaseUrl(validated)).toBe(HOSTAWAY_API_BASE_URL);
    expect(validated.channelId).toBe(2000);
    expect(() =>
      validateHostawayConfig({ ...CONFIG, channelId: 2017 as 2000 }),
    ).toThrow();
    expect(toHostawayBool(true)).toBe(1);
    expect(toHostawayBool(false)).toBe(0);
    expect(fromHostawayBool(1)).toBe(true);
    expect(fromHostawayBool(0)).toBe(false);
    expect(fromHostawayBool(undefined)).toBe(false);
  });

  it('searches listings, checks v2 priceDetails, retrieves reservation, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new HostawayAdapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: 'New York',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'USD',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '360.50', currency: 'USD' });

    const checked = await adapter.checkRate({
      rateKey: offers[0]!.rates[0]!.rateKey,
      currency: 'USD',
    });
    expect(checked.priceChanged).toBe(true);
    expect(checked.totalPrice).toEqual({ amount: '410.50', currency: 'USD' });

    const booking = await adapter.getHotelBooking('755143');
    expect(booking.status).toBe('confirmed');

    await expect(
      adapter.bookHotel({
        rateKey: offers[0]!.rates[0]!.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeHostawayRateKey({
      listingId: 40160,
      arrivalDate: '2026-09-15',
      departureDate: '2026-09-17',
      adults: 2,
      children: 0,
      price: '360.50',
      currency: 'USD',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'hostaway',
      createAdapter: () => new HostawayAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: hostawayCapabilities,
      authUrlPattern: /\/accessTokens/,
      mutationUrlPattern: /\/reservations/,
      supportsCancel: true,
      bookingId: '755143',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-hwy-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
