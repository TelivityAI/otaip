import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { buildAirGatewayHeaders } from '../auth.js';
import { airGatewayCapabilities } from '../capabilities.js';
import {
  AIRGATEWAY_PROD_BASE_URL,
  AIRGATEWAY_SANDBOX_BASE_URL,
  AIRGATEWAY_SPEC_URL,
  getAirGatewayBaseUrl,
  validateAirGatewayConfig,
} from '../config.js';
import { AirGatewayAdapter } from '../index.js';
import {
  buildAirGatewayPassengers,
  buildAirShoppingRequest,
  mapAirGatewayStatus,
  mapAirShoppingOffer,
  mapOfferPriceResponse,
  mapOrderToAidmOrder,
  mapOrderToBookingStatus,
} from '../mapper.js';
import { AirGatewayOrderOperations } from '../order-operations.js';
import type { AirGatewayAirShoppingOffer, AirGatewayOrderCreateMedia } from '../types.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const AIRGATEWAY_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'agw-test-token',
  agency: 'test-agency',
  providers: 'IB,BA',
  defaultCurrency: 'EUR',
};

describe('AirGatewayAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('auto-registers in supplier registry and leaves ndc level unset', () => {
    expect(listSuppliers()).toContain('airgateway');
    const adapter = createAdapter('airgateway', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('airgateway');
    expect(airGatewayCapabilities.supportsNdcLevel).toBeUndefined();
    expect(AIRGATEWAY_SPEC_URL).toBe('https://api.airgateway.net/v1.2/swagger.json');
  });

  it('validates config and resolves sandbox/prod/custom base URLs', () => {
    const validated = validateAirGatewayConfig(CONFIG);
    expect(getAirGatewayBaseUrl(validated)).toBe(AIRGATEWAY_SANDBOX_BASE_URL);
    expect(
      getAirGatewayBaseUrl(validateAirGatewayConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(AIRGATEWAY_PROD_BASE_URL);
    expect(
      getAirGatewayBaseUrl(
        validateAirGatewayConfig({ ...CONFIG, baseUrl: 'https://proxy.example.com/v1.2/' }),
      ),
    ).toBe('https://proxy.example.com/v1.2');
    expect(() => validateAirGatewayConfig({ ...CONFIG, apiKey: '' })).toThrow();
  });

  it('builds Swagger 2.0 Authorization, Ag-Agency, and Ag-Providers headers', () => {
    const validated = validateAirGatewayConfig({
      ...CONFIG,
      searchMode: 'fast',
      requestTimeoutHeader: '15',
    });
    const full = buildAirGatewayHeaders(validated);
    expect(full['Authorization']).toBe('agw-test-token');
    expect(full['Ag-Agency']).toBe('test-agency');
    expect(full['Ag-Providers']).toBe('IB,BA');
    expect(full['AG-Search-Mode']).toBe('fast');
    expect(full['Ag-Request-Timeout']).toBe('15');

    const statusHeaders = buildAirGatewayHeaders(validated, { includeProviders: false });
    expect(statusHeaders['Ag-Providers']).toBeUndefined();
  });

  it('maps round-trip search input to AirShoppingPayload with PADIS cabin codes', () => {
    const req = buildAirShoppingRequest({
      origin: 'JFK',
      destination: 'MAD',
      departureDate: '2026-09-15',
      returnDate: '2026-09-22',
      passengers: { adults: 2, children: 1, infants: 1 },
      cabinClass: 'business',
      directOnly: true,
    });
    expect(req.originDestinations).toHaveLength(2);
    expect(req.originDestinations[0]?.departure).toEqual({
      airportCode: 'JFK',
      date: '2026-09-15',
    });
    expect(req.travelers).toEqual({ ADT: 2, CHD: 1, INF: 1 });
    expect(req.preferences?.cabin).toEqual(['C']);
    expect(req.preferences?.nonStop).toBe(true);
    expect(req.preferences?.maxStops).toEqual([0]);
  });

  it('maps AirShoppingOffer conservatively without inventing Cat 31/33 flags', () => {
    const raw: AirGatewayAirShoppingOffer = {
      offerID: 'AGW-1',
      owner: 'IB',
      price: {
        consumer: {
          currency: 'EUR',
          base: 300,
          surcharge: 10.5,
          tax: { total: 49.5 },
          total: 360,
          breakdown: [
            {
              passengerRefs: 'T1 T2',
              passengerType: 'ADT',
              base: 150,
              surcharge: 5.25,
              tax: { total: 24.75 },
              total: 180,
            },
          ],
        },
      },
      flights: [
        {
          baggageAllowance: {
            checked: [{ options: [{ quantity: 1, weight: 23, unit: 'KG' }] }],
          },
          segments: [
            {
              flightNumber: '6250',
              marketingCarrier: { airlineID: 'IB', name: 'Iberia', flightNumber: '6250' },
              operatingCarrier: { airlineID: 'AA', name: 'American', flightNumber: '6250' },
              originDestination: {
                departure: { airportCode: 'JFK', date: '2026-09-15', time: '20:00' },
                arrival: { airportCode: 'MAD', date: '2026-09-16', time: '09:10' },
              },
              equipment: { aircraftCode: '332' },
              detail: {
                stopQuantity: '1',
                stopLocations: [{ airportCode: 'BOS' }],
                classOfService: {
                  code: 'Y',
                  cabinDesignator: 'M',
                  fare: { basisCode: 'YEE', cabin: 'economy' },
                },
              },
            },
          ],
        },
      ],
    };

    const mapped = mapAirShoppingOffer(raw, 'USD');
    expect(mapped).not.toBeNull();
    expect(mapped?.totalPrice).toEqual({ amount: '360.00', currency: 'EUR' });
    expect(mapped?.fares[0]?.count).toBe(2);
    expect(mapped?.fares[0]?.fees).toEqual({ amount: '5.25', currency: 'EUR' });
    expect(mapped?.baggageAllowance).toBe('1PC');
    expect(mapped?.segments[0]?.[0]?.stops).toBe(1);
    expect(mapped?.segments[0]?.[0]?.stopLocations).toEqual(['BOS']);
    expect(mapped?.refundable).toBe(false);
    expect(mapped?.changeable).toBe(false);

    expect(mapAirShoppingOffer({ owner: 'IB' }, 'EUR')).toBeNull();
  });

  it('maps passenger documents, statuses, OfferPrice, and ticketed orders', () => {
    const passengers = buildAirGatewayPassengers({
      offerId: 'AGW-SR-1',
      passengers: [
        {
          type: 'adult',
          gender: 'F',
          firstName: 'Ada',
          lastName: 'Lovelace',
          dateOfBirth: '1990-12-10',
          passportNumber: 'P123456',
          passportExpiry: '2030-12-10',
          passportCountry: 'GB',
          nationality: 'GB',
        },
      ],
      contact: { email: 'ada@example.com', phone: '+441234567890' },
    });
    expect(passengers[0]?.data?.title).toBe('MS');
    expect(passengers[0]?.documents?.[0]?.documentType).toBe('PP');

    expect(mapAirGatewayStatus('Ticketed')).toBe('ticketed');
    expect(mapAirGatewayStatus('Expired')).toBe('cancelled');
    expect(mapAirGatewayStatus('Pending')).toBe('held');
    expect(mapAirGatewayStatus('Confirmed')).toBe('confirmed');
    expect(mapAirGatewayStatus('Failed')).toBe('failed');

    const priced = mapOfferPriceResponse(
      {
        offerID: 'AGW-OFF-1',
        shoppingResponseID: 'AGW-SR-1',
        price: { provider: { currency: 'USD', total: 499.9 } },
      },
      'EUR',
    );
    expect(priced.totalPrice).toEqual({ amount: '499.90', currency: 'USD' });
    expect(priced.available).toBe(true);

    const order: AirGatewayOrderCreateMedia = {
      id: 'AGW-ORD-1',
      owner: 'IB',
      status: 'Ticketed',
      bookingReference: { id: 'ABC123' },
      price: { consumer: { currency: 'EUR', total: 520.5 } },
      tickets: [
        {
          ticketNumber: '075-1234567890',
          dateOfIssue: '2026-09-01',
          passengerRef: 'T1',
          typeCode: 'T',
          coupons: [{ couponNumber: '1', status: 'I' }],
        },
      ],
      flights: [],
      passengers: [],
    };
    const status = mapOrderToBookingStatus(order, 'EUR');
    expect(status.ticketNumbers).toEqual(['075-1234567890']);
    expect(status.airlinePnr).toBe('ABC123');
    const aidm = mapOrderToAidmOrder(order, 'EUR');
    expect(aidm.status).toBe('ticketed');
    expect(aidm.ticketDocuments[0]?.documentType).toBe('ET');
  });

  it('throws non-retryable ConnectError on 401/403 and sends AirDocIssue on requestTicketing', async () => {
    const adapter = new AirGatewayAdapter(CONFIG, { rateLimiter: false });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('Unauthorized', { status: 401, statusText: 'Unauthorized' }),
    );
    await expect(
      adapter.searchFlights({
        origin: 'JFK',
        destination: 'MAD',
        departureDate: '2026-09-15',
        passengers: { adults: 1 },
      }),
    ).rejects.toMatchObject({ retryable: false, supplier: 'airgateway' });

    const ticketInteraction = AIRGATEWAY_FIXTURE.interactions.find(
      (i) => i.name === 'air-doc-issue',
    );
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(ticketInteraction?.response.body), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const ticketed = await adapter.requestTicketing('AGW-ORD-9001');
    expect(ticketed.status).toBe('ticketed');
    const reqInit = fetchSpy.mock.calls[1]?.[1];
    expect(JSON.parse(String(reqInit?.body))).toEqual({
      id: 'AGW-ORD-9001',
      payment: { method: 'agencyCash' },
    });
  });

  it('passes all 10 OTAIP TCK checks including OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'airgateway',
      createAdapter: (opts) => new AirGatewayAdapter(CONFIG, opts?.resilience),
      fixture: AIRGATEWAY_FIXTURE,
      capabilities: airGatewayCapabilities,
      priceOfferId: 'AGW-OFF-1001',
      bookingId: 'AGW-ORD-9001',
      mutationUrlPattern: /(OrderCreate|OrderChange|OrderCancel|AirDocIssue)/,
      searchUrlPattern: /AirShopping/,
      supportsTicketing: true,
      supportsCancel: true,
      createOrderOperations: () => new AirGatewayOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'AGW-SR-2001',
        owner: 'IB',
        totalPrice: { amount: '520.50', currencyCode: 'EUR' },
        expiresAt: '2026-09-10T18:00:00Z',
        offerItems: [],
      },
      samplePassengers: [
        { passengerId: 'T1', passengerType: 'ADT', givenName: 'Alex', surname: 'Tester' },
      ],
      samplePayment: {
        paymentId: 'PAY-1',
        method: 'invoice',
        amount: { amount: '520.50', currencyCode: 'EUR' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [
          {
            type: 'add',
            newServices: [{ serviceId: 'SVC-BAG-1', type: 'baggage', description: 'Checked bag' }],
          },
        ],
      }),
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(10);
    expect(report.skipped).toBe(0);
  });
});
