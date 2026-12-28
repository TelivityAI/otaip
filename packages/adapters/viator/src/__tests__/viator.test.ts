import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  VIATOR_ACCEPT_HEADER,
  VIATOR_PROD_BASE_URL,
  VIATOR_SANDBOX_BASE_URL,
  ViatorAdapter,
  buildViatorHeaders,
  buildViatorPaxMix,
  encodeViatorModalityCode,
  getViatorBaseUrl,
  validateViatorConfig,
  viatorCapabilities,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'viator-test-exp-key',
  defaultCurrency: 'USD',
  defaultContactEmail: 'guest@example.com',
  defaultContactPhone: '+15550100',
};

describe('ViatorAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, exp-api-key header, versioned Accept, and paxMix builder', () => {
    const validated = validateViatorConfig(CONFIG);
    expect(getViatorBaseUrl(validated)).toBe(VIATOR_SANDBOX_BASE_URL);
    expect(getViatorBaseUrl(validateViatorConfig({ ...CONFIG, environment: 'prod' }))).toBe(
      VIATOR_PROD_BASE_URL,
    );
    const headers = buildViatorHeaders(validated, true);
    expect(headers['exp-api-key']).toBe('viator-test-exp-key');
    expect(headers.Accept).toBe(VIATOR_ACCEPT_HEADER);
    expect(headers['Content-Type']).toBe(VIATOR_ACCEPT_HEADER);
    expect(buildViatorPaxMix([{ age: 30 }, { age: 12 }, { age: 2 }])).toEqual([
      { ageBand: 'ADULT', numberOfTravelers: 1 },
      { ageBand: 'CHILD', numberOfTravelers: 1 },
      { ageBand: 'INFANT', numberOfTravelers: 1 },
    ]);
  });

  it('maps search results, booking status voucher URL, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new ViatorAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: '479',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('5010SYDNEY');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '89.50', currency: 'USD' });
    expect(offers[0]?.cancellationPolicy).toBe('NOR');

    const status = await adapter.getActivityBooking('BR-987654321');
    expect(status.status).toBe('CONFIRMED');
    expect(status.voucherUrl).toBe('https://cdn.example.com/viator-voucher-987654321.pdf');

    await expect(
      adapter.bookActivity({
        activityCode: '5010SYDNEY',
        modalityCode: encodeViatorModalityCode({ productOptionCode: 'DEFAULT' }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'viator',
      createAdapter: () => new ViatorAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: viatorCapabilities,
      mutationUrlPattern: /\/bookings\/(?:book|[^/]+\/cancel)/,
      supportsCancel: true,
      bookingId: 'BR-987654321',
      bookingInput: {
        activityCode: '5010SYDNEY',
        modalityCode: encodeViatorModalityCode({ productOptionCode: 'DEFAULT' }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-viator-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
