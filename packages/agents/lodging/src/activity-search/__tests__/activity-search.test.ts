import { describe, expect, it, vi } from 'vitest';
import {
  AgentInputValidationError,
  AgentNotInitializedError,
  type ActivityAdapter,
  type ActivityOffer,
} from '@otaip/core';
import { ActivitySearchAgent, type ActivitySearchAdapter } from '../index.js';
import { activitySearchContract } from '../contract.js';

function makeCoreAdapter(
  supplierId: string,
  offers: ActivityOffer[],
  shouldFail?: string,
): { adapter: ActivityAdapter; searchSpy: ReturnType<typeof vi.fn> } {
  const searchSpy = vi.fn(async () => {
    if (shouldFail) throw new Error(shouldFail);
    return offers;
  });
  return {
    searchSpy,
    adapter: {
      supplierId,
      supplierName: `Mock ${supplierId}`,
      searchActivities: searchSpy,
      bookActivity: vi.fn(async (req) => ({
        bookingReference: `ref-${supplierId}`,
        status: 'CONFIRMED',
        clientReference: req.clientReference,
      })),
      healthCheck: vi.fn(async () => ({ healthy: true, latencyMs: 1 })),
    },
  };
}

const SAMPLE_OFFER_HB: ActivityOffer = {
  activityCode: 'E-A10-001',
  name: 'City Walking Tour',
  description: 'Guided walk through the historic center.',
  duration: 'PT2H',
  location: { latitude: 41.3851, longitude: 2.1734 },
  images: [],
  cancellationPolicy: 'NOR',
  modalities: [
    { code: 'PRIVATE', name: 'Private', price: { amount: '120.00', currency: 'EUR' }, maxPax: 6 },
    { code: 'GROUP', name: 'Group', price: { amount: '35.50', currency: 'EUR' }, maxPax: 20 },
  ],
};

const SAMPLE_OFFER_SECOND: ActivityOffer = {
  activityCode: 'ALT-900',
  name: 'Harbor Boat Cruise',
  description: 'Evening harbor cruise.',
  duration: 'PT1H30M',
  location: { latitude: 41.375, longitude: 2.185 },
  images: [],
  cancellationPolicy: 'NOR',
  modalities: [
    { code: 'STD', name: 'Standard', price: { amount: '49.00', currency: 'USD' }, maxPax: 30 },
  ],
};

