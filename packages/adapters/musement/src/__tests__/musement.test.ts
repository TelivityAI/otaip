import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  MUSEMENT_PROD_BASE_URL,
  MUSEMENT_SANDBOX_BASE_URL,
  MusementAdapter,
  buildMusementHeaders,
  encodeMusementModalityCode,
  getMusementBaseUrl,
  musementCapabilities,
  parseMusementOrderRef,
  validateMusementConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  applicationKey: 'musement-test-app-key',
  accessToken: 'musement-test-bearer',
  defaultCurrency: 'EUR',
};

describe('MusementAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, X-Musement-* headers, and base URLs', () => {
    const validated = validateMusementConfig(CONFIG);
    expect(getMusementBaseUrl(validated)).toBe(MUSEMENT_SANDBOX_BASE_URL);
    expect(
      getMusementBaseUrl(validateMusementConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(MUSEMENT_PROD_BASE_URL);
    const headers = buildMusementHeaders(validated, true);
    expect(headers['X-Musement-Application']).toBe('musement-test-app-key');
    expect(headers['X-Musement-Version']).toBe('3.5.0');
    expect(headers.Authorization).toBe('Bearer musement-test-bearer');
    expect(parseMusementOrderRef('ord-1::item-2')).toEqual({
      orderUuid: 'ord-1',
      orderItemUuid: 'item-2',
    });
  });

  it('maps activities, retrieves order, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new MusementAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'Rome',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('mus-act-1');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '54.00', currency: 'EUR' });

    const order = await adapter.getActivityBooking('mus-ord-1');
    expect(order.status).toBe('CONFIRMED');

    await expect(
      adapter.bookActivity({
        activityCode: 'mus-act-1',
        modalityCode: encodeMusementModalityCode({ productIdentifier: '4445092627' }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'musement',
      createAdapter: () => new MusementAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: musementCapabilities,
      mutationUrlPattern: /\/orders(?:$|\/[^/]+\/items\/)/,
      supportsCancel: true,
      bookingId: 'mus-ord-1',
      bookingInput: {
        activityCode: 'mus-act-1',
        modalityCode: encodeMusementModalityCode({ productIdentifier: '4445092627' }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-musement-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
