import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  FAREHARBOR_DEMO_BASE_URL,
  FAREHARBOR_PROD_BASE_URL,
  FareHarborAdapter,
  buildFareHarborHeaders,
  encodeFareHarborModalityCode,
  fareHarborCapabilities,
  getFareHarborBaseUrl,
  parseFareHarborBookingRef,
  validateFareHarborConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'demo' as const,
  apiAppKey: 'fh-test-app-key',
  apiUserKey: 'fh-test-user-key',
  defaultCompanyShortname: 'aloha-tours',
  defaultCurrency: 'USD',
};

describe('FareHarborAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, auth headers, and base URLs', () => {
    const validated = validateFareHarborConfig(CONFIG);
    expect(getFareHarborBaseUrl(validated)).toBe(FAREHARBOR_DEMO_BASE_URL);
    expect(
      getFareHarborBaseUrl(validateFareHarborConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(FAREHARBOR_PROD_BASE_URL);
    const headers = buildFareHarborHeaders(validated, true);
    expect(headers['X-FareHarbor-API-App']).toBe('fh-test-app-key');
    expect(headers['X-FareHarbor-API-User']).toBe('fh-test-user-key');
    expect(parseFareHarborBookingRef('aloha-tours::fh-uuid-1')).toEqual({
      companyShortname: 'aloha-tours',
      bookingUuid: 'fh-uuid-1',
    });
  });

  it('maps items, retrieves booking, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new FareHarborAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'aloha-tours',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('aloha-tours::101');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '215.50', currency: 'USD' });

    const booking = await adapter.getActivityBooking('aloha-tours::fh-uuid-1');
    expect(booking.status).toBe('CONFIRMED');

    await expect(
      adapter.bookActivity({
        activityCode: 'aloha-tours::101',
        modalityCode: encodeFareHarborModalityCode({
          companyShortname: 'aloha-tours',
          availabilityPk: 202,
          customerTypeRatePk: 978,
        }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'fareharbor',
      createAdapter: () => new FareHarborAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: fareHarborCapabilities,
      mutationUrlPattern: /\/bookings\/(?:[^/]+\/)?$/,
      mutationMethod: 'POST',
      cancelMethod: 'DELETE',
      supportsCancel: true,
      bookingId: 'aloha-tours::fh-uuid-1',
      bookingInput: {
        activityCode: 'aloha-tours::101',
        modalityCode: encodeFareHarborModalityCode({
          companyShortname: 'aloha-tours',
          availabilityPk: 202,
          customerTypeRatePk: 978,
        }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-fareharbor-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
