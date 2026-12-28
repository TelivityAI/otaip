/**
 * HotelbedsAdapter — Activities API 3.0 unit tests with mocked fetch.
 *
 * No real network. Validates:
 *   - Auth headers are attached (same SHA256 scheme as Hotels).
 *   - Path is rooted at /activity-api/3.0 (not /hotel-api/1.0).
 *   - Official wire shapes (filters array, paxes array, details/full,
 *     PUT /bookings, preconfirm, reconfirm, GET booking detail, DELETE cancel).
 *   - Money-path guarantees: 503 -> OutcomeUnknownError with exactly 1 wire call.
 *   - `@otaip/core` `HotelbedsActivityAdapter` wrapper contract.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OutcomeUnknownError } from '@otaip/core';

import { HotelbedsAdapter } from '../hotelbeds-adapter.js';
import { HotelbedsActivityAdapter } from '../activity-adapter.js';
import type {
  HotelbedsActivitiesAvailabilityResponse,
  HotelbedsActivitiesBookingResponse,
  HotelbedsActivitiesCancellationResponse,
  HotelbedsActivitiesDetailResponse,
} from '../activities-types.js';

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

const AVAIL_RESPONSE: HotelbedsActivitiesAvailabilityResponse = {
  activities: [
    {
      code: 'E-A10-000100301',
      name: 'Sagrada Família — Skip-the-Line Tour',
      description: 'Guided tour of Gaudí’s basilica with priority entry.',
      duration: 'PT1H30M',
      location: { latitude: 41.4036, longitude: 2.1744 },
      images: [
        { url: 'https://example.invalid/img/sagrada-1.jpg' },
        'https://example.invalid/img/sagrada-2.jpg',
      ],
      cancellationPolicy: 'NOR',
      modalities: [
        {
          code: 'TOUR_GUIDE|EN|1',
          name: 'English Group Tour',
          amount: '45.00',
          childAmount: '20.00',
          currency: 'EUR',
          maxPax: 25,
          schedule: ['09:00', '11:00', '14:00'],
        },
      ],
    },
  ],
};

const DETAIL_RESPONSE: HotelbedsActivitiesDetailResponse = {
  operationId: 'op-detail-1',
  activity: {
    code: 'E-A10-000100301',
    name: 'Sagrada Família — Skip-the-Line Tour',
    content: { description: 'Full factsheet description' },
    currency: 'EUR',
    modalities: [
      {
        code: 'TOUR_GUIDE|EN|1',
        name: 'English Group Tour',
        questions: [{ code: 'Q_HOTEL', text: 'Pickup hotel name?', required: true }],
        rates: [
          {
            rateCode: 'GENERIC',
            rateClass: 'NOR',
            rateDetails: [
              {
                rateKey: 'rk-act-30min-1',
                totalAmount: { amount: 90, boxOfficeAmount: 110 },
              },
            ],
          },
        ],
      },
    ],
  },
};

const BOOKING_RESPONSE: HotelbedsActivitiesBookingResponse = {
  booking: {
    reference: 'HB-ACT-9001',
    clientReference: 'OTAIP-ACT-001',
    status: 'CONFIRMED',
    voucherUrl: 'https://example.invalid/voucher/HB-ACT-9001.pdf',
  },
};

const PRECONFIRMED_BOOKING_RESPONSE: HotelbedsActivitiesBookingResponse = {
  booking: {
    reference: 'HB-ACT-9002',
    clientReference: 'OTAIP-ACT-002',
    status: 'PRECONFIRMED',
  },
};

const CANCELLATION_RESPONSE: HotelbedsActivitiesCancellationResponse = {
  booking: {
    reference: 'HB-ACT-9001',
    cancellationReference: 'CXL-HB-ACT-9001',
    status: 'CANCELLED',
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// searchActivities
// ---------------------------------------------------------------------------

describe('HotelbedsAdapter.searchActivities', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('hits /activity-api/3.0/activities/availability with official filters[] and paxes[] arrays', async () => {
    const { calls } = captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);

    await adapter.searchActivities({
      destination: 'BCN',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-03',
      paxes: { adults: 2, children: [8, 12] },
      language: 'en',
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/activities/availability',
    );
    expect(calls[0]!.init.method).toBe('POST');

    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body).toEqual({
      filters: [
        {
          searchFilterItems: [{ type: 'destination', value: 'BCN' }],
        },
      ],
      from: '2026-06-01',
      to: '2026-06-03',
      paxes: [{ age: 30 }, { age: 30 }, { age: 8 }, { age: 12 }],
      language: 'en',
    });
  });

  it('maps category to segment filter item when provided', async () => {
    const { calls } = captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);
    await adapter.searchActivities({
      destination: 'bcn',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-03',
      paxes: { adults: 1 },
      category: '3',
    });
    const body = JSON.parse(calls[0]!.init.body as string);
    expect(body.filters).toEqual([
      {
        searchFilterItems: [
          { type: 'destination', value: 'BCN' },
          { type: 'segment', value: '3' },
        ],
      },
    ]);
    expect(body.paxes).toEqual([{ age: 30 }]);
  });

  it('attaches the same SHA256 signature headers used by the Hotels API', async () => {
    const { calls } = captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);
    await adapter.searchActivities({
      destination: 'BCN',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-03',
      paxes: { adults: 2 },
    });
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['Api-key']).toBe('test-key');
    expect(headers['X-Signature']).toMatch(/^[a-f0-9]{64}$/);
    expect(headers['Accept']).toBe('application/json');
  });

  it('maps the response to the canonical ActivityOffer shape', async () => {
    captureFetch([{ status: 200, body: AVAIL_RESPONSE }]);

    const offers = await adapter.searchActivities({
      destination: 'BCN',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-03',
      paxes: { adults: 2 },
    });

    expect(offers).toHaveLength(1);
    const offer = offers[0]!;
    expect(offer.activityCode).toBe('E-A10-000100301');
    expect(offer.name).toBe('Sagrada Família — Skip-the-Line Tour');
    expect(offer.duration).toBe('PT1H30M');
    expect(offer.cancellationPolicy).toBe('NOR');
    expect(offer.location).toEqual({ latitude: 41.4036, longitude: 2.1744 });
    expect(offer.images).toEqual([
      'https://example.invalid/img/sagrada-1.jpg',
      'https://example.invalid/img/sagrada-2.jpg',
    ]);
    const m = offer.modalities[0]!;
    expect(m.code).toBe('TOUR_GUIDE|EN|1');
    expect(m.price).toEqual({ amount: '45.00', currency: 'EUR' });
    expect(m.childPrice).toEqual({ amount: '20.00', currency: 'EUR' });
    expect(m.maxPax).toBe(25);
    expect(m.schedule).toEqual(['09:00', '11:00', '14:00']);
  });

  it('aborts pre-flight when an aborted signal is supplied', async () => {
    captureFetch([]);
    const ac = new AbortController();
    ac.abort();
    await expect(
      adapter.searchActivities({
        destination: 'BCN',
        dateFrom: '2026-06-01',
        dateTo: '2026-06-03',
        paxes: { adults: 1 },
        signal: ac.signal,
      }),
    ).rejects.toThrow(/aborted/);
  });

  it('returns empty array when the response has no activities', async () => {
    captureFetch([{ status: 200, body: { activities: [] } }]);
    const offers = await adapter.searchActivities({
      destination: 'XYZ',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-03',
      paxes: { adults: 1 },
    });
    expect(offers).toEqual([]);
  });

  it('surfaces 429 as a rate-limit error after retries exhaust', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 429,
        statusText: 'Too Many Requests',
        json: () => Promise.resolve({ error: { message: 'Daily quota exceeded' } }),
      }),
    );
    await expect(
      adapter.searchActivities({
        destination: 'BCN',
        dateFrom: '2026-06-01',
        dateTo: '2026-06-03',
        paxes: { adults: 1 },
      }),
    ).rejects.toThrow(/rate limited/i);
  }, 30_000);
});

// ---------------------------------------------------------------------------
// getActivityDetails
// ---------------------------------------------------------------------------

describe('HotelbedsAdapter.getActivityDetails', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('POSTs /activities/details/full and returns rateKeys and questions', async () => {
    const { calls } = captureFetch([{ status: 200, body: DETAIL_RESPONSE }]);
    const detail = await adapter.getActivityDetails({
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-03',
      paxes: [{ age: 30 }, { age: 28 }],
      language: 'en',
    });

    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/activities/details/full',
    );
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      code: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      from: '2026-06-01',
      to: '2026-06-03',
      language: 'en',
      paxes: [{ age: 30 }, { age: 28 }],
    });
    expect(detail.rateKeys).toEqual(['rk-act-30min-1']);
    expect(detail.questions).toEqual([
      { code: 'Q_HOTEL', text: 'Pickup hotel name?', required: true },
    ]);
    expect(detail.modalities[0]!.price).toEqual({ amount: '90.00', currency: 'EUR' });
    expect(detail.modalities[0]!.boxOfficePrice).toEqual({ amount: '110.00', currency: 'EUR' });
  });

  it('POSTs /activities/details when full=false', async () => {
    const { calls } = captureFetch([{ status: 200, body: DETAIL_RESPONSE }]);
    await adapter.getActivityDetails({
      activityCode: 'E-A10-000100301',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-01',
      paxes: [{ age: 30 }],
      full: false,
    });
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/activities/details',
    );
  });
});

// ---------------------------------------------------------------------------
// bookActivity (PUT /bookings)
// ---------------------------------------------------------------------------

describe('HotelbedsAdapter.bookActivity', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('PUTs /activity-api/3.0/bookings with rateKey, from, to, paxes, language, answers', async () => {
    const { calls } = captureFetch([{ status: 200, body: BOOKING_RESPONSE }]);

    await adapter.bookActivity({
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      rateKey: 'rk-act-30min-1',
      date: '2026-06-01',
      dateTo: '2026-06-02',
      language: 'en',
      paxes: [{ age: 30 }, { age: 28 }],
      holder: { name: 'Alex', surname: 'Tester' },
      answers: [{ questionCode: 'Q_HOTEL', answer: 'Sample Hotel' }],
      clientReference: 'OTAIP-ACT-001',
    });

    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/bookings',
    );
    expect(calls[0]!.init.method).toBe('PUT');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      language: 'en',
      clientReference: 'OTAIP-ACT-001',
      holder: { name: 'Alex', surname: 'Tester' },
      activities: [
        {
          rateKey: 'rk-act-30min-1',
          from: '2026-06-01',
          to: '2026-06-02',
          paxes: [{ age: 30 }, { age: 28 }],
          answers: [{ question: { code: 'Q_HOTEL' }, answer: 'Sample Hotel' }],
        },
      ],
    });
  });

  it('falls back to activityCode + modalityCode when rateKey is omitted', async () => {
    const { calls } = captureFetch([{ status: 200, body: BOOKING_RESPONSE }]);
    await adapter.bookActivity({
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      date: '2026-06-01',
      paxes: [{ age: 30 }],
      holder: { name: 'Alex', surname: 'Tester' },
      clientReference: 'OTAIP-ACT-LEGACY',
    });
    expect(JSON.parse(calls[0]!.init.body as string).activities[0]).toEqual({
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      from: '2026-06-01',
      to: '2026-06-01',
      paxes: [{ age: 30 }],
    });
  });

  it('returns the canonical CONFIRMED response with voucherUrl', async () => {
    captureFetch([{ status: 200, body: BOOKING_RESPONSE }]);
    const result = await adapter.bookActivity({
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      rateKey: 'rk-act-1',
      date: '2026-06-01',
      paxes: [{ age: 30 }],
      holder: { name: 'Alex', surname: 'Tester' },
      clientReference: 'OTAIP-ACT-001',
    });
    expect(result).toEqual({
      bookingReference: 'HB-ACT-9001',
      status: 'CONFIRMED',
      clientReference: 'OTAIP-ACT-001',
      voucherUrl: 'https://example.invalid/voucher/HB-ACT-9001.pdf',
    });
  });

  it('503 on PUT /bookings is once-only and throws OutcomeUnknownError', async () => {
    let puts = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        puts += 1;
        return new Response('', { status: 503, statusText: 'Service Unavailable' });
      }),
    );
    const req = {
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      rateKey: 'rk-503',
      date: '2026-06-01',
      paxes: [{ age: 30 }],
      holder: { name: 'Alex', surname: 'Tester' },
      clientReference: 'OTAIP-ACT-503',
      idempotencyKey: 'act-book-503',
    };
    await expect(adapter.bookActivity(req)).rejects.toBeInstanceOf(OutcomeUnknownError);
    await expect(adapter.bookActivity(req)).rejects.toBeInstanceOf(OutcomeUnknownError);
    expect(puts).toBe(1);
  });

  it('rejects unsupported ON_REQUEST confirm status (DQ-A3 CLOSED)', async () => {
    captureFetch([
      {
        status: 200,
        body: {
          booking: {
            reference: 'HB-ACT-BAD',
            clientReference: 'OTAIP-ACT-BAD',
            status: 'ON_REQUEST',
          },
        },
      },
    ]);
    await expect(
      adapter.bookActivity({
        activityCode: 'E-A10-000100301',
        modalityCode: 'TOUR_GUIDE|EN|1',
        date: '2026-06-01',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'OTAIP-ACT-BAD',
      }),
    ).rejects.toThrow(/ON_REQUEST|unsupported status/i);
  });

  it('throws when the response has no booking object', async () => {
    captureFetch([{ status: 200, body: {} }]);
    await expect(
      adapter.bookActivity({
        activityCode: 'E-A10-000100301',
        modalityCode: 'TOUR_GUIDE|EN|1',
        date: '2026-06-01',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'OTAIP-ACT-EMPTY',
      }),
    ).rejects.toThrow(/no booking object/);
  });
});

// ---------------------------------------------------------------------------
// preconfirmActivity, reconfirmActivity, getActivityBooking
// ---------------------------------------------------------------------------

describe('HotelbedsAdapter — preconfirm / reconfirm / getActivityBooking', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('preconfirmActivity PUTs /bookings/preconfirm and preserves PRECONFIRMED', async () => {
    const { calls } = captureFetch([{ status: 200, body: PRECONFIRMED_BOOKING_RESPONSE }]);
    const res = await adapter.preconfirmActivity({
      activityCode: 'E-A10-000100301',
      modalityCode: 'TOUR_GUIDE|EN|1',
      rateKey: 'rk-pre-1',
      date: '2026-06-01',
      paxes: [{ age: 30 }],
      holder: { name: 'Alex', surname: 'Tester' },
      clientReference: 'OTAIP-ACT-002',
      idempotencyKey: 'act-pre-1',
    });
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/bookings/preconfirm',
    );
    expect(calls[0]!.init.method).toBe('PUT');
    expect(res.status).toBe('PRECONFIRMED');
  });

  it('reconfirmActivity PUTs /bookings/reconfirm with language and reference', async () => {
    const { calls } = captureFetch([{ status: 200, body: BOOKING_RESPONSE }]);
    const res = await adapter.reconfirmActivity('HB-ACT-9002', {
      language: 'en',
      idempotencyKey: 'act-re-1',
    });
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/bookings/reconfirm',
    );
    expect(calls[0]!.init.method).toBe('PUT');
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({
      language: 'en',
      reference: 'HB-ACT-9002',
    });
    expect(res.status).toBe('CONFIRMED');
  });

  it('503 on preconfirm/reconfirm throws OutcomeUnknownError after 1 wire call', async () => {
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        return new Response('', { status: 503, statusText: 'Service Unavailable' });
      }),
    );
    await expect(
      adapter.preconfirmActivity({
        activityCode: 'E-A10-000100301',
        modalityCode: 'M1',
        rateKey: 'rk-pre-503',
        date: '2026-06-01',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'OTAIP-PRE-503',
        idempotencyKey: 'act-pre-503',
      }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);
    expect(calls).toBe(1);

    await expect(
      adapter.reconfirmActivity('HB-ACT-503', { idempotencyKey: 'act-re-503' }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);
    expect(calls).toBe(2);
  });

  it('getActivityBooking GETs /bookings/{language}/{reference}', async () => {
    const { calls } = captureFetch([{ status: 200, body: BOOKING_RESPONSE }]);
    const res = await adapter.getActivityBooking('HB-ACT-9001', { language: 'en' });
    expect(calls[0]!.url).toBe(
      'https://api.test.hotelbeds.com/activity-api/3.0/bookings/en/HB-ACT-9001',
    );
    expect(calls[0]!.init.method).toBe('GET');
    expect(res.bookingReference).toBe('HB-ACT-9001');
  });
});

// ---------------------------------------------------------------------------
// cancelActivity
// ---------------------------------------------------------------------------

describe('HotelbedsAdapter.cancelActivity', () => {
  let adapter: HotelbedsAdapter;
  beforeEach(() => {
    adapter = new HotelbedsAdapter({ apiKey: 'test-key', secret: 'test-secret' });
  });

  it('SIMULATION hits documented DELETE path with cancellationFlag', async () => {
    const { calls } = captureFetch([{ status: 200, body: CANCELLATION_RESPONSE }]);
    const result = await adapter.cancelActivity('HB-ACT-9001', 'SIMULATION');
    expect(result).toEqual({
      status: 'CANCELLED',
      cancellationReference: 'CXL-HB-ACT-9001',
    });
    expect(calls[0]!.url).toContain(
      '/activity-api/3.0/bookings/en/HB-ACT-9001?cancellationFlag=SIMULATION',
    );
    expect(calls[0]!.init.method).toBe('DELETE');
  });

  it('CANCELLATION 503 → one wire; replay → zero', async () => {
    let deletes = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        deletes += 1;
        return new Response('', { status: 503, statusText: 'Service Unavailable' });
      }),
    );
    await expect(
      adapter.cancelActivity('HB-ACT-9001', 'CANCELLATION', {
        idempotencyKey: 'act-cxl-1',
      }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);
    await expect(
      adapter.cancelActivity('HB-ACT-9001', 'CANCELLATION', {
        idempotencyKey: 'act-cxl-1',
      }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);
    expect(deletes).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// HotelbedsActivityAdapter (@otaip/core wrapper)
// ---------------------------------------------------------------------------

describe('HotelbedsActivityAdapter (@otaip/core ActivityAdapter)', () => {
  it('exposes supplierId, wraps cancelActivity with CANCELLATION flag, and probes healthCheck', async () => {
    const { calls } = captureFetch([
      { status: 200, body: CANCELLATION_RESPONSE },
      { status: 200, body: { status: 'OK' } },
    ]);
    const wrapper = new HotelbedsActivityAdapter({ apiKey: 'k', secret: 's' });
    expect(wrapper.supplierId).toBe('hotelbeds-activities');

    const cancelled = await wrapper.cancelActivity('HB-ACT-9001', {
      idempotencyKey: 'wrap-cxl-1',
    });
    expect(cancelled.status).toBe('CANCELLED');
    expect(calls[0]!.url).toContain('cancellationFlag=CANCELLATION');

    const health = await wrapper.healthCheck();
    expect(health.healthy).toBe(true);
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// Cancellation policy normalisation (NRF default for unknown values)
// ---------------------------------------------------------------------------

describe('HotelbedsAdapter Activities — cancellation policy fallback', () => {
  it('defaults unknown policy strings to NRF (safe fallback; NOR/NRF documented — DQ-A5 CLOSED)', async () => {
    captureFetch([
      {
        status: 200,
        body: {
          activities: [
            {
              code: 'E-A10-000100302',
              name: 'Mystery Tour',
              cancellationPolicy: 'WEIRD-NEW-CODE',
              modalities: [{ code: 'M1', amount: '10.00', currency: 'EUR' }],
            },
          ],
        },
      },
    ]);
    const adapter = new HotelbedsAdapter({ apiKey: 'k', secret: 's' });
    const offers = await adapter.searchActivities({
      destination: 'BCN',
      dateFrom: '2026-06-01',
      dateTo: '2026-06-02',
      paxes: { adults: 1 },
    });
    expect(offers[0]!.cancellationPolicy).toBe('NRF');
  });
});
