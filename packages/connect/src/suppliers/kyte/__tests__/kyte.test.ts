import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { buildKyteHeaders } from '../auth.js';
import { kyteCapabilities } from '../capabilities.js';
import {
  KYTE_SANDBOX_BASE_URL,
  getKyteBaseUrl,
  validateKyteConfig,
} from '../config.js';
import { KyteAdapter } from '../index.js';
import {
  buildKyteBookRequest,
  buildKyteShopRequest,
  kyteMoney,
  mapKyteBookingStatus,
  mapKyteBookingToAidmOrder,
  mapKyteOfferDetails,
  mapKyteShopResponse,
  mapKyteStatus,
  minorUnitsToDecimal,
} from '../mapper.js';
import { KyteOrderOperations } from '../order-operations.js';
import type { KyteShopFlightResponse } from '../types.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const KYTE_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'kyte-test-key',
  defaultCurrency: 'GBP',
};

describe('KyteAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('auto-registers in supplier registry and enforces prod baseUrl', () => {
    expect(listSuppliers()).toContain('kyte');
    const adapter = createAdapter('kyte', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('kyte');
    expect(getKyteBaseUrl(validateKyteConfig(CONFIG))).toBe(KYTE_SANDBOX_BASE_URL);
    expect(() => validateKyteConfig({ ...CONFIG, environment: 'prod' })).toThrow();
    expect(
      getKyteBaseUrl(
        validateKyteConfig({
          ...CONFIG,
          environment: 'prod',
          baseUrl: 'https://live.example.gokyte.com/',
        }),
      ),
    ).toBe('https://live.example.gokyte.com');
  });

  it('builds x-api-key, x-request-id UUID, and optional x-transaction-id headers', () => {
    const cfg = validateKyteConfig({ ...CONFIG, transactionId: 'tx-123' });
    const h1 = buildKyteHeaders(cfg);
    const h2 = buildKyteHeaders(cfg);
    expect(h1['x-api-key']).toBe('kyte-test-key');
    expect(h1['x-transaction-id']).toBe('tx-123');
    expect(h1['x-request-id']).toMatch(/^[0-9a-f-]{36}$/i);
    expect(h1['x-request-id']).not.toBe(h2['x-request-id']);
  });

  it('converts minor-unit integers accurately across 0, 2, and 3 decimals', () => {
    expect(minorUnitsToDecimal(6420, 2)).toBe('64.20');
    expect(minorUnitsToDecimal(5000, 0)).toBe('5000');
    expect(minorUnitsToDecimal(12345, 3)).toBe('12.345');
    expect(minorUnitsToDecimal(undefined, 2)).toBe('0.00');
    expect(kyteMoney(8950, { code: 'GBP', decimals: 2 }, 'USD')).toEqual({
      amount: '89.50',
      currency: 'GBP',
    });
  });

  it('maps round-trip shop requests, offers, offer details, statuses, and orders', () => {
    const cfg = validateKyteConfig(CONFIG);
    const shopReq = buildKyteShopRequest({
      origin: 'LGW',
      destination: 'BCN',
      departureDate: '2026-09-15',
      returnDate: '2026-09-20',
      passengers: { adults: 1, children: 1, childAges: [7], infants: 1 },
      cabinClass: 'premium_economy',
      directOnly: true,
    });
    expect(shopReq.journeys).toHaveLength(2);
    expect(shopReq.cabinType).toBe('premiumEconomy');
    expect(shopReq.nonStopFlight).toBe(true);
    expect(shopReq.passengers).toEqual([
      { age: 30 },
      { age: 7 },
      { age: 1, seatRequested: false },
    ]);

    const bookReq = buildKyteBookRequest(
      {
        offerId: 'KYTE-OFF-1',
        passengers: [
          {
            type: 'adult',
            gender: 'F',
            firstName: 'Grace',
            lastName: 'Hopper',
            dateOfBirth: '1985-12-09',
          },
        ],
        contact: { email: 'grace@example.com', phone: '+44 7711234567' },
      },
      cfg,
    );
    expect(bookReq.passengers[0]?.title).toBe('ms');
    expect(bookReq.passengers[0]?.contactInformation?.phone[0]).toEqual({
      countryCode: '+44',
      number: '7711234567',
      type: 'Mobile',
    });

    const shopRes: KyteShopFlightResponse = {
      legs: {},
      flightSolutions: {
        S1: {
          id: 'S1',
          journeyLegId: 'L1',
          totalDuration: 120,
          segments: [
            {
              id: 'SEG-1',
              marketingCarrier: { code: 'FR', name: 'Ryanair' },
              flightNumber: '123',
              duration: 120,
              departure: {
                airport: { code: 'STN', name: 'Stansted' },
                date: '2026-09-15',
                time: '07:00',
              },
              arrival: {
                airport: { code: 'DUB', name: 'Dublin' },
                date: '2026-09-15',
                time: '09:00',
              },
              status: 'ok',
            },
          ],
        },
      },
      offers: {
        O1: {
          id: 'O1',
          flightSolutions: ['S1'],
          owner: 'FR',
          expiration: '2026-09-10T00:00:00Z',
          totalPrice: 5500,
          currency: { code: 'EUR', decimals: 2 },
          passengers: [
            {
              id: '1',
              type: 'adult',
              price: 5500,
              priceBreakdown: [
                { code: 'BASE', type: 'base', amount: 4000 },
                { code: 'TAX', type: 'tax', amount: 1000 },
                { code: 'FEE', type: 'serviceFee', amount: 500 },
              ],
            },
          ],
          fares: {
            F1: {
              id: 'F1',
              name: 'Regular',
              segments: ['SEG-1'],
              passengers: ['1'],
              fareClass: 'Y',
              fareBasisCode: 'YREG',
              cabinType: 'economy',
              fareType: ['negociated'],
            },
          },
        },
      },
    };
    const offers = mapKyteShopResponse(shopRes, 'GBP');
    expect(offers).toHaveLength(1);
    expect(offers[0]?.fareType).toBe('negotiated');
    expect(offers[0]?.totalPrice).toEqual({ amount: '55.00', currency: 'EUR' });
    expect(offers[0]?.fares[0]?.fees).toEqual({ amount: '5.00', currency: 'EUR' });
    expect(offers[0]?.refundable).toBe(false);
    expect(offers[0]?.changeable).toBe(false);

    expect(
      mapKyteOfferDetails({ errors: [{ code: 'E1', message: 'gone' }] }, 'MISS', { adults: 1 }, 'GBP')
        .available,
    ).toBe(false);

    expect(mapKyteStatus('cancelled', 'notTicketed')).toBe('cancelled');
    expect(mapKyteStatus('valid', 'ticketed')).toBe('ticketed');
    expect(mapKyteStatus('valid', 'partiallyTicketed')).toBe('confirmed');
    expect(mapKyteStatus('valid', 'heldBooking')).toBe('held');

    expect(mapKyteBookingStatus(undefined, 'BK-MISS', 'GBP').status).toBe('failed');
    expect(mapKyteBookingToAidmOrder(undefined, 'ORD-MISS', 'GBP').status).toBe('cancelled');
  });

  it('throws non-retryable ConnectError on 401 and executes two-step cancel estimate+confirm', async () => {
    const adapter = new KyteAdapter(CONFIG, { rateLimiter: false });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Forbidden', { status: 403, statusText: 'Forbidden' }),
    );
    await expect(
      adapter.searchFlights({
        origin: 'LGW',
        destination: 'BCN',
        departureDate: '2026-09-15',
        passengers: { adults: 1 },
      }),
    ).rejects.toMatchObject({ retryable: false, supplier: 'kyte' });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok', estimationId: 'EST-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    const res = await adapter.cancelBooking('KYTE-BK-5001');
    expect(res.success).toBe(true);
    expect(String(fetchSpy.mock.calls[1]?.[0])).toContain('/estimate/cancel/KYTE-BK-5001');
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain('/change/confirm/EST-1');
  });

  it('passes all 10 OTAIP TCK checks including OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'kyte',
      createAdapter: (opts) => new KyteAdapter(CONFIG, opts?.resilience),
      fixture: KYTE_FIXTURE,
      capabilities: kyteCapabilities,
      priceOfferId: 'KYTE-OFF-1',
      bookingId: 'KYTE-BK-5001',
      mutationUrlPattern: /\/api\/v3\/(flights\/book$|booking\/change\/confirm\/|booking\/reshop\/confirm\/)/,
      searchUrlPattern: /\/api\/v3\/flights\/shop(\?|$)/,
      supportsCancel: true,
      createOrderOperations: () => new KyteOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'KYTE-OFF-1',
        owner: 'U2',
        totalPrice: { amount: '89.50', currencyCode: 'GBP' },
        expiresAt: '2026-09-10T12:00:00Z',
        offerItems: [],
      },
      samplePassengers: [
        { passengerId: '1', passengerType: 'ADT', givenName: 'Alex', surname: 'Tester' },
      ],
      samplePayment: {
        paymentId: 'PAY-1',
        method: 'invoice',
        amount: { amount: '89.50', currencyCode: 'GBP' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [{ type: 'modify' }],
      }),
    });

    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(10);
    expect(report.skipped).toBe(0);
  });
});
