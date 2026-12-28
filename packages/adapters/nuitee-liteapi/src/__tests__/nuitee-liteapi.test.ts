import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  NUITEE_API_BASE_URL,
  NUITEE_BOOK_BASE_URL,
  NUITEE_SPEC_VERSION,
  NuiteeLiteApiAdapter,
  buildNuiteeHeaders,
  nuiteeLiteApiCapabilities,
  validateNuiteeConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  apiKey: 'sand_test_key_0000',
  guestNationality: 'US',
  defaultCurrency: 'USD',
};

describe('NuiteeLiteApiAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, X-API-Key header, and dual search/book host URLs', () => {
    const validated = validateNuiteeConfig(CONFIG);
    expect(NUITEE_SPEC_VERSION).toBe('3.0.0');
    expect(validated.apiBaseUrl).toBe(NUITEE_API_BASE_URL);
    expect(validated.bookBaseUrl).toBe(NUITEE_BOOK_BASE_URL);
    expect(buildNuiteeHeaders(validated)['X-API-Key']).toBe('sand_test_key_0000');
    expect(() => validateNuiteeConfig({ ...CONFIG, guestNationality: 'USA' })).toThrow();
  });

  it('maps prebook, getHotelBooking, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new NuiteeLiteApiAdapter(CONFIG);

    const pre = await adapter.checkRate({ rateKey: 'off-nuitee-1' });
    expect(pre.available).toBe(true);
    expect(pre.rateKey).toBe('pb-nuitee-777');

    const booking = await adapter.getHotelBooking('BK-NUITEE-501');
    expect(booking.status).toBe('confirmed');
    expect(booking.pmsConfirmation).toBe('HCONF-99');

    await expect(
      adapter.bookHotel({
        rateKey: 'pb-nuitee-777',
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const report = await runLodgingAdapterTck({
      supplierId: 'nuitee-liteapi',
      createAdapter: () => new NuiteeLiteApiAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: nuiteeLiteApiCapabilities,
      mutationUrlPattern: /\/(rates\/book|bookings\/)/,
      supportsCancel: true,
      bookingId: 'BK-NUITEE-501',
      bookingInput: {
        rateKey: 'pb-nuitee-777',
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-nuitee-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
