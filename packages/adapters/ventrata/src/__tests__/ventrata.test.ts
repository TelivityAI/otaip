import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  VENTRATA_PROD_BASE_URL,
  VentrataAdapter,
  encodeOctoModalityCode,
  validateVentrataConfig,
  ventrataCapabilities,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  apiKey: 'ventrata-test-bearer',
  octoEnv: 'test' as const,
  capabilities: ['octo/pricing', 'octo/content'],
  partnerKey: 'ventrata-test-partner',
  defaultCurrency: 'GBP',
};

describe('VentrataAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config and defaults to Ventrata OCTO production base URL', () => {
    const validated = validateVentrataConfig(CONFIG);
    expect(validated.baseUrl).toBe(VENTRATA_PROD_BASE_URL);
    expect(validated.octoEnv).toBe('test');
    expect(() => validateVentrataConfig({ apiKey: '   ' })).toThrow();
  });

  it('sends Bearer, Octo-Capabilities, Octo-Env, and Ventrata-Partner-Key headers', async () => {
    const capturedHeaders: Record<string, string>[] = [];
    const fetchSpy = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedHeaders.push((init?.headers ?? {}) as Record<string, string>);
      return new Response(JSON.stringify({ id: 'sup-1', name: 'Demo' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchSpy);

    const adapter = new VentrataAdapter(CONFIG);
    expect(adapter.supplierId).toBe('ventrata');
    expect(adapter.supplierName).toBe('Ventrata');
    const health = await adapter.healthCheck();
    expect(health.healthy).toBe(true);
    expect(capturedHeaders[0]?.['Authorization']).toBe('Bearer ventrata-test-bearer');
    expect(capturedHeaders[0]?.['Octo-Capabilities']).toBe('octo/pricing, octo/content');
    expect(capturedHeaders[0]?.['Octo-Env']).toBe('test');
    expect(capturedHeaders[0]?.['Ventrata-Partner-Key']).toBe('ventrata-test-partner');
  });

  it('always sends Octo-Capabilities even when empty', async () => {
    const capturedHeaders: Record<string, string>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        capturedHeaders.push((init?.headers ?? {}) as Record<string, string>);
        return new Response(JSON.stringify({ id: 'sup-1', name: 'Demo' }), { status: 200 });
      }),
    );

    const adapter = new VentrataAdapter({ apiKey: 'ventrata-test-bearer', capabilities: [] });
    await adapter.healthCheck();
    expect(capturedHeaders[0]?.['Octo-Capabilities']).toBe('');
  });

  it('requires idempotencyKey and maps products from VCR fixture', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new VentrataAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'London',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('ven-prod-1');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '39.00', currency: 'GBP' });

    await expect(
      adapter.bookActivity({
        activityCode: 'ven-prod-1',
        modalityCode: encodeOctoModalityCode({
          optionId: 'ven-opt-1',
          defaultUnitId: 'ven-unit-adult',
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
      supplierId: 'ventrata',
      createAdapter: () => new VentrataAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: ventrataCapabilities,
      mutationUrlPattern: /\/bookings(?:\/[^/]+\/cancel)?$/,
      supportsCancel: true,
      bookingId: '00000000-0000-4000-8000-000000000001',
      bookingInput: {
        activityCode: 'ven-prod-1',
        modalityCode: encodeOctoModalityCode({
          optionId: 'ven-opt-1',
          defaultUnitId: 'ven-unit-adult',
        }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-ventrata-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