describe('ActivitySearchAgent (Agent 20.8)', () => {
  it('throws AgentNotInitializedError when executed before initialize()', async () => {
    const agent = new ActivitySearchAgent();
    await expect(
      agent.execute({
        data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
      }),
    ).rejects.toBeInstanceOf(AgentNotInitializedError);
    expect((await agent.health()).status).toBe('unhealthy');
  });

  it('throws AgentInputValidationError when required fields are missing', async () => {
    const agent = new ActivitySearchAgent();
    await agent.initialize();
    await expect(
      agent.execute({
        data: { destination: '', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
      }),
    ).rejects.toBeInstanceOf(AgentInputValidationError);
  });

  it('returns empty offers and degraded health when no adapters are injected', async () => {
    const agent = new ActivitySearchAgent();
    await agent.initialize();
    const res = await agent.execute({
      data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
    });
    expect(res.data.offers).toEqual([]);
    expect((await agent.health()).status).toBe('degraded');

    const emptyAgent = new ActivitySearchAgent([]);
    await emptyAgent.initialize();
    expect((await emptyAgent.health()).status).toBe('degraded');
    expect(
      (
        await emptyAgent.execute({
          data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
        })
      ).data.offers,
    ).toEqual([]);
  });

  it('supports a single @otaip/core ActivityAdapter and preserves lowest modality price', async () => {
    const { adapter, searchSpy } = makeCoreAdapter('hotelbeds-activities', [SAMPLE_OFFER_HB]);
    const agent = new ActivitySearchAgent(adapter);
    await agent.initialize();

    const res = await agent.execute({
      data: {
        destination: 'BCN',
        dateFrom: '2026-09-15',
        dateTo: '2026-09-16',
        adults: 2,
        childrenAges: [8],
        category: 'TOURS',
      },
    });

    expect(searchSpy).toHaveBeenCalledWith({
      destination: 'BCN',
      dateFrom: '2026-09-15',
      dateTo: '2026-09-16',
      paxes: { adults: 2, children: [8] },
      category: 'TOURS',
    });
    expect(res.data.offers).toEqual([
      {
        activityCode: 'E-A10-001',
        name: 'City Walking Tour',
        fromPrice: '35.50',
        currency: 'EUR',
        supplierId: 'hotelbeds-activities',
      },
    ]);
    expect(res.warnings).toBeUndefined();
    expect(activitySearchContract.outputSchema.safeParse(res.data).success).toBe(true);
    expect((await agent.health()).status).toBe('healthy');
  });

  it('aggregates offers across multiple ActivityAdapters', async () => {
    const first = makeCoreAdapter('hotelbeds-activities', [SAMPLE_OFFER_HB]);
    const second = makeCoreAdapter('partner-activities', [SAMPLE_OFFER_SECOND]);
    const agent = new ActivitySearchAgent([first.adapter, second.adapter]);
    await agent.initialize();

    const res = await agent.execute({
      data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
    });

    expect(res.data.offers).toHaveLength(2);
    expect(res.data.offers[0]).toMatchObject({
      activityCode: 'E-A10-001',
      fromPrice: '35.50',
      currency: 'EUR',
      supplierId: 'hotelbeds-activities',
    });
    expect(res.data.offers[1]).toMatchObject({
      activityCode: 'ALT-900',
      fromPrice: '49.00',
      currency: 'USD',
      supplierId: 'partner-activities',
    });
    expect(res.metadata).toMatchObject({
      suppliers_queried: 2,
      suppliers_succeeded: 2,
      suppliers_failed: 0,
      partial_results: false,
    });
    expect(activitySearchContract.outputSchema.safeParse(res.data).success).toBe(true);
  });

  it('tolerates partial supplier failure without failing the whole query', async () => {
    const failing = makeCoreAdapter('failing-supplier', [], 'upstream timeout');
    const healthy = makeCoreAdapter('hotelbeds-activities', [SAMPLE_OFFER_HB]);
    const agent = new ActivitySearchAgent([failing.adapter, healthy.adapter]);
    await agent.initialize();

    const res = await agent.execute({
      data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
    });

    expect(res.data.offers).toHaveLength(1);
    expect(res.data.offers[0]?.activityCode).toBe('E-A10-001');
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings?.[0]).toContain('failing-supplier');
    expect(res.warnings?.[0]).toContain('upstream timeout');
    expect(res.metadata).toMatchObject({
      suppliers_queried: 2,
      suppliers_succeeded: 1,
      suppliers_failed: 1,
      partial_results: true,
    });
  });

  it('returns empty offers with warnings when all suppliers fail', async () => {
    const failingA = makeCoreAdapter('sup-a', [], 'err-a');
    const failingB = makeCoreAdapter('sup-b', [], 'err-b');
    const agent = new ActivitySearchAgent([failingA.adapter, failingB.adapter]);
    await agent.initialize();

    const res = await agent.execute({
      data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
    });

    expect(res.data.offers).toEqual([]);
    expect(res.warnings).toHaveLength(2);
    expect(res.metadata).toMatchObject({
      suppliers_queried: 2,
      suppliers_succeeded: 0,
      suppliers_failed: 2,
      partial_results: true,
    });
  });

  it('defaults price to 0 EUR when an ActivityOffer has no modalities', async () => {
    const offerNoModalities: ActivityOffer = { ...SAMPLE_OFFER_HB, modalities: [] };
    const { adapter } = makeCoreAdapter('hotelbeds-activities', [offerNoModalities]);
    const agent = new ActivitySearchAgent(adapter);
    await agent.initialize();

    const res = await agent.execute({
      data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16' },
    });

    expect(res.data.offers[0]).toMatchObject({
      activityCode: 'E-A10-001',
      fromPrice: '0',
      currency: 'EUR',
    });
  });

  it('preserves backward compatibility with legacy ActivitySearchAdapter', async () => {
    const legacySpy = vi.fn(async () => [
      { code: 'L1', name: 'One', amountsFrom: [{ amount: '10.00', currency: 'EUR' }] },
      { code: 'L2', name: 'Two', amountsFrom: [{ amount: '20.00', currency: 'EUR' }] },
      { code: 'L3', name: 'Three', amountsFrom: [{ amount: '30.00', currency: 'EUR' }] },
      { code: 'L4', name: 'Four', amountsFrom: [{ amount: '40.00', currency: 'EUR' }] },
    ]);
    const legacyAdapter: ActivitySearchAdapter = { searchActivities: legacySpy };
    const agent = new ActivitySearchAgent(legacyAdapter);
    await agent.initialize();

    const res = await agent.execute({
      data: {
        destination: 'MAD',
        dateFrom: '2026-09-15',
        dateTo: '2026-09-16',
        adults: 2,
        childrenAges: [5],
      },
    });

    expect(legacySpy).toHaveBeenCalledWith({
      destination: 'MAD',
      from: '2026-09-15',
      to: '2026-09-16',
      paxes: [{ age: 30 }, { age: 30 }, { age: 5 }],
    });
    expect(res.data.offers).toHaveLength(3);
    expect(res.data.offers[0]).toEqual({
      activityCode: 'L1',
      name: 'One',
      fromPrice: '10.00',
      currency: 'EUR',
    });
    expect(activitySearchContract.outputSchema.safeParse(res.data).success).toBe(true);
  });
});
