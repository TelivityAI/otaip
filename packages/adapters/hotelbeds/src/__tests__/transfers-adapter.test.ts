/**
 * HotelbedsAdapter — Transfers API 1.0 unit tests with mocked fetch.
 *
 * No real network. Validates:
 *   - GET Availability Simple path routing with proper URL encoding (GPS coords, dateTime).
 *   - Support for IATA | ATLAS | GPS | PORT | STATION location types.
 *   - POST /bookings official body (`language`, `holder`, `transfers: [{ rateKey, transferDetails }]`, `clientReference`).
 *   - Response tolerance for both `bookings[]` and legacy `booking` envelopes.
 *   - GET booking detail, cancel simulation vs hard cancel, 503 -> OutcomeUnknownError.
 *   - `@otaip/core` `HotelbedsTransferAdapter` wrapper contract.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutcomeUnknownError } from '@otaip/core';

import { HotelbedsAdapter } from '../hotelbeds-adapter.js';
import { HotelbedsTransferAdapter } from '../transfer-adapter.js';
import type {
  HotelbedsTransfersAvailabilityResponse,
  HotelbedsTransfersBookingResponse,
  HotelbedsTransfersCancellationResponse,
} from '../transfers-types.js';

interface RecordedCall {
  url: string;
  init: RequestInit;
}

function captureFetch(responses: Array<{ status: number; body: unknown }>): {
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  let i = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation((url: string, init: RequestInit) => {
      calls.push({ url, init });
      const r = responses[i++];
      if (!r) throw new Error(`Unexpected fetch call #${i}: ${url}`);
      return Promise.resolve({
        ok: r.status >= 200 && r.status < 300,
        status: r.status,
        statusText: r.status === 200 ? 'OK' : 'Error',
        json: () => Promise.resolve(r.body),
      });
    }),
  );
  return { calls };
}

const AVAIL_RESPONSE: HotelbedsTransfersAvailabilityResponse = {
  transfers: [
    {
      transferCode: 'trf-bcn-priv-sedan',
      transferType: 'PRIVATE',
      vehicleType: 'Sedan',
      maxPassengers: 3,
      amount: '54.00',
      currency: 'EUR',
      pickupInformation: {
        pickup: { location: 'BCN T1 Arrivals', time: '14:30' },
        dropoff: { location: 'Hotel Avenida Palace', estimatedTime: '15:30' },
      },
      cancellationPolicy: 'Free cancellation up to 48h before pickup.',
    },
    {
      transferCode: 'trf-bcn-shared-shuttle',
      transferType: 'SHARED',
      vehicleType: 'Shuttle 8pax',
      maxPassengers: 8,
      amount: '12.00',
      currency: 'EUR',
      pickupInformation: {
        pickup: { location: 'BCN T1 Arrivals (Shared)', time: '15:00' },
        dropoff: { location: 'Hotel Avenida Palace', estimatedTime: '16:15' },
      },
      cancellationPolicy: 'Non-refundable.',
    },
  ],
};

const BOOKING_RESPONSE_BRIEF: HotelbedsTransfersBookingResponse = {
  booking: {
    reference: 'HB-TRF-3001',
    clientReference: 'OTAIP-TRF-001',
    status: 'CONFIRMED',
    pickup: {
      location: 'BCN T1 Arrivals',
      time: '14:30',
      instructions: 'Driver will hold a sign with passenger surname.',
    },
  },
};

const BOOKING_RESPONSE_OFFICIAL: HotelbedsTransfersBookingResponse = {
  bookings: [
    {
      reference: 'HB-TRF-3002',
      clientReference: 'OTAIP-TRF-002',
      status: 'CONFIRMED',
      transfers: [
        {
          status: 'CONFIRMED',
          pickupInformation: {
            from: { code: 'BCN', description: 'Barcelona Airport', type: 'IATA' },
            to: { code: '57', description: 'Example Hotel', type: 'ATLAS' },
            date: '2026-06-01',
            time: '14:30:00',
            pickup: { description: 'Meet at arrivals hall.' },
          },
        },
      ],
    },
  ],
};

const CANCELLATION_RESPONSE: HotelbedsTransfersCancellationResponse = {
  booking: {
    reference: 'HB-TRF-3001',
    cancellationReference: 'CXL-HB-TRF-3001',
    status: 'CANCELLED',
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HotelbedsAdapter.searchTransfers', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('calls GET Availability Simple path with encoded segments and defaults infants=0', async () => {
    const { calls } = captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);

    await adapter.searchTransfers({
      from: { type: 'IATA', code: 'BCN' },
      to: { type: 'ATLAS', code: '1234' },
      outboundDate: '2026-06-01',
      outboundTime: '14:30',
      adults: 2,
      children: 1,
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.init.method).toBe('GET');
    expect(calls[0]!.init.body).toBeUndefined();
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/transfer-api/1.0/availability/en/from/IATA/BCN/to/ATLAS/1234/2026-06-01T14%3A30%3A00/2/1/0',
    );
  });

  it('URL-encodes GPS coordinates and supports PORT/STATION + infants + custom language', async () => {
    const { calls } = captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);
    await adapter.searchTransfers({
      from: { type: 'GPS', code: '41.4036, 2.1744' },
      to: { type: 'PORT', code: 'BCNP' },
      outboundDate: '2026-06-01',
      outboundTime: '09:15:30',
      adults: 2,
      children: 0,
      infants: 1,
      language: 'es',
    });
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/transfer-api/1.0/availability/es/from/GPS/41.4036%2C%202.1744/to/PORT/BCNP/2026-06-01T09%3A15%3A30/2/0/1',
    );
  });

  it('attaches Hotelbeds auth headers', async () => {
    const { calls } = captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);
    await adapter.searchTransfers({
      from: { type: 'STATION', code: 'BCNS' },
      to: { type: 'ATLAS', code: '1234' },
      outboundDate: '2026-06-01',
      outboundTime: '14:30',
      adults: 1,
    });
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['Api-key']).toBe('test-key');
    expect(headers['X-Signature']).toMatch(/^[a-f0-9]{64}$/);
  });

  it('maps the response to the canonical TransferOffer shape', async () => {
    captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);
    const offers = await adapter.searchTransfers({
      from: { type: 'IATA', code: 'BCN' },
      to: { type: 'ATLAS', code: '1234' },
      outboundDate: '2026-06-01',
      outboundTime: '14:30',
      adults: 2,
    });
    expect(offers).toHaveLength(2);
    const first = offers[0]!;
    expect(first.transferCode).toBe('trf-bcn-priv-sedan');
    expect(first.transferType).toBe('PRIVATE');
    expect(first.vehicleType).toBe('Sedan');
    expect(first.maxPassengers).toBe(3);
    expect(first.price).toEqual({ amount: '54.00', currency: 'EUR' });
    expect(first.pickupInfo).toEqual({ location: 'BCN T1 Arrivals', time: '14:30' });
    expect(first.dropoffInfo).toEqual({
      location: 'Hotel Avenida Palace',
      estimatedTime: '15:30',
    });
  });

  it('passes through unknown transferType strings rather than coercing', async () => {
    captureFetch([
      {
        status: 200,
        body: {
          transfers: [
            {
              transferCode: 'wild',
              transferType: 'OFF_ROAD',
              amount: '99.00',
              currency: 'EUR',
              maxPassengers: 4,
              vehicleType: 'Jeep',
              pickupInformation: {},
              cancellationPolicy: '',
            },
          ],
        },
      },
    ]);
    const offers = await adapter.searchTransfers({
      from: { type: 'IATA', code: 'BCN' },
      to: { type: 'ATLAS', code: '1234' },
      outboundDate: '2026-06-01',
      outboundTime: '14:30',
      adults: 1,
    });
    expect(offers[0]!.transferType).toBe('OFF_ROAD');
  });

  it('aborts pre-flight when an aborted signal is supplied', async () => {
    captureFetch([]);
    const ac = new AbortController();
    ac.abort();
    await expect(
      adapter.searchTransfers({
        from: { type: 'IATA', code: 'BCN' },
        to: { type: 'ATLAS', code: '1234' },
        outboundDate: '2026-06-01',
        outboundTime: '14:30',
        adults: 1,
        signal: ac.signal,
      }),
    ).rejects.toThrow(/aborted/);
  });

  it('returns empty array when no transfers found', async () => {
    captureFetch([{ status: 200, body: { services: [] } }]);
    const offers = await adapter.searchTransfers({
      from: { type: 'IATA', code: 'XYZ' },
      to: { type: 'ATLAS', code: '0' },
      outboundDate: '2026-06-01',
      outboundTime: '14:30',
      adults: 1,
    });
    expect(offers).toEqual([]);
  });

  it('maps official services[] price.netAmount / cancellationPolicies when present', async () => {
    captureFetch([
      {
        status: 200,
        body: {
          services: [
            {
              rateKey: 'rate-key-redacted',
              transferType: 'PRIVATE',
              vehicle: { name: 'Car' },
              maxPaxCapacity: 3,
              price: { totalAmount: 54, netAmount: 48.6, currencyId: 'EUR' },
              pickupInformation: {
                from: { description: 'BCN T1' },
                time: '10:00:00',
                to: { description: 'Hotel' },
              },
              cancellationPolicies: [
                {
                  amount: 54,
                  from: '2026-05-07T10:00:00',
                  utcOffset: '+02:00',
                  currencyId: 'EUR',
                },
              ],
            },
          ],
        },
      },
    ]);
    const offers = await adapter.searchTransfers({
      from: { type: 'IATA', code: 'BCN' },
      to: { type: 'ATLAS', code: '57' },
      outboundDate: '2026-05-08',
      outboundTime: '10:00',
      adults: 2,
    });
    expect(offers[0]!.price).toEqual({ amount: '48.60', currency: 'EUR' });
    expect(offers[0]!.totalPrice).toEqual({ amount: '54.00', currency: 'EUR' });
    expect(offers[0]!.pickupInfo.time).toBe('10:00:00');
    expect(offers[0]!.cancellationPolicies?.[0]?.utcOffset).toBe('+02:00');
  });
});

describe('HotelbedsAdapter.bookTransfer & getTransferBooking', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('POSTs /bookings with official transfers: [{ rateKey, transferDetails }] envelope', async () => {
    const { calls } = captureFetch([{ status: 200, body: BOOKING_RESPONSE_OFFICIAL }]);
    const result = await adapter.bookTransfer({
      transferCode: 'rk-trf-1',
      language: 'en',
      holder: { name: 'Alex', surname: 'Tester', email: 'test@example.invalid', phone: '+15550100' },
      passengers: [{ type: 'ADULT', name: 'Alex', surname: 'Tester' }],
      transferDetails: [
        { type: 'FLIGHT', direction: 'ARRIVAL', code: 'XX1234', companyName: 'Example Air' },
      ],
      clientReference: 'OTAIP-TRF-002',
    });

    expect(calls[0]!.url).toBe('https://api.test.hotelbeds.com/transfer-api/1.0/bookings');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      language: 'en',
      holder: { name: 'Alex', surname: 'Tester', email: 'test@example.invalid', phone: '+15550100' },
      transfers: [
        {
          rateKey: 'rk-trf-1',
          transferDetails: [
            { type: 'FLIGHT', direction: 'ARRIVAL', code: 'XX1234', companyName: 'Example Air' },
          ],
        },
      ],
      clientReference: 'OTAIP-TRF-002',
    });
    expect(result).toEqual({
      bookingReference: 'HB-TRF-3002',
      status: 'CONFIRMED',
      clientReference: 'OTAIP-TRF-002',
      pickupDetails: {
        location: 'Barcelona Airport',
        time: '14:30:00',
        instructions: 'Meet at arrivals hall.',
      },
    });
  });

  it('tolerates legacy brief booking wrapper response', async () => {
    captureFetch([{ status: 200, body: BOOKING_RESPONSE_BRIEF }]);
    const result = await adapter.bookTransfer({
      transferCode: 'trf-bcn-priv-sedan',
      holder: { name: 'Alex', surname: 'Tester' },
      passengers: [{ type: 'ADULT', name: 'Alex', surname: 'Tester' }],
      clientReference: 'OTAIP-TRF-001',
    });
    expect(result).toEqual({
      bookingReference: 'HB-TRF-3001',
      status: 'CONFIRMED',
      clientReference: 'OTAIP-TRF-001',
      pickupDetails: {
        location: 'BCN T1 Arrivals',
        time: '14:30',
        instructions: 'Driver will hold a sign with passenger surname.',
      },
    });
  });

  it('503 on POST /bookings is once-only and throws OutcomeUnknownError', async () => {
    let posts = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        posts += 1;
        return new Response('', { status: 503, statusText: 'Service Unavailable' });
      }),
    );
    const req = {
      transferCode: 'rk-503',
      holder: { name: 'Alex', surname: 'Tester' },
      passengers: [{ type: 'ADULT' as const, name: 'Alex', surname: 'Tester' }],
      clientReference: 'OTAIP-TRF-503',
      idempotencyKey: 'trf-book-503',
    };
    await expect(adapter.bookTransfer(req)).rejects.toBeInstanceOf(OutcomeUnknownError);
    await expect(adapter.bookTransfer(req)).rejects.toBeInstanceOf(OutcomeUnknownError);
    expect(posts).toBe(1);
  });

  it('getTransferBooking GETs /bookings/{language}/reference/{ref}', async () => {
    const { calls } = captureFetch([{ status: 200, body: BOOKING_RESPONSE_OFFICIAL }]);
    const res = await adapter.getTransferBooking('HB-TRF-3002', { language: 'en' });
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/transfer-api/1.0/bookings/en/reference/HB-TRF-3002',
    );
    expect(calls[0]!.init.method).toBe('GET');
    expect(res.bookingReference).toBe('HB-TRF-3002');
  });

  it('preserves ON_REQUEST when present (DQ-T6 OPEN — Transfers-specific)', async () => {
    captureFetch([
      {
        status: 200,
        body: {
          booking: {
            reference: 'HB-TRF-3002',
            clientReference: 'OTAIP-TRF-002',
            status: 'ON_REQUEST',
            pickup: { location: 'TBD', time: 'TBD' },
          },
        },
      },
    ]);
    const result = await adapter.bookTransfer({
      transferCode: 'trf-onreq',
      holder: { name: 'Jane', surname: 'Doe' },
      passengers: [{ type: 'ADULT', name: 'Jane', surname: 'Doe' }],
      clientReference: 'OTAIP-TRF-002',
    });
    expect(result.status).toBe('ON_REQUEST');
  });

  it('accepts MODIFIED booking status from official Transfers enum', async () => {
    captureFetch([
      {
        status: 200,
        body: {
          booking: {
            reference: 'HB-TRF-3003',
            clientReference: 'OTAIP-TRF-003',
            status: 'MODIFIED',
            pickup: { location: 'BCN T1', time: '11:00:00' },
          },
        },
      },
    ]);
    const result = await adapter.bookTransfer({
      transferCode: 'trf-mod',
      holder: { name: 'Jane', surname: 'Doe' },
      passengers: [{ type: 'ADULT', name: 'Jane', surname: 'Doe' }],
      clientReference: 'OTAIP-TRF-003',
    });
    expect(result.status).toBe('MODIFIED');
  });
});

describe('HotelbedsAdapter.cancelTransfer', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('simulation hits documented DELETE path with simulation=true', async () => {
    const { calls } = captureFetch([{ status: 200, body: CANCELLATION_RESPONSE }]);
    const result = await adapter.cancelTransfer('HB-TRF-3001', { simulation: true });
    expect(result).toEqual({
      status: 'CANCELLED',
      cancellationReference: 'CXL-HB-TRF-3001',
    });
    expect(calls[0]!.url).toContain(
      '/transfer-api/1.0/bookings/en/reference/HB-TRF-3001?simulation=true',
    );
    expect(calls[0]!.init.method).toBe('DELETE');
  });

  it('hard cancel 503 → one wire; replay → zero', async () => {
    let deletes = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        deletes += 1;
        return new Response('', { status: 503, statusText: 'Service Unavailable' });
      }),
    );
    await expect(
      adapter.cancelTransfer('HB-TRF-3001', { idempotencyKey: 'trf-cxl-1' }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);
    await expect(
      adapter.cancelTransfer('HB-TRF-3001', { idempotencyKey: 'trf-cxl-1' }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);
    expect(deletes).toBe(1);
  });
});

describe('HotelbedsTransferAdapter (@otaip/core TransferAdapter)', () => {
  it('exposes supplierId, performs hard cancel without simulation=true, and probes healthCheck', async () => {
    const { calls } = captureFetch([
      { status: 200, body: CANCELLATION_RESPONSE },
      { status: 200, body: { status: 'OK' } },
    ]);
    const wrapper = new HotelbedsTransferAdapter({ apiKey: 'k', secret: 's' });
    expect(wrapper.supplierId).toBe('hotelbeds-transfers');

    const cancelled = await wrapper.cancelTransfer('HB-TRF-3001', {
      idempotencyKey: 'wrap-trf-cxl-1',
    });
    expect(cancelled.status).toBe('CANCELLED');
    expect(calls[0]!.url).not.toContain('simulation=true');

    const health = await wrapper.healthCheck();
    expect(health.healthy).toBe(true);
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
