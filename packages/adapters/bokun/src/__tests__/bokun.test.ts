import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runActivityAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  BOKUN_PROD_BASE_URL,
  BOKUN_TEST_BASE_URL,
  BokunAdapter,
  bokunCapabilities,
  buildBokunHeaders,
  encodeBokunModalityCode,
  getBokunBaseUrl,
  signBokunRequest,
  validateBokunConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  accessKey: 'bokun-test-access',
  secretKey: 'bokun-test-secret',
  defaultCurrency: 'USD',
};

describe('BokunAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config, HMAC-SHA1 signature headers, and base URLs', () => {
    const validated = validateBokunConfig(CONFIG);
    expect(getBokunBaseUrl(validated)).toBe(BOKUN_TEST_BASE_URL);
    expect(getBokunBaseUrl(validateBokunConfig({ ...CONFIG, environment: 'prod' }))).toBe(
      BOKUN_PROD_BASE_URL,
    );
    const fixedDate = new Date('2026-09-15T10:00:00.000Z');
    const headers = buildBokunHeaders(validated, 'POST', '/activity.json/search', true, fixedDate);
    expect(headers['X-Bokun-AccessKey']).toBe('bokun-test-access');
    expect(headers['X-Bokun-Date']).toBe('2026-09-15 10:00:00');
    expect(headers['X-Bokun-Signature']).toBe(
      signBokunRequest(
        'bokun-test-secret',
        '2026-09-15 10:00:00',
        'bokun-test-access',
        'POST',
        '/activity.json/search',
      ),
    );
  });

  it('maps search and availability, retrieves booking, and requires idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new BokunAdapter(CONFIG);

    const offers = await adapter.searchActivities({
      destination: 'Reykjavik',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2 },
    });
    expect(offers[0]?.activityCode).toBe('55100');
    expect(offers[0]?.modalities[0]?.price).toEqual({ amount: '119.00', currency: 'USD' });

    const booking = await adapter.getActivityBooking('BOK-123456');
    expect(booking.status).toBe('CONFIRMED');

    await expect(
      adapter.bookActivity({
        activityCode: '55100',
        modalityCode: encodeBokunModalityCode({ startTimeId: 101, rateId: 201 }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runActivityAdapterTck conformance suite', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'bokun',
      createAdapter: () => new BokunAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: bokunCapabilities,
      mutationUrlPattern: /\/booking\.json\/(activity-booking\/reserve-and-confirm|cancel-booking\/)/,
      supportsCancel: true,
      bookingId: 'BOK-123456',
      bookingInput: {
        activityCode: '55100',
        modalityCode: encodeBokunModalityCode({ startTimeId: 101, rateId: 201 }),
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-bokun-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
