import { describe, expect, it, vi } from 'vitest';
import {
  AgentInputValidationError,
  AgentNotInitializedError,
  type TransferAdapter,
  type TransferOffer,
} from '@otaip/core';
import { TransferSearchAgent, type TransferSearchAdapter } from '../index.js';
import { transferSearchContract } from '../contract.js';

const SAMPLE_TRANSFER_OFFERS: TransferOffer[] = [
  {
    transferCode: 'trf-private-1',
    transferType: 'PRIVATE',
    vehicleType: 'Sedan',
    maxPassengers: 3,
    price: { amount: '54.00', currency: 'EUR' },
    pickupInfo: { location: 'BCN T1 Arrivals', time: '14:30' },
    dropoffInfo: { location: 'Hotel Example', estimatedTime: '15:10' },
    cancellationPolicy: 'Free cancellation up to 48h prior.',
  },
  {
    transferCode: 'trf-shared-2',
    transferType: 'SHARED',
    vehicleType: 'Shuttle Van',
    maxPassengers: 8,
    price: { amount: '15.50', currency: 'EUR' },
    pickupInfo: { location: 'BCN T1 Arrivals', time: '15:00' },
    dropoffInfo: { location: 'Hotel Example', estimatedTime: '16:00' },
    cancellationPolicy: 'Non-refundable.',
  },
];

function makeCoreTransferAdapter(offers: TransferOffer[] = SAMPLE_TRANSFER_OFFERS): {
  adapter: TransferAdapter;
  searchSpy: ReturnType<typeof vi.fn>;
} {
  const searchSpy = vi.fn(async () => offers);
  return {
    searchSpy,
    adapter: {
      supplierId: 'hotelbeds-transfers',
      supplierName: 'Hotelbeds APItude Transfers',
      searchTransfers: searchSpy,
      bookTransfer: vi.fn(async (req) => ({
        bookingReference: 'ref-trf-1',
        status: 'CONFIRMED',
        clientReference: req.clientReference,
        pickupDetails: { location: 'BCN T1', time: '14:30' },
      })),
      healthCheck: vi.fn(async () => ({ healthy: true, latencyMs: 1 })),
    },
  };
}

