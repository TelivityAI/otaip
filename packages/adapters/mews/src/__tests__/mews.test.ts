/**
 * MewsAdapter — unit tests & OTAIP `runLodgingAdapterTck` conformance suite.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentInputValidationError } from '@otaip/core';
import {
  createVcrFetch,
  runLodgingAdapterTck,
  type VcrFixture,
} from '../../../../connect/src/tck/index.js';
import { encodeMewsRateKey, MewsAdapter, mewsCapabilities, parseMewsRateKey } from '../index.js';
import rawFixture from './fixtures/vcr.json' with { type: 'json' };

const fixture = rawFixture as unknown as VcrFixture;

const SAMPLE_RATE_KEY = encodeMewsRateKey({
  serviceId: 'svc-tck-0001',
  rateId: 'rate-tck-0001',
  categoryId: 'cat-tck-0001',
  checkIn: '2026-09-15',
  checkOut: '2026-09-17',
});

function makeAdapter(): MewsAdapter {
  return new MewsAdapter({
    environment: 'demo',
    clientToken: 'demo-client-token',
    accessToken: 'demo-access-token',
    client: 'OTAIP-Test/0.7.4',
    serviceId: 'svc-tck-0001',
    adultAgeCategoryId: 'age-adult-0001',
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MewsAdapter — TCK', () => {
  it('passes runLodgingAdapterTck with sanitized VCR fixture', async () => {
    const report = await runLodgingAdapterTck({
      supplierId: 'mews',
      createAdapter: makeAdapter,
      fixture,
      capabilities: mewsCapabilities,
      mutationUrlPattern: /\/api\/connector\/v1\/reservations\/(add|cancel)$/,
      supportsCancel: true,
      bookingId: 'rsv-tck-0001',
      bookingInput: {
        rateKey: SAMPLE_RATE_KEY,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-idemp-mews-1',
      },
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
  });
});

describe('MewsAdapter — wire & mapping semantics', () => {
  it('encodes and parses stateless Mews rateKeys cleanly', () => {
    expect(parseMewsRateKey(SAMPLE_RATE_KEY)).toEqual({
      serviceId: 'svc-tck-0001',
      rateId: 'rate-tck-0001',
      categoryId: 'cat-tck-0001',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
    });
    expect(parseMewsRateKey('invalid-key')).toBeNull();
  });

  it('aggregates nightly gross values via decimal.js in searchHotels', async () => {
    const vcr = createVcrFetch(fixture);
    vi.stubGlobal('fetch', vcr.fetch);

    const adapter = makeAdapter();
    const offers = await adapter.searchHotels({
      destination: 'PRG',
      checkIn: '2026-09-15',
      checkOut: '2026-09-17',
      rooms: 1,
      adults: 2,
      currency: 'EUR',
    });

    expect(offers).toHaveLength(1);
    expect(offers[0]?.propertyName).toBe('Mews Demo Hotel Prague');
    expect(offers[0]?.rates[0]?.totalPrice).toEqual({ amount: '280.00', currency: 'EUR' });

    const quoted = await adapter.checkRate({ rateKey: offers[0]!.rates[0]!.rateKey });
    expect(quoted.totalPrice).toEqual({ amount: '280.00', currency: 'EUR' });
    expect(quoted.available).toBe(true);
  });

  it('supports getHotelBooking and modifyHotelBooking', async () => {
    const vcr = createVcrFetch(fixture);
    vi.stubGlobal('fetch', vcr.fetch);

    const adapter = makeAdapter();
    const retrieved = await adapter.getHotelBooking('rsv-tck-0001');
    expect(retrieved.pmsConfirmation).toBe('10042');
    expect(retrieved.status).toBe('confirmed');

    const modified = await adapter.modifyHotelBooking({
      bookingReference: 'rsv-tck-0001',
      checkOut: '2026-09-18',
    });
    expect(modified.bookingReference).toBe('rsv-tck-0001');
    expect(modified.status).toBe('confirmed');
  });

  it('rejects malformed rateKey with AgentInputValidationError', async () => {
    const adapter = makeAdapter();
    await expect(adapter.checkRate({ rateKey: 'bad-key' })).rejects.toThrow(
      AgentInputValidationError,
    );
  });
});
