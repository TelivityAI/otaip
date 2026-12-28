import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  OPERA_CLOUD_SPEC_VERSION,
  OperaCloudAdapter,
  OperaCloudAuthClient,
  encodeOperaRateKey,
  operaCloudCapabilities,
  validateOperaCloudConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  baseUrl: 'https://ohip.example.oraclecloud.com/',
  clientId: 'ohip-client-id',
  clientSecret: 'ohip-client-secret',
  appKey: 'ohip-app-key',
  enterpriseId: 'ENT1',
  channelCode: 'WEB',
  defaultHotelCode: 'SAND01',
  defaultCurrency: 'USD',
};

describe('OperaCloudAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, strips trailing slashes, and builds x-app-key + enterpriseId headers', () => {
    const validated = validateOperaCloudConfig(CONFIG);
    expect(OPERA_CLOUD_SPEC_VERSION).toBe('26.4.0.0');
    expect(validated.baseUrl).toBe('https://ohip.example.oraclecloud.com');
    const auth = new OperaCloudAuthClient(validated);
    const headers = auth.buildHeaders('tok-1', { includeTracingKey: true });
    expect(headers['Authorization']).toBe('Bearer tok-1');
    expect(headers['x-app-key']).toBe('ohip-app-key');
    expect(headers['enterpriseId']).toBe('ENT1');
    expect(headers['x-channelCode']).toBe('WEB');
    expect(headers['x-hdp-tracing-key']).toBeTruthy();
  });

  it('maps checkRate, getHotelBooking, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new OperaCloudAdapter(CONFIG);

    const rateKey = encodeOperaRateKey({
      hotelCode: 'SAND01',
      bookingCode: 'BAR-KING-01',
      arrivalDate: '2026-09-15',
      departureDate: '2026-09-17',
      adults: 2,
      roomType: 'KING',
      ratePlanCode: 'BAR',
    });
    const checked = await adapter.checkRate({ rateKey });
    expect(checked.available).toBe(true);
    expect(checked.totalPrice).toEqual({ amount: '345.60', currency: 'USD' });

    const booking = await adapter.getHotelBooking('OHIP-CONF-101');
    expect(booking.status).toBe('confirmed');
    expect(booking.pmsConfirmation).toBe('OHIP-CONF-101');

    await expect(
      adapter.bookHotel({
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeOperaRateKey({
      hotelCode: 'SAND01',
      bookingCode: 'BAR-KING-01',
      arrivalDate: '2026-09-15',
      departureDate: '2026-09-17',
      adults: 2,
      roomType: 'KING',
      ratePlanCode: 'BAR',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'opera-cloud',
      createAdapter: () => new OperaCloudAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: operaCloudCapabilities,
      authUrlPattern: /\/oauth\/v1\/tokens/,
      mutationUrlPattern: /\/book\/v1\/hotels\/[^/]+\/reservations/,
      supportsCancel: true,
      bookingId: 'OHIP-CONF-101',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-ohp-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
