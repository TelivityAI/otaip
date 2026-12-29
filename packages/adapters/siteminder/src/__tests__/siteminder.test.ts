import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  SITEMINDER_PREPROD_BASE_URL,
  SiteMinderAdapter,
  buildSiteMinderHeaders,
  encodeSiteMinderRateKey,
  getSiteMinderBaseUrl,
  siteminderCapabilities,
  validateSiteMinderConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiId: 'sanitized-sm-api-id',
  apiKey: 'sanitized-sm-api-key',
  defaultLatitude: -33.8688,
  defaultLongitude: 151.2093,
};

describe('SiteMinderAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, requires explicit prod baseUrl, and builds x-sm-* headers', () => {
    const validated = validateSiteMinderConfig(CONFIG);
    expect(getSiteMinderBaseUrl(validated)).toBe(SITEMINDER_PREPROD_BASE_URL);
    const headers = buildSiteMinderHeaders(validated);
    expect(headers['x-sm-api-id']).toBe('sanitized-sm-api-id');
    expect(headers['x-sm-api-key']).toBe('sanitized-sm-api-key');
    expect(() =>
      validateSiteMinderConfig({ ...CONFIG, environment: 'prod' }),
    ).toThrow();
  });

  it('searches properties, creates pending reservation without PAN, modifies, retrieves, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new SiteMinderAdapter(CONFIG);

    const offers = await adapter.searchHotels({
      destination: '-33.8688,151.2093',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'AUD',
    });
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '450.25', currency: 'AUD' });
    expect(offers[0]?.rates[0]?.mealPlan).toBe('BB');

    const booking = await adapter.getHotelBooking('SM-BK-1');
    expect(booking.status).toBe('confirmed');

    const modified = await adapter.modifyHotelBooking({
      bookingReference: 'SM-BK-1',
      guests: [{ firstName: 'Alex', lastName: 'Updated', email: 'updated@example.com' }],
      idempotencyKey: 'sm-mod-1',
    });
    expect(modified.status).toBe('modified');

    await expect(
      adapter.bookHotel({
        rateKey: offers[0]!.rates[0]!.rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeSiteMinderRateKey({
      propertyUuid: 'prop-sm-uuid-1',
      roomRateUuid: 'rr-sm-uuid-1',
      checkin: '2026-09-15',
      checkout: '2026-09-17',
      adults: 2,
      children: 0,
      currency: 'AUD',
      totalPrice: '450.25',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'siteminder',
      createAdapter: () => new SiteMinderAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: siteminderCapabilities,
      mutationUrlPattern: /\/reservations/,
      supportsCancel: true,
      bookingId: 'SM-BK-1',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-sm-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