describe('TransferSearchAgent (Agent 20.9)', () => {
  it('throws AgentNotInitializedError when executed before initialize()', async () => {
    const agent = new TransferSearchAgent();
    await expect(
      agent.execute({
        data: {
          originType: 'A',
          originCode: 'BCN',
          destinationType: 'H',
          destinationCode: '57',
          outboundDate: '2026-09-15',
        },
      }),
    ).rejects.toBeInstanceOf(AgentNotInitializedError);
    expect((await agent.health()).status).toBe('unhealthy');
  });

  it('throws AgentInputValidationError when required fields are missing', async () => {
    const agent = new TransferSearchAgent();
    await agent.initialize();
    await expect(
      agent.execute({
        data: {
          originType: 'A',
          originCode: '',
          destinationType: 'H',
          destinationCode: '57',
          outboundDate: '2026-09-15',
        },
      }),
    ).rejects.toBeInstanceOf(AgentInputValidationError);
  });

  it('returns empty offers and degraded health when no adapter is injected', async () => {
    const agent = new TransferSearchAgent();
    await agent.initialize();
    const res = await agent.execute({
      data: {
        originType: 'A',
        originCode: 'BCN',
        destinationType: 'H',
        destinationCode: '57',
        outboundDate: '2026-09-15',
      },
    });
    expect(res.data.offers).toEqual([]);
    expect((await agent.health()).status).toBe('degraded');
  });

  it('supports @otaip/core TransferAdapter and maps legacy A/H/G codes to IATA/ATLAS/GPS', async () => {
    const { adapter, searchSpy } = makeCoreTransferAdapter();
    const agent = new TransferSearchAgent(adapter);
    await agent.initialize();

    const res = await agent.execute({
      data: {
        originType: 'A',
        originCode: 'BCN',
        destinationType: 'H',
        destinationCode: '57',
        outboundDate: '2026-09-15',
        outboundTime: '14:30:00',
        adults: 2,
        children: 1,
      },
    });

    expect(searchSpy).toHaveBeenCalledWith({
      from: { type: 'IATA', code: 'BCN' },
      to: { type: 'ATLAS', code: '57' },
      outboundDate: '2026-09-15',
      outboundTime: '14:30:00',
      adults: 2,
      children: 1,
      language: 'en',
    });
    expect(res.data.offers).toEqual([
      {
        transferCode: 'trf-private-1',
        transferType: 'PRIVATE',
        vehicleType: 'Sedan',
        price: '54.00',
        currency: 'EUR',
        supplierId: 'hotelbeds-transfers',
      },
      {
        transferCode: 'trf-shared-2',
        transferType: 'SHARED',
        vehicleType: 'Shuttle Van',
        price: '15.50',
        currency: 'EUR',
        supplierId: 'hotelbeds-transfers',
      },
    ]);
    expect(transferSearchContract.outputSchema.safeParse(res.data).success).toBe(true);
    expect((await agent.health()).status).toBe('healthy');
  });

  it('passes canonical TransferLocationType codes through unchanged', async () => {
    const { adapter, searchSpy } = makeCoreTransferAdapter([]);
    const agent = new TransferSearchAgent(adapter);
    await agent.initialize();

    await agent.execute({
      data: {
        originType: 'GPS',
        originCode: '41.4036, 2.1744',
        destinationType: 'PORT',
        destinationCode: 'BCNP',
        outboundDate: '2026-09-15',
      },
    });

    expect(searchSpy).toHaveBeenCalledWith({
      from: { type: 'GPS', code: '41.4036, 2.1744' },
      to: { type: 'PORT', code: 'BCNP' },
      outboundDate: '2026-09-15',
      outboundTime: '12:00:00',
      adults: 1,
      children: 0,
      language: 'en',
    });
  });

  it('preserves backward compatibility with legacy TransferSearchAdapter', async () => {
    const legacySpy = vi.fn(async () => [
      {
        rateKey: 'rk-1',
        transferType: 'PRIVATE',
        vehicle: { name: 'Executive Car' },
        price: { totalAmount: '75.00', currencyId: 'EUR' },
      },
      {
        rateKey: 'rk-2',
        transferType: 'SHARED',
        vehicle: { name: 'Bus' },
        price: { totalAmount: '12.00', currencyId: 'EUR' },
      },
      {
        rateKey: 'rk-3',
        transferType: 'PRIVATE',
        vehicle: { name: 'Van' },
        price: { totalAmount: '90.00', currencyId: 'EUR' },
      },
      {
        rateKey: 'rk-4',
        transferType: 'PRIVATE',
        vehicle: { name: 'Limousine' },
        price: { totalAmount: '200.00', currencyId: 'EUR' },
      },
    ]);
    const legacyAdapter: TransferSearchAdapter = { searchTransfers: legacySpy };
    const agent = new TransferSearchAgent(legacyAdapter);
    await agent.initialize();

    const res = await agent.execute({
      data: {
        originType: 'A',
        originCode: 'PMI',
        destinationType: 'H',
        destinationCode: '265',
        outboundDate: '2026-09-15',
        outboundTime: '10:15:00',
        adults: 2,
        children: 0,
      },
    });

    expect(legacySpy).toHaveBeenCalledWith({
      language: 'en',
      fromType: 'A',
      fromCode: 'PMI',
      toType: 'H',
      toCode: '265',
      outbound: '2026-09-15T10:15:00',
      adults: 2,
      children: 0,
    });
    expect(res.data.offers).toHaveLength(3);
    expect(res.data.offers[0]).toEqual({
      transferCode: 'rk-1',
      transferType: 'PRIVATE',
      vehicleType: 'Executive Car',
      price: '75.00',
      currency: 'EUR',
    });
    expect(transferSearchContract.outputSchema.safeParse(res.data).success).toBe(true);
  });
});
