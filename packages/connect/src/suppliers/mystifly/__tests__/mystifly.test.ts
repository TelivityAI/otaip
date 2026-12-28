import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { MystiflyAuth } from '../auth.js';
import { mystiflyCapabilities } from '../capabilities.js';
import {
  MYSTIFLY_DEMO_BASE_URL,
  MYSTIFLY_PROD_BASE_URL,
  MYSTIFLY_SPEC_URL,
  getMystiflyBaseUrl,
  validateMystiflyConfig,
} from '../config.js';
import { MystiflyAdapter } from '../index.js';
import {
  buildMystiflyBookRequest,
  buildMystiflySearchRequest,
  mapMystiflyItineraryToOffer,
  mapMystiflyRevalidateResponse,
  mapMystiflyStatus,
  mapMystiflyTripDetails,
} from '../mapper.js';
import type { MystiflyAirTripDetailsRS, MystiflyPricedItinerary } from '../types.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const MYSTIFLY_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'demo' as const,
  accountNumber: 'MCN-001',
  userName: 'demo-user',
  password: 'demo-password',
  target: 'Test' as const,
  defaultCurrency: 'USD',
};

describe('MystiflyAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('auto-registers in supplier registry and exposes spec constants', () => {
    expect(listSuppliers()).toContain('mystifly');
    const adapter = createAdapter('mystifly', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('mystifly');
    expect(MYSTIFLY_SPEC_URL).toBe('https://restapidemo.myfarebox.com/api/docs/v1/swagger.json');
  });

  it('validates config and resolves demo/prod/custom URLs', () => {
    expect(getMystiflyBaseUrl(validateMystiflyConfig(CONFIG))).toBe(MYSTIFLY_DEMO_BASE_URL);
    expect(
      getMystiflyBaseUrl(validateMystiflyConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(MYSTIFLY_PROD_BASE_URL);
    expect(
      getMystiflyBaseUrl(
        validateMystiflyConfig({ ...CONFIG, baseUrl: 'https://tenant.myfarebox.com/' }),
      ),
    ).toBe('https://tenant.myfarebox.com');
    expect(() => validateMystiflyConfig({ ...CONFIG, accountNumber: '' })).toThrow();
  });

  it('caches CreateSession Bearer tokens and invalidates on request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({ Success: true, Data: { SessionId: 'sess-abc', SessionStatus: true } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const auth = new MystiflyAuth(validateMystiflyConfig(CONFIG));
    const t1 = await auth.getSessionToken();
    const t2 = await auth.getSessionToken();
    expect(t1).toBe('sess-abc');
    expect(t2).toBe('sess-abc');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    auth.invalidate();
    await auth.getSessionToken();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('throws non-retryable ConnectError when CreateSession rejects', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ Success: false, Message: 'Invalid credentials' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const auth = new MystiflyAuth(validateMystiflyConfig(CONFIG));
    await expect(auth.getSessionToken()).rejects.toMatchObject({
      retryable: false,
      supplier: 'mystifly',
    });
  });

  it('maps round-trip search, book request, offers, revalidate, and trip details', () => {
    const cfg = validateMystiflyConfig(CONFIG);
    const searchReq = buildMystiflySearchRequest(
      {
        origin: 'JFK',
        destination: 'DXB',
        departureDate: '2026-09-15',
        returnDate: '2026-09-25',
        passengers: { adults: 2, children: 1, infants: 1 },
        cabinClass: 'premium_economy',
        directOnly: true,
        preferredAirlines: ['EK'],
      },
      cfg,
    );
    expect(searchReq.OriginDestinationInformations).toHaveLength(2);
    expect(searchReq.PassengerTypeQuantities).toEqual([
      { Code: 'ADT', Quantity: 2 },
      { Code: 'CHD', Quantity: 1 },
      { Code: 'INF', Quantity: 1 },
    ]);
    expect(searchReq.TravelPreferences).toMatchObject({
      AirTripType: 'Return',
      CabinPreference: 'S',
      MaxStopsQuantity: 'Direct',
      VendorPreferenceCodes: ['EK'],
    });

    const bookReq = buildMystiflyBookRequest(
      {
        offerId: 'MF-FSC-9',
        idempotencyKey: 'ref-9',
        passengers: [
          {
            type: 'child',
            gender: 'F',
            firstName: 'Maya',
            lastName: 'Flyer',
            dateOfBirth: '2018-05-05',
            passportNumber: 'P987654',
            passportExpiry: '2031-05-05',
            passportCountry: 'US',
            nationality: 'US',
          },
        ],
        contact: { email: 'maya@example.com', phone: '+1 (555) 123-4567' },
      },
      cfg,
    );
    expect(bookReq.ClientReferenceNo).toBe('ref-9');
    expect(bookReq.TravelerInfo.AirTravelers[0]?.PassengerName.PassengerTitle).toBe('MISS');
    expect(bookReq.TravelerInfo.PhoneNumber).toBe('15551234567');
    expect(bookReq.TravelerInfo.AirTravelers[0]?.Passport?.PassportNumber).toBe('P987654');

    const rawItin: MystiflyPricedItinerary = {
      ValidatingAirlineCode: 'QR',
      AirItineraryPricingInfo: {
        FareSourceCode: 'FSC-QR-1',
        FareType: 'Private',
        IsRefundable: 'No',
        ItinTotalFare: {
          BaseFare: { Amount: '500', CurrencyCode: 'USD' },
          TotalTax: { Amount: '100', CurrencyCode: 'USD' },
          TotalFare: { Amount: '600', CurrencyCode: 'USD' },
        },
        PTC_FareBreakdowns: [
          {
            PassengerTypeQuantity: { Code: 'ADT', Quantity: 1 },
            PassengerFare: {
              BaseFare: { Amount: '500', CurrencyCode: 'USD' },
              Taxes: [
                { TaxCode: 'YQ', Amount: '80', CurrencyCode: 'USD' },
                { TaxCode: 'US', Amount: '20', CurrencyCode: 'USD' },
              ],
              TotalFare: { Amount: '600', CurrencyCode: 'USD' },
            },
          },
        ],
      },
      OriginDestinationOptions: [
        {
          FlightSegments: [
            {
              DepartureAirportLocationCode: 'ORD',
              ArrivalAirportLocationCode: 'DOH',
              FlightNumber: '726',
              MarketingAirlineCode: 'QR',
              CabinClassCode: 'C',
              ResBookDesigCode: 'R',
              StopQuantity: 0,
            },
          ],
        },
      ],
    };
    const offer = mapMystiflyItineraryToOffer(rawItin, 'EUR');
    expect(offer?.fareType).toBe('private');
    expect(offer?.cabinClass).toBe('business');
    expect(offer?.refundable).toBe(false);
    expect(offer?.changeable).toBe(false);
    expect(offer?.fares[0]?.taxes).toEqual({ amount: '100.00', currency: 'USD' });
    expect(mapMystiflyItineraryToOffer({}, 'USD')).toBeNull();

    const reval = mapMystiflyRevalidateResponse(
      {
        IsValid: true,
        Success: true,
        PricedItineraries: [
          {
            AirItineraryPricingInfo: {
              FareSourceCode: 'FSC-QR-1',
              IsRefundable: 'Yes',
              ItinTotalFare: { TotalFare: { Amount: '625.25', CurrencyCode: 'USD' } },
              PTC_FareBreakdowns: [
                {
                  PassengerTypeQuantity: { Code: 'ADT', Quantity: 1 },
                  PenaltiesInfo: [
                    { PenaltyType: 'Refund', Allowed: true, Amount: '100', CurrencyCode: 'USD' },
                    { PenaltyType: 'Exchange', Allowed: true, Amount: '50', CurrencyCode: 'USD' },
                  ],
                },
              ],
            },
          },
        ],
      },
      'FSC-QR-1',
      'USD',
    );
    expect(reval.fareRules.refundPenalty).toEqual({ amount: '100.00', currency: 'USD' });
    expect(reval.fareRules.changePenalty).toEqual({ amount: '50.00', currency: 'USD' });
    expect(reval.fareRules.changeable).toBe(true);

    expect(mapMystiflyStatus('Confirmed', 'Ticketed')).toBe('ticketed');
    expect(mapMystiflyStatus('Cancelled')).toBe('cancelled');
    expect(mapMystiflyStatus('Failed')).toBe('failed');
    expect(mapMystiflyStatus('Pending')).toBe('held');

    const details: MystiflyAirTripDetailsRS = {
      TravelItinerary: {
        UniqueID: 'MF99',
        BookingStatus: 'Confirmed',
        TicketStatus: 'Ticketed',
        ItineraryInfo: {
          ReservationItems: [
            {
              AirlinePNR: 'QR123',
              MarketingAirlineCode: 'QR',
              FlightNumber: '726',
              DepartureAirportLocationCode: 'ORD',
              ArrivalAirportLocationCode: 'DOH',
            },
          ],
          CustomerInfos: [
            {
              Customer: {
                PassengerType: 'ADT',
                Gender: 'M',
                PaxName: { PassengerFirstName: 'A', PassengerLastName: 'B' },
              },
              ETickets: [{ eTicketNumber: '157-1234567890' }],
            },
          ],
          TripDetailsPTC_FareBreakdowns: [
            {
              PassengerTypeQuantity: { Code: 'ADT', Quantity: 2 },
              TripDetailsPassengerFare: {
                TotalFare: { Amount: '300.50', CurrencyCode: 'USD' },
              },
            },
          ],
        },
      },
    };
    const mappedStatus = mapMystiflyTripDetails(details, 'MF99', 'USD');
    expect(mappedStatus.status).toBe('ticketed');
    expect(mappedStatus.airlinePnr).toBe('QR123');
    expect(mappedStatus.ticketNumbers).toEqual(['157-1234567890']);
    expect(mappedStatus.totalPrice).toEqual({ amount: '601.00', currency: 'USD' });
  });

  it('passes all 9 applicable OTAIP TCK checks', async () => {
    const report = await runAdapterTck({
      supplierId: 'mystifly',
      createAdapter: (opts) => new MystiflyAdapter(CONFIG, opts?.resilience),
      fixture: MYSTIFLY_FIXTURE,
      capabilities: mystiflyCapabilities,
      priceOfferId: 'MF-FSC-1001',
      bookingId: 'MF123456',
      mutationUrlPattern: /\/api\/v1\/(Book\/Flight|OrderTicket|Booking\/Cancel)/,
      authUrlPattern: /\/api\/CreateSession/,
      searchUrlPattern: /\/api\/v2\/Search\/Flight/,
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
