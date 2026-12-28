import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import {
  PKFARE_EMPTY_PAYLOAD_SHA256,
  canonicalizePkfarePath,
  canonicalizePkfareQuery,
  signPkfareRequest,
} from '../auth.js';
import { pkfareCapabilities } from '../capabilities.js';
import {
  PKFARE_DEFAULT_BASE_URL,
  getPkfareBaseUrl,
  validatePkfareConfig,
} from '../config.js';
import { PkfareAdapter } from '../index.js';
import {
  buildPkfareBookingRequest,
  buildPkfareSearchRequest,
  mapPkfareOrderDetail,
  mapPkfareOrderStatus,
  mapPkfarePricingResponse,
  mapPkfareShoppingResponse,
} from '../mapper.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const PKFARE_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

// Public sample test vector from PKFARE Signature V2 docs (doc-338259.md).
const DOC_SAMPLE_SECRET = 'c2FtcGxlLXNlY3JldC1mb3ItZG9jcy1vbmx5LTAwMDA=';

const CONFIG = {
  baseUrl: PKFARE_DEFAULT_BASE_URL,
  partnerId: 'TestPartner+Id/Demo0000000000=',
  keyId: 'k_20261113_ab12cd34',
  secret: DOC_SAMPLE_SECRET,
  defaultCurrency: 'USD',
};

