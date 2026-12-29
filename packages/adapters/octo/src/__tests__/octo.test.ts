import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  OctoAdapter,
  buildOctoHeaders,
  deriveOctoBookingUuid,
  encodeOctoModalityCode,
  formatOctoMinorUnits,
  octoCapabilities,
  stripTrailingSlashes,
  validateOctoConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  baseUrl: 'https://octo.example.com/octo/',
  apiKey: 'octo-test-token',
  octoEnv: 'test' as const,
  defaultCurrency: 'EUR',
};

describe('OctoAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, Bearer + Octo-Capabilities headers, and minor-unit conversion', () => {
    const validated = validateOctoConfig(CONFIG);
    expect(validated.baseUrl).toBe('https://octo.example.com/octo');
    expect(stripTrailingSlashes('https://x.test///')).toBe('https://x.test');
    const headers = buildOctoHeaders(validated, true);
    expect(headers.Authorization).toBe('Bearer octo-test-token');
    expect(headers['Octo-Capabilities']).toBe('octo/pricing, octo/content');
    expect(headers['Octo-Env']).toBe('test');
    expect(formatOctoMinorUnits(4900, 'eur', 2)).toEqual({ amount: '49.00', currency: 'EUR' });
    expect(formatOctoMinorUnits(1500, 'jpy', 0)).toEqual({ amount: '1500', currency: 'JPY' });
    expect(deriveOctoBookingUuid('k-1')).toBe(deriveOctoBookingUuid('k-1'));
    expect(deriveOctoBookingUuid('k-1')).not.toBe(deriveOctoBookingUuid('k-2'));
  });

  it('maps products and availability pricing, retrieves voucher URL, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new OctoAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'Paris',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('prod-par-1');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '49.00', currency: 'EUR' });
    expect(offers[0]?.modalities[0]?.childPrice).toEqual({ amount: '27.00', currency: 'EUR' });

    const retrieved = await adapter.getActivityBooking('11111111-2222-5333-a444-555555555555');
    expect(retrieved.status).toBe('CONFIRMED');
    expect(retrieved.voucherUrl).toBe('https://cdn.example.com/vouchers/octo-bk-1.pdf');

    await expect(
      adapter.bookActivity({
        activityCode: 'prod-par-1',
        modalityCode: offers[0]!.modalities[0]!.code,
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const modalityCode = encodeOctoModalityCode({
      optionId: 'opt-std',
      availabilityId: '2026-09-15T10:00:00+02:00',
      defaultUnitId: 'adult',
      childUnitId: 'child',
    });
    const report = await runActivityAdapterTck({
      supplierId: 'octo',
      createAdapter: () => new OctoAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: octoCapabilities,
      mutationUrlPattern: /\/bookings(?:\/[^/]+\/cancel)?$/,
      supportsCancel: true,
      bookingId: '11111111-2222-5333-a444-555555555555',
      bookingInput: {
        activityCode: 'prod-par-1',
        modalityCode,
        date: '2026-09-15',
        paxes: [{ age: 30 }, { age: 10 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-octo-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
