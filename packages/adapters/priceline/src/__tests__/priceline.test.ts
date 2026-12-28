import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  PRICELINE_PROD_HOST,
  PRICELINE_SANDBOX_HOST,
  PricelineAdapter,
  getPricelineBaseHost,
  pricelineCapabilities,
  validatePricelineConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'sanitized-ppn-api-key',
  refId: '9999',
  defaultCurrency: 'USD',
};

describe('PricelineAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config and resolves sandbox/prod hosts', () => {
    const validated = validatePricelineConfig(CONFIG);
    expect(getPricelineBaseHost(validated)).toBe(PRICELINE_SANDBOX_HOST);
    expect(
      getPricelineBaseHost(validatePricelineConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(PRICELINE_PROD_HOST);
    expect(() => validatePricelineConfig({ ...CONFIG, apiKey: '' })).toThrow();
  });

  it('supports hotel lifecycle plus verified multi-vertical Air/Car/Insurance/Content calls without leaking api_key in errors', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new PricelineAdapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: 'NYC',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'USD',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '310.25', currency: 'USD' });
    expect(offers[0]?.rates[0]?.refundable).toBe(true);

    const contract = await adapter.checkRate({ rateKey: offers[0]!.rates[0]!.rateKey });
    expect(contract.available).toBe(true);

    const booking = await adapter.getHotelBooking('TCK-REF-1');
    expect(booking.status).toBe('confirmed');

    await expect(
      adapter.bookHotel({
        rateKey: offers[0]!.rates[0]!.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);

    const flights = await adapter.searchFlightsRoundTrip({
      adults: 1,
      departureDates: ['2026-09-15', '2026-09-20'],
      originAirportCode: 'JFK',
      destinationAirportCode: 'LAX',
    });
    expect(flights['getAirFlightRoundTrip']?.results?.result?.itinerary_count).toBe(1);

    const cars = await adapter.searchCars({
      pickupDate: '2026-09-15',
      dropoffDate: '2026-09-18',
      pickupAirportCode: 'LAX',
    });
    expect(cars['getCarResultsRequest']?.results?.car_companies?.[0]?.code).toBe('AV');

    const ins = await adapter.quoteInsurance({ products: 'HOTEL', adults: 2 });
    expect(ins['getInsuranceQuote']?.results?.quotes?.[0]?.provider).toBe('PROTECTION');

    const countries = await adapter.downloadHotelCountries(1);
    expect(
      countries['getSharedBOF2.Downloads.Hotel.Countries']?.results?.countries?.[0]
        ?.country_code_ppn,
    ).toBe('US');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Unauthorized', { status: 401 })),
    );
    await expect(adapter.downloadHotelCountries(1)).rejects.not.toThrow(/sanitized-ppn-api-key/);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const report = await runLodgingAdapterTck({
      supplierId: 'priceline',
      createAdapter: () => new PricelineAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: pricelineCapabilities,
      mutationUrlPattern: /\/api\/hotel\/getExpress\.(Book|Cancel)/,
      supportsCancel: true,
      bookingId: 'sanitized-cancel-bundle',
      bookingInput: {
        rateKey: 'sanitized-hotel-bundle-1',
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-ppn-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
