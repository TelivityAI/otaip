import { describe, expect, it } from 'vitest';
import type { ChannelCapability } from '@otaip/core';
import { BaseAdapter, type BaseAdapterResilienceConfig } from '../../base-adapter.js';
import type {
  BookingResult,
  BookingStatusResult,
  ConnectAdapter,
  CreateBookingInput,
  FlightOffer,
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import {
  VCR_REDACTED,
  runAdapterTck,
  sanitizeBody,
  sanitizeHeaders,
  sanitizeVcrFixture,
  type VcrFixture,
} from '../index.js';

const REF_FIXTURE: VcrFixture = {
  version: '1',
  supplierId: 'ref-mock',
  sanitized: true,
  interactions: [
    {
      name: 'search',
      request: { method: 'POST', urlIncludes: '/search' },
      response: {
        status: 200,
        body: {
          offers: [
            {
              offerId: 'offer-tck-1',
              supplier: 'ref-mock',
              validatingCarrier: 'BA',
              segments: [
                [
                  {
                    origin: 'JFK',
                    destination: 'LHR',
                    marketingCarrier: 'BA',
                    flightNumber: '178',
                    departure: '2026-09-15T20:00:00',
                    arrival: '2026-09-16T08:00:00',
                    cabinClass: 'economy',
                    bookingClass: 'Y',
                    stops: 0,
                  },
                ],
              ],
              fares: [
                {
                  passengerType: 'adult',
                  baseFare: { amount: '400.00', currency: 'USD' },
                  taxes: { amount: '120.50', currency: 'USD' },
                  total: { amount: '520.50', currency: 'USD' },
                  count: 1,
                },
              ],
              totalPrice: { amount: '520.50', currency: 'USD' },
              fareType: 'published',
              cabinClass: 'economy',
              refundable: false,
              changeable: true,
            },
          ],
        },
      },
    },
    {
      name: 'price',
      request: { method: 'POST', urlIncludes: '/price' },
      response: {
        status: 200,
        body: {
          offerId: 'offer-tck-1',
          supplier: 'ref-mock',
          totalPrice: { amount: '520.50', currency: 'USD' },
          fares: [],
          fareRules: { refundable: false, changeable: true },
          priceChanged: false,
          available: true,
        },
      },
    },
    {
      name: 'book',
      request: { method: 'POST', urlIncludes: '/bookings' },
      response: {
        status: 200,
        body: {
          bookingId: 'TCK-BK-1',
          supplier: 'ref-mock',
          status: 'held',
          pnr: 'ABC123',
          segments: [],
          passengers: [],
          totalPrice: { amount: '520.50', currency: 'USD' },
        },
      },
    },
    {
      name: 'ticket',
      request: { method: 'POST', urlIncludes: '/ticket' },
      response: {
        status: 200,
        body: {
          bookingId: 'TCK-BK-1',
          supplier: 'ref-mock',
          status: 'ticketed',
          ticketNumbers: ['125-1234567890'],
          segments: [],
          passengers: [],
          totalPrice: { amount: '520.50', currency: 'USD' },
        },
      },
    },
    {
      name: 'cancel',
      request: { method: 'DELETE', urlIncludes: '/bookings/' },
      response: {
        status: 200,
        body: { success: true, message: 'cancelled' },
      },
    },
    {
      name: 'health',
      request: { method: 'GET', urlIncludes: '/health' },
      response: { status: 200, body: { ok: true } },
    },
  ],
};

class ReferenceMockAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'ref-mock';
  readonly supplierName = 'Reference Mock';

  constructor(resilience?: BaseAdapterResilienceConfig) {
    super({ maxRetries: 0, baseDelayMs: 1, maxDelayMs: 5 }, resilience);
  }

  private async callJson<T>(op: string, url: string, init: RequestInit): Promise<T> {
    const res = await this.fetchWithTimeout(url, init);
    if (!res.ok) {
      throw this.wrapError(op, new Error(`${res.status} ${res.statusText}`), res.status >= 500);
    }
    return (await res.json()) as T;
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    return this.withRetry('searchFlights', async () => {
      const data = await this.callJson<{ offers: FlightOffer[] }>(
        'searchFlights',
        'https://mock.example/search',
        { method: 'POST', body: JSON.stringify(input) },
      );
      return data.offers;
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', () =>
      this.callJson<PricedItinerary>('priceItinerary', 'https://mock.example/price', {
        method: 'POST',
        body: JSON.stringify({ offerId, passengers }),
      }),
    );
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    return this.withRetry('createBooking', () =>
      this.callJson<BookingResult>('createBooking', 'https://mock.example/bookings', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    );
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', () =>
      this.callJson<BookingStatusResult>(
        'getBookingStatus',
        `https://mock.example/bookings/${bookingId}`,
        { method: 'GET' },
      ),
    );
  }

  async requestTicketing(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('requestTicketing', () =>
      this.callJson<BookingStatusResult>(
        'requestTicketing',
        `https://mock.example/ticket`,
        { method: 'POST', body: JSON.stringify({ bookingId }) },
      ),
    );
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    return this.withRetry('cancelBooking', () =>
      this.callJson<{ success: boolean; message: string }>(
        'cancelBooking',
        `https://mock.example/bookings/${bookingId}`,
        { method: 'DELETE' },
      ),
    );
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const res = await this.fetchWithTimeout('https://mock.example/health', { method: 'GET' });
      return { healthy: res.ok, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}

const REF_CAPS: ChannelCapability = {
  channelId: 'ref-mock',
  channelType: 'ndc',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ticket'],
  updatedAt: '2026-12-27',
};

describe('VCR sanitization', () => {
  it('redacts sensitive headers and body fields recursively', () => {
    const headers = sanitizeHeaders({
      Authorization: 'Bearer super-secret',
      'X-API-Key': 'key-123',
      'Content-Type': 'application/json',
    });
    expect(headers['Authorization']).toBe(VCR_REDACTED);
    expect(headers['X-API-Key']).toBe(VCR_REDACTED);
    expect(headers['Content-Type']).toBe('application/json');

    const body = sanitizeBody({
      nested: { clientSecret: 'abc', access_token: 'tok', passportNumber: 'P123456' },
      amount: '100.00',
    });
    expect(body).toEqual({
      nested: {
        clientSecret: VCR_REDACTED,
        access_token: VCR_REDACTED,
        passportNumber: VCR_REDACTED,
      },
      amount: '100.00',
    });

    const fixture = sanitizeVcrFixture({
      version: '1',
      supplierId: 'ref-mock',
      sanitized: true,
      interactions: [
        {
          name: 'token',
          request: {
            method: 'POST',
            urlIncludes: '/token',
            headers: { Authorization: 'Basic xyz' },
            body: { client_secret: 'secret' },
          },
          response: {
            status: 200,
            headers: { 'Set-Cookie': 'sid=123' },
            body: { access_token: 'real-tok', expires_in: 3600 },
          },
        },
      ],
    });
    expect(fixture.interactions[0]?.request.headers?.['Authorization']).toBe(VCR_REDACTED);
    expect((fixture.interactions[0]?.request.body as Record<string, string>)['client_secret']).toBe(
      VCR_REDACTED,
    );
    expect(fixture.interactions[0]?.response.headers?.['Set-Cookie']).toBe(VCR_REDACTED);
    expect((fixture.interactions[0]?.response.body as Record<string, unknown>)['access_token']).toBe(
      VCR_REDACTED,
    );
    expect((fixture.interactions[0]?.response.body as Record<string, unknown>)['expires_in']).toBe(
      3600,
    );
  });
});

describe('runAdapterTck', () => {
  it('passes all conformance checks against a compliant BaseAdapter', async () => {
    const report = await runAdapterTck({
      supplierId: 'ref-mock',
      createAdapter: (opts) => new ReferenceMockAdapter(opts?.resilience),
      fixture: REF_FIXTURE,
      capabilities: REF_CAPS,
      mutationUrlPattern: /\/(bookings|ticket)/,
      searchUrlPattern: /\/search/,
      supportsTicketing: true,
      supportsCancel: true,
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(9);
    expect(report.skipped).toBe(1);
  });

  it('reports capability mismatch failures clearly', async () => {
    const report = await runAdapterTck({
      supplierId: 'ref-mock',
      createAdapter: (opts) => new ReferenceMockAdapter(opts?.resilience),
      fixture: REF_FIXTURE,
      capabilities: { ...REF_CAPS, channelId: 'wrong-id' },
      mutationUrlPattern: /\/(bookings|ticket)/,
      searchUrlPattern: /\/search/,
    });

    expect(report.allPassed).toBe(false);
    const capCheck = report.checks.find((c) => c.name === 'capability_manifest');
    expect(capCheck?.passed).toBe(false);
    expect(capCheck?.error).toContain('wrong-id');
  });
});