describe('PkfareAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('auto-registers in supplier registry and validates config', () => {
    expect(listSuppliers()).toContain('pkfare');
    const adapter = createAdapter('pkfare', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('pkfare');
    expect(getPkfareBaseUrl(validatePkfareConfig({ ...CONFIG, baseUrl: 'https://api.pkfare.com/' }))).toBe(
      'https://api.pkfare.com',
    );
    expect(() => validatePkfareConfig({ ...CONFIG, secret: '' })).toThrow();
  });

  it('matches the official PKFARE Signature V2 (PK2-HMAC-SHA256) test vector byte-for-byte', () => {
    const body =
      '{"search":{"adults":1,"children":0,"infants":0,"nonstop":0,"airline":"","solutions":0,"tag":"","returnTagPrice":"Y","searchAirLegs":[{"cabinClass":"","departureDate":"2026-12-28","origin":"HKG","destination":"BKK","airline":""}]}}';

    const signed = signPkfareRequest({
      path: '/json/shoppingV10',
      query: '',
      body,
      partnerId: 'TestPartner+Id/Demo0000000000=',
      keyId: 'k_20261113_ab12cd34',
      secret: DOC_SAMPLE_SECRET,
      timestamp: '1794560400',
      requestId: '1794560400000-a1b2c3d4e5f6',
    });

    expect(signed.payloadHash).toBe(
      'e3e7a58d0803494e1d7cd8963f3c0e0142d5c760f9afe771d80ef44aee6566bf',
    );
    expect(signed.signature).toBe('Z9EwIUu0dLRhEVwZrXBLdwUpPIo9JXdQys5uYf/PO/E=');
    expect(signed.headers['X-PK-Auth-Version']).toBe('2');
    expect(signed.headers['X-PK-Partner-Id']).toBe('TestPartner+Id/Demo0000000000=');
    expect(signed.headers['X-PK-Key-Id']).toBe('k_20261113_ab12cd34');
    expect(signed.headers['X-PK-Timestamp']).toBe('1794560400');
    expect(signed.headers['X-PK-Request-Id']).toBe('1794560400000-a1b2c3d4e5f6');
    expect(signed.headers['X-PK-Signature']).toBe('Z9EwIUu0dLRhEVwZrXBLdwUpPIo9JXdQys5uYf/PO/E=');
  });

  it('canonicalizes PKFARE query strings and paths per RFC 3986 rules', () => {
    expect(canonicalizePkfareQuery('')).toBe('');
    expect(canonicalizePkfareQuery('b=2&a=1')).toBe('a=1&b=2');
    expect(canonicalizePkfareQuery('b=2&B=1')).toBe('B=1&b=2');
    expect(canonicalizePkfareQuery('name=hello world')).toBe('name=hello%20world');
    expect(canonicalizePkfareQuery('c=x+y')).toBe('c=x%2By');
    expect(canonicalizePkfareQuery('a=hello&a=Z')).toBe('a=Z&a=hello');

    expect(canonicalizePkfarePath('/json/shoppingV10')).toBe('/json/shoppingV10');
    expect(() => canonicalizePkfarePath('/json/%2Fshopping')).toThrow();
    expect(() => canonicalizePkfarePath('/json/../secret')).toThrow();

    const emptySigned = signPkfareRequest({
      path: '/json/walletBalance',
      body: '',
      partnerId: CONFIG.partnerId,
      keyId: CONFIG.keyId,
      secret: CONFIG.secret,
      timestamp: '1794560400',
      requestId: '1794560400000-empty0000000',
    });
    expect(emptySigned.payloadHash).toBe(PKFARE_EMPTY_PAYLOAD_SHA256);
  });

  it('maps Shopping V10, PrecisePricing V12, PreciseBooking V8, and OrderDetail V14', () => {
    const cfg = validatePkfareConfig(CONFIG);
    const searchReq = buildPkfareSearchRequest({
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-08-05',
      returnDate: '2026-08-10',
      passengers: { adults: 2, children: 1, infants: 0 },
      cabinClass: 'business',
      directOnly: true,
      preferredAirlines: ['AI'],
    });
    expect(searchReq.search.nonstop).toBe(1);
    expect(searchReq.search.searchAirLegs).toHaveLength(2);
    expect(searchReq.search.searchAirLegs[0]?.cabinClass).toBe('Business');

    const bookReq = buildPkfareBookingRequest(
      {
        offerId: 'PK-SOL-1',
        passengers: [
          {
            type: 'adult',
            gender: 'F',
            firstName: 'Mary',
            lastName: 'Jones',
            dateOfBirth: '1993-06-22',
            nationality: 'PH',
            passportNumber: 'P111222',
            passportExpiry: '2032-06-22',
          },
        ],
        contact: { email: 'mary@example.com', phone: '+1-555-0100' },
      },
      cfg,
    );
    expect(bookReq.booking.contact.name).toBe('MaryJones');
    expect(bookReq.booking.passengers[0]?.cardType).toBe('P');
    expect(bookReq.booking.contact.mobile).toBe('15550100');

    const offers = mapPkfareShoppingResponse(
      {
        solutions: [
          {
            solutionId: 'SOL-PRIV',
            fareType: 'PRIVATE',
            currency: 'EUR',
            adtFare: 200,
            adtTax: 50,
            chdFare: 150,
            chdTax: 40,
            journeys: { journey_0: ['F1'] },
          },
        ],
        flights: [{ flightId: 'F1', segmengtIds: ['S1'] }],
        segments: [
          {
            segmentId: 'S1',
            airline: 'LH',
            flightNum: '401',
            departure: 'JFK',
            arrival: 'FRA',
            strDepartureDate: '2026-09-15',
            strDepartureTime: '16:00',
            strArrivalDate: '2026-09-16',
            strArrivalTime: '05:45',
            cabinClass: 'PremiumEconomy',
            bookingCode: 'N',
            stopover: 'BOS',
          },
        ],
      },
      { adults: 1, children: 1 },
      'USD',
    );
    expect(offers).toHaveLength(1);
    expect(offers[0]?.fareType).toBe('private');
    expect(offers[0]?.cabinClass).toBe('premium_economy');
    expect(offers[0]?.totalPrice).toEqual({ amount: '440.00', currency: 'EUR' });
    expect(offers[0]?.segments[0]?.[0]?.stops).toBe(1);
    expect(offers[0]?.refundable).toBe(false);
    expect(offers[0]?.changeable).toBe(false);

    expect(mapPkfarePricingResponse({}, 'MISS', { adults: 1 }, 'USD').available).toBe(false);

    expect(mapPkfareOrderStatus('ISSED')).toBe('ticketed');
    expect(mapPkfareOrderStatus('ISS_PRC')).toBe('confirmed');
    expect(mapPkfareOrderStatus('CNCL_REIMED')).toBe('cancelled');
    expect(mapPkfareOrderStatus('RSV_FAIL')).toBe('failed');
    expect(mapPkfareOrderStatus('TO_BE_PAID')).toBe('held');

    const detail = mapPkfareOrderDetail(
      {
        curOrderNum: 'ORD-1',
        originOrder: {
          orderStatus: 'ISSED',
          orderNum: 'ORD-1',
          pnr: 'PNR1',
          airlinePnr: 'LH99',
          payAmount: 440,
          currency: 'EUR',
          passengers: [{ firstName: 'Mary', lastName: 'Jones', ticketNum: '220-1234567890' }],
        },
      },
      'ORD-1',
      'USD',
    );
    expect(detail.status).toBe('ticketed');
    expect(detail.ticketNumbers).toEqual(['220-1234567890']);
  });

  it('sends signed X-PK-* headers and surfaces non-zero PKFARE errorCode', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ errorCode: 'B003', errorMsg: 'Illegal sign' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const adapter = new PkfareAdapter(CONFIG, { rateLimiter: false });
    await expect(
      adapter.searchFlights({
        origin: 'JFK',
        destination: 'LHR',
        departureDate: '2026-09-15',
        passengers: { adults: 1 },
      }),
    ).rejects.toMatchObject({ retryable: false, supplier: 'pkfare' });

    const sentHeaders = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(sentHeaders['X-PK-Auth-Version']).toBe('2');
    expect(sentHeaders['X-PK-Signature']).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it('passes all 9 applicable OTAIP TCK checks', async () => {
    const report = await runAdapterTck({
      supplierId: 'pkfare',
      createAdapter: (opts) => new PkfareAdapter(CONFIG, opts?.resilience),
      fixture: PKFARE_FIXTURE,
      capabilities: pkfareCapabilities,
      priceOfferId: 'PK-SOL-1001',
      bookingId: '917133223962851001',
      mutationUrlPattern: /\/json\/(preciseBooking_V8|ticketing|cancel)/,
      searchUrlPattern: /\/json\/shoppingV10/,
      supportsTicketing: true,
      supportsCancel: true,
    });

    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(9);
    expect(report.skipped).toBe(1);
  });
});
