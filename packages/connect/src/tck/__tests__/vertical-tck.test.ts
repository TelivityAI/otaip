import { describe, expect, it } from 'vitest';
import type {
  ActivitiesChannelCapability,
  ActivityAdapter,
  CarChannelCapability,
  CarRentalAdapter,
  CruiseAdapter,
  CruiseChannelCapability,
  EventTicketingAdapter,
  EventTicketingChannelCapability,
  InsuranceAdapter,
  InsuranceChannelCapability,
  LodgingAdapter,
  LodgingChannelCapability,
  RailAdapter,
  RailChannelCapability,
  TransferAdapter,
  TransfersChannelCapability,
} from '@otaip/core';
import {
  MockPaymentProviderAdapter,
  PciPayloadViolationError,
  assertTokenOnlyPayload,
  type PaymentAuthorizeRequest,
  type PaymentProviderAdapter,
} from '../../pipeline/payment-provider.js';
import { MoneyPathError } from '@otaip/core';
import { assertMoneyAmount, withVcrFetch } from '../shared.js';
import {
  VCR_REDACTED,
  createVcrFetch,
  runActivityAdapterTck,
  runCarAdapterTck,
  runCruiseAdapterTck,
  runEventTicketingAdapterTck,
  runInsuranceAdapterTck,
  runLodgingAdapterTck,
  runPaymentProviderTck,
  runRailAdapterTck,
  runTransferAdapterTck,
  sanitizeBody,
  sanitizeHeaders,
  sanitizeVcrFixture,
  sanitizeXml,
  type VcrFixture,
} from '../index.js';

function makeFixture(supplierId: string): VcrFixture {
  return {
    version: '1',
    supplierId,
    sanitized: true,
    interactions: [
      {
        name: 'search',
        request: { method: 'POST', urlIncludes: '/search' },
        response: { status: 200, body: { ok: true } },
      },
      {
        name: 'book',
        request: { method: 'POST', urlIncludes: '/book' },
        response: { status: 200, body: { id: 'BK-1' } },
      },
      {
        name: 'cancel',
        request: { method: 'DELETE', urlIncludes: '/book/' },
        response: { status: 200, body: { status: 'cancelled' } },
      },
      {
        name: 'health',
        request: { method: 'GET', urlIncludes: '/health' },
        response: { status: 200, body: { ok: true } },
      },
    ],
  };
}

async function probe(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  return res;
}

async function healthProbe(): Promise<{ healthy: boolean; latencyMs: number }> {
  const start = Date.now();
  try {
    const res = await fetch('https://mock.example/health', { method: 'GET' });
    return { healthy: res.ok, latencyMs: Date.now() - start };
  } catch {
    return { healthy: false, latencyMs: Date.now() - start };
  }
}

describe('hardened VCR PII/PCI and XML redaction', () => {
  it('redacts dob, date_of_birth, track1, track2, and security_code recursively', () => {
    const cleaned = sanitizeBody({
      traveler: {
        dob: '1990-01-15',
        date_of_birth: '1990-01-15',
        dateOfBirth: '1990-01-15',
        givenName: 'Alex',
      },
      card: {
        track1: '%B4111^TEST^/',
        track2: ';4111=2612?',
        security_code: '123',
        securityCode: '456',
        cvv2: '789',
        cvc2: '012',
        brand: 'VI',
      },
    });

    expect(cleaned).toEqual({
      traveler: {
        dob: VCR_REDACTED,
        date_of_birth: VCR_REDACTED,
        dateOfBirth: VCR_REDACTED,
        givenName: 'Alex',
      },
      card: {
        track1: VCR_REDACTED,
        track2: VCR_REDACTED,
        security_code: VCR_REDACTED,
        securityCode: VCR_REDACTED,
        cvv2: VCR_REDACTED,
        cvc2: VCR_REDACTED,
        brand: 'VI',
      },
    });
  });

  it('redacts sensitive XML elements and attributes while preserving structure', () => {
    const xml =
      '<SOAP><Header Token="tok-123" api_key=\'ak-456\'><ns:Password>secret-pw</ns:Password></Header>' +
      '<Body><CardNumber>4111111111111111</CardNumber><SecurityCode>999</SecurityCode>' +
      '<Track1>%B4111^TEST^/</Track1><Track2>;4111=2612?</Track2>' +
      '<DateOfBirth>1990-01-15</DateOfBirth><DOB>1991-02-03</DOB>' +
      '<AirlineCode>BA</AirlineCode></Body></SOAP>';

    const sanitized = sanitizeXml(xml);
    expect(sanitized).toContain(`Token="${VCR_REDACTED}"`);
    expect(sanitized).toContain(`api_key='${VCR_REDACTED}'`);
    expect(sanitized).toContain(`<ns:Password>${VCR_REDACTED}</ns:Password>`);
    expect(sanitized).toContain(`<CardNumber>${VCR_REDACTED}</CardNumber>`);
    expect(sanitized).toContain(`<SecurityCode>${VCR_REDACTED}</SecurityCode>`);
    expect(sanitized).toContain(`<Track1>${VCR_REDACTED}</Track1>`);
    expect(sanitized).toContain(`<Track2>${VCR_REDACTED}</Track2>`);
    expect(sanitized).toContain(`<DateOfBirth>${VCR_REDACTED}</DateOfBirth>`);
    expect(sanitized).toContain(`<DOB>${VCR_REDACTED}</DOB>`);
    expect(sanitized).toContain('<AirlineCode>BA</AirlineCode>');
  });

  it('sanitizes XML string bodies inside sanitizeVcrFixture', () => {
    const fixture = sanitizeVcrFixture({
      version: '1',
      supplierId: 'xml-mock',
      sanitized: true,
      interactions: [
        {
          name: 'order',
          request: {
            method: 'POST',
            urlIncludes: '/order',
            body: '<Order><PassportNumber>P987654</PassportNumber><Amount>100.00</Amount></Order>',
          },
          response: {
            status: 200,
            body: '<Resp><AccessToken>abc-token</AccessToken><Status>OK</Status></Resp>',
          },
        },
      ],
    });

    expect(fixture.interactions[0]?.request.body).toBe(
      `<Order><PassportNumber>${VCR_REDACTED}</PassportNumber><Amount>100.00</Amount></Order>`,
    );
    expect(fixture.interactions[0]?.response.body).toBe(
      `<Resp><AccessToken>${VCR_REDACTED}</AccessToken><Status>OK</Status></Resp>`,
    );
  });

  it('redacts nested XML subtrees, CDATA, comments, and BinarySecurityToken and fails closed on malformed XML', () => {
    const complexXml =
      '<SOAP><wsse:BinarySecurityToken><![CDATA[secret-bst]]></wsse:BinarySecurityToken>' +
      '<SecurityToken><!-- comment --><Nested><Value>top-secret</Value></Nested></SecurityToken>' +
      '<Public>keep-me</Public></SOAP>';

    const redacted = sanitizeXml(complexXml);
    expect(redacted).toContain(
      `<wsse:BinarySecurityToken>${VCR_REDACTED}</wsse:BinarySecurityToken>`,
    );
    expect(redacted).toContain(`<SecurityToken>${VCR_REDACTED}</SecurityToken>`);
    expect(redacted).not.toContain('secret-bst');
    expect(redacted).not.toContain('top-secret');
    expect(redacted).toContain('<Public>keep-me</Public>');

    expect(() => sanitizeXml('<SOAP><Password>unclosed-secret</SOAP>')).toThrow(
      /Malformed XML.*unclosed/i,
    );
    expect(() => sanitizeXml('<SOAP><Token><![CDATA[unclosed')).toThrow(
      /Malformed XML.*unclosed/i,
    );
  });

  it('redacts vertical auth headers case-insensitively and preserves non-sensitive headers', () => {
    const cleaned = sanitizeHeaders({
      'X-Token': 'tok-123',
      'x-signature': 'sig-abc',
      'Api-Key': 'key-456',
      'X-API-Key': 'key-789',
      'X-Holibob-Signature': 'hb-sig',
      'X-Holibob-Date': '2026-12-28T00:00:00Z',
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });

    expect(cleaned).toEqual({
      'X-Token': VCR_REDACTED,
      'x-signature': VCR_REDACTED,
      'Api-Key': VCR_REDACTED,
      'X-API-Key': VCR_REDACTED,
      'X-Holibob-Signature': VCR_REDACTED,
      'X-Holibob-Date': VCR_REDACTED,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    });
  });

  it('redacts contact PII and API secret keys while preserving non-PII fields', () => {
    const cleaned = sanitizeBody({
      holder: {
        email: 'guest@example.invalid',
        phone: '+1-555-0100',
        telephone: '+1-555-0101',
        telephones: ['+1-555-0102'],
        address: '123 Main St',
        street: 'Main St',
        zip_code: '60601',
        zipCode: '60602',
        postal_code: 'SW1A 1AA',
        postalCode: 'SW1A 2AA',
        country: 'US',
        city: 'Chicago',
      },
      auth: {
        api_key: 'k1',
        apiKey: 'k2',
        api_secret: 's1',
        apiSecret: 's2',
        x_token: 't1',
        x_signature: 'sig1',
        signature: 'sig2',
        status: 'confirmed',
        price: { amount: '99.00', currency: 'USD' },
      },
    });

    expect(cleaned).toEqual({
      holder: {
        email: VCR_REDACTED,
        phone: VCR_REDACTED,
        telephone: VCR_REDACTED,
        telephones: VCR_REDACTED,
        address: VCR_REDACTED,
        street: VCR_REDACTED,
        zip_code: VCR_REDACTED,
        zipCode: VCR_REDACTED,
        postal_code: VCR_REDACTED,
        postalCode: VCR_REDACTED,
        country: 'US',
        city: 'Chicago',
      },
      auth: {
        api_key: VCR_REDACTED,
        apiKey: VCR_REDACTED,
        api_secret: VCR_REDACTED,
        apiSecret: VCR_REDACTED,
        x_token: VCR_REDACTED,
        x_signature: VCR_REDACTED,
        signature: VCR_REDACTED,
        status: 'confirmed',
        price: { amount: '99.00', currency: 'USD' },
      },
    });
  });
});

describe('TCK shared helper safety', () => {
  it('rejects non-string numeric amounts in assertMoneyAmount', () => {
    expect(() =>
      assertMoneyAmount({ amount: 125.5 as unknown as string, currency: 'USD' }, 'price'),
    ).toThrow(/decimal string/i);
    expect(() =>
      assertMoneyAmount({ amount: '125.50', currency: 840 as unknown as string }, 'price'),
    ).toThrow(/string/i);
  });

  it('serializes overlapping withVcrFetch calls without leaking fetch state', async () => {
    const realFetch = globalThis.fetch;
    const vcrA = createVcrFetch({
      version: '1',
      supplierId: 'a',
      sanitized: true,
      interactions: [
        {
          name: 'a',
          request: { method: 'GET', urlIncludes: '/who' },
          response: { status: 200, body: { who: 'A' } },
        },
      ],
    });
    const vcrB = createVcrFetch({
      version: '1',
      supplierId: 'b',
      sanitized: true,
      interactions: [
        {
          name: 'b',
          request: { method: 'GET', urlIncludes: '/who' },
          response: { status: 200, body: { who: 'B' } },
        },
      ],
    });

    const [resA, resB] = await Promise.all([
      withVcrFetch(vcrA, async () => {
        await new Promise((r) => setTimeout(r, 20));
        const r = await fetch('https://mock.example/who');
        return ((await r.json()) as { who: string }).who;
      }),
      withVcrFetch(vcrB, async () => {
        const r = await fetch('https://mock.example/who');
        return ((await r.json()) as { who: string }).who;
      }),
    ]);

    expect(resA).toBe('A');
    expect(resB).toBe('B');
    expect(globalThis.fetch).toBe(realFetch);
  });
});

describe('vertical TCK runners', () => {
  it('passes runLodgingAdapterTck', async () => {
    const supplierId = 'mock-lodging';
    const capabilities: LodgingChannelCapability = {
      channelId: supplierId,
      channelKind: 'bedbank',
      supportedMarkets: ['US'],
      supportedFunctions: ['availability', 'book', 'cancel'],
      setsRetailPrice: false,
      updatedAt: '2026-12-27',
    };
    const createAdapter = (): LodgingAdapter => ({
      supplierId,
      supplierName: 'Mock Lodging',
      async searchHotels() {
        await probe('https://mock.example/search', { method: 'POST' });
        return [
          {
            propertyId: 'prop-1',
            supplierId,
            propertyName: 'Test Hotel',
            rates: [
              {
                rateKey: 'rk-1',
                totalPrice: { amount: '240.00', currency: 'USD' },
              },
            ],
          },
        ];
      },
      async bookHotel(req) {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          bookingReference: 'HTL-1',
          supplierId,
          status: 'confirmed',
          clientReference: req.clientReference,
          totalPrice: { amount: '240.00', currency: 'USD' },
        };
      },
      async cancelHotelBooking(ref) {
        await probe(`https://mock.example/book/${ref}`, { method: 'DELETE' });
        return { bookingReference: ref, status: 'cancelled' };
      },
      healthCheck: healthProbe,
    });

    const report = await runLodgingAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runRailAdapterTck', async () => {
    const supplierId = 'mock-rail';
    const capabilities: RailChannelCapability = {
      channelId: supplierId,
      channelKind: 'rail-aggregator',
      supportedMarkets: ['EU'],
      supportedFunctions: ['search', 'book', 'cancel'],
      updatedAt: '2026-12-27',
    };
    const createAdapter = (): RailAdapter => ({
      supplierId,
      supplierName: 'Mock Rail',
      async searchRail() {
        await probe('https://mock.example/search', { method: 'POST' });
        return [
          {
            offerId: 'rail-1',
            supplierId,
            origin: { code: 'FRPAR' },
            destination: { code: 'GBLON' },
            departure: '2026-09-15T09:00:00Z',
            arrival: '2026-09-15T11:30:00Z',
            totalPrice: { amount: '129.00', currency: 'EUR' },
          },
        ];
      },
      async bookRail() {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          bookingId: 'RL-1',
          supplierId,
          status: 'confirmed',
          totalPrice: { amount: '129.00', currency: 'EUR' },
        };
      },
      async cancelRail(id) {
        await probe(`https://mock.example/book/${id}`, { method: 'DELETE' });
        return { bookingId: id, status: 'cancelled' };
      },
      healthCheck: healthProbe,
    });

    const report = await runRailAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runCarAdapterTck', async () => {
    const supplierId = 'mock-car';
    const capabilities: CarChannelCapability = {
      channelId: supplierId,
      channelKind: 'car-aggregator',
      supportedMarkets: ['US'],
      supportedFunctions: ['search', 'book', 'cancel'],
      updatedAt: '2026-12-27',
    };
    const carDetails = {
      name: 'Compact Sedan',
      category: 'compact',
      type: 'four_door',
      transmission: 'automatic' as const,
      fuel: 'petrol',
      acrissCode: 'CDAR',
      maxPassengers: 4,
      baggage: { small: 1, large: 1 },
      airConditioning: true,
      images: [],
    };
    const location = { address: 'JFK Terminal', latitude: 40.6413, longitude: -73.7781 };
    const createAdapter = (): CarRentalAdapter => ({
      supplierId,
      supplierName: 'Mock Car',
      async searchCars() {
        await probe('https://mock.example/search', { method: 'POST' });
        return {
          searchId: 'cs-1',
          rates: [
            {
              rateId: 'cr-1',
              searchId: 'cs-1',
              car: carDetails,
              supplier: { name: 'Mock Car Co' },
              pickupLocation: location,
              dropoffLocation: location,
              baseAmount: { amount: '100.00', currency: 'USD' },
              totalAmount: { amount: '115.50', currency: 'USD' },
              paymentType: 'prepaid',
            },
          ],
        };
      },
      async bookCar() {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          bookingId: 'CAR-1',
          status: 'confirmed',
          reference: 'REF-CAR-1',
          confirmedAt: '2026-12-27T00:00:00Z',
          car: carDetails,
          supplier: { name: 'Mock Car Co' },
          pickupLocation: location,
          dropoffLocation: location,
          totalAmount: { amount: '115.50', currency: 'USD' },
        };
      },
      async cancelCarBooking(id) {
        await probe(`https://mock.example/book/${id}`, { method: 'DELETE' });
        return { status: 'cancelled', cancelledAt: '2026-12-27T01:00:00Z' };
      },
      healthCheck: healthProbe,
    });

    const report = await runCarAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runTransferAdapterTck', async () => {
    const supplierId = 'mock-transfer';
    const capabilities: TransfersChannelCapability = {
      channelId: supplierId,
      channelKind: 'transfers-aggregator',
      supportedMarkets: ['GB'],
      supportedFunctions: ['availability', 'book', 'cancel'],
      setsRetailPrice: false,
      supportsOnRequest: false,
      supportsRoundTrip: false,
      updatedAt: '2026-12-27',
    };
    const createAdapter = (): TransferAdapter => ({
      supplierId,
      supplierName: 'Mock Transfer',
      async searchTransfers() {
        await probe('https://mock.example/search', { method: 'POST' });
        return [
          {
            transferCode: 'trf-1',
            transferType: 'PRIVATE',
            vehicleType: 'Sedan',
            maxPassengers: 3,
            price: { amount: '65.00', currency: 'GBP' },
            pickupInfo: { location: 'LHR', time: '12:00' },
            dropoffInfo: { location: 'Central London', estimatedTime: '12:55' },
            cancellationPolicy: 'Free cancel 24h prior',
          },
        ];
      },
      async bookTransfer(req) {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          bookingReference: 'TRF-1',
          status: 'CONFIRMED',
          clientReference: req.clientReference,
          pickupDetails: { location: 'LHR', time: '12:00' },
        };
      },
      async cancelTransfer(ref) {
        await probe(`https://mock.example/book/${ref}`, { method: 'DELETE' });
        return { status: 'CANCELLED', cancellationReference: 'CNL-TRF-1' };
      },
      healthCheck: healthProbe,
    });

    const report = await runTransferAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runActivityAdapterTck', async () => {
    const supplierId = 'mock-activity';
    const capabilities: ActivitiesChannelCapability = {
      channelId: supplierId,
      channelKind: 'activities-ota',
      supportedMarkets: ['FR'],
      supportedFunctions: ['availability', 'book', 'cancel'],
      setsRetailPrice: false,
      supportsOnRequest: false,
      updatedAt: '2026-12-27',
    };
    const createAdapter = (): ActivityAdapter => ({
      supplierId,
      supplierName: 'Mock Activity',
      async searchActivities() {
        await probe('https://mock.example/search', { method: 'POST' });
        return [
          {
            activityCode: 'act-1',
            name: 'City Tour',
            description: 'Guided walk',
            modalities: [
              {
                code: 'mod-1',
                name: 'Standard',
                price: { amount: '45.00', currency: 'EUR' },
                maxPax: 10,
              },
            ],
            duration: '2h',
            location: { latitude: 48.8566, longitude: 2.3522 },
            images: [],
            cancellationPolicy: 'NOR',
          },
        ];
      },
      async bookActivity(req) {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          bookingReference: 'ACT-1',
          status: 'CONFIRMED',
          clientReference: req.clientReference,
        };
      },
      async cancelActivity(ref) {
        await probe(`https://mock.example/book/${ref}`, { method: 'DELETE' });
        return { status: 'CANCELLED', cancellationReference: 'CNL-ACT-1' };
      },
      healthCheck: healthProbe,
    });

    const report = await runActivityAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runCruiseAdapterTck', async () => {
    const supplierId = 'mock-cruise';
    const capabilities: CruiseChannelCapability = {
      channelId: supplierId,
      channelKind: 'cruise-aggregator',
      supportedMarkets: ['US'],
      supportedFunctions: ['search', 'book', 'cancel'],
      updatedAt: '2026-12-27',
    };
    const createAdapter = (): CruiseAdapter => ({
      supplierId,
      supplierName: 'Mock Cruise',
      async searchSailings() {
        await probe('https://mock.example/search', { method: 'POST' });
        return [
          {
            sailingId: 'sail-1',
            supplierId,
            cruiseLine: 'Sample Line',
            shipName: 'Sample Ship',
            embarkationDate: '2026-10-10',
            nights: 7,
            totalPrice: { amount: '1500.00', currency: 'USD' },
          },
        ];
      },
      async bookSailing() {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          bookingId: 'CRZ-1',
          supplierId,
          status: 'confirmed',
          totalPrice: { amount: '1500.00', currency: 'USD' },
        };
      },
      async cancelCruiseBooking(id) {
        await probe(`https://mock.example/book/${id}`, { method: 'DELETE' });
        return { bookingId: id, status: 'cancelled' };
      },
      healthCheck: healthProbe,
    });

    const report = await runCruiseAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runInsuranceAdapterTck', async () => {
    const supplierId = 'mock-insurance';
    const capabilities: InsuranceChannelCapability = {
      channelId: supplierId,
      channelKind: 'insurance-direct',
      supportedMarkets: ['US'],
      supportedFunctions: ['quote', 'purchase', 'cancel'],
      updatedAt: '2026-12-27',
    };
    const createAdapter = (): InsuranceAdapter => ({
      supplierId,
      supplierName: 'Mock Insurance',
      async quoteInsurance() {
        await probe('https://mock.example/search', { method: 'POST' });
        return [
          {
            quoteId: 'ins-q-1',
            supplierId,
            planName: 'Basic Cover',
            premium: { amount: '49.95', currency: 'USD' },
          },
        ];
      },
      async purchasePolicy() {
        await probe('https://mock.example/book', { method: 'POST' });
        return {
          policyId: 'POL-1',
          supplierId,
          status: 'active',
          premium: { amount: '49.95', currency: 'USD' },
        };
      },
      async cancelPolicy(id) {
        await probe(`https://mock.example/book/${id}`, { method: 'DELETE' });
        return { policyId: id, status: 'cancelled' };
      },
      healthCheck: healthProbe,
    });

    const report = await runInsuranceAdapterTck({
      supplierId,
      createAdapter,
      fixture: makeFixture(supplierId),
      capabilities,
      mutationUrlPattern: /\/book/,
      supportsCancel: true,
    });
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(6);
  });

  it('passes runPaymentProviderTck for MockPaymentProviderAdapter and HTTP-backed PSP', async () => {
    const inMemoryReport = await runPaymentProviderTck({
      providerId: 'mock-psp',
      createProvider: () => new MockPaymentProviderAdapter({ providerId: 'mock-psp' }),
    });
    expect(inMemoryReport.failed).toBe(0);
    expect(inMemoryReport.allPassed).toBe(true);
    expect(inMemoryReport.passed).toBe(4);
    expect(inMemoryReport.skipped).toBe(1);

    const fixture: VcrFixture = {
      version: '1',
      supplierId: 'http-psp',
      sanitized: true,
      interactions: [
        {
          name: 'authorize',
          request: { method: 'POST', urlIncludes: '/payments' },
          response: { status: 200, body: { id: 'tx-1' } },
        },
      ],
    };

    const httpProviderFactory = (): PaymentProviderAdapter => {
      const inner = new MockPaymentProviderAdapter({ providerId: 'http-psp' });
      const seenAuth = new Map<string, Awaited<ReturnType<PaymentProviderAdapter['authorize']>>>();
      return {
        providerId: 'http-psp',
        async authorize(req: PaymentAuthorizeRequest) {
          assertTokenOnlyPayload(req, 'authorize');
          const cached = seenAuth.get(req.idempotencyKey);
          if (cached) return cached;
          await probe('https://mock.example/payments', { method: 'POST' });
          const res = await inner.authorize(req);
          seenAuth.set(req.idempotencyKey, res);
          return res;
        },
        capture: (req) => inner.capture(req),
        void: (req) => inner.void(req),
        refund: (req) => inner.refund(req),
        verifyWebhook: (input) => inner.verifyWebhook(input),
      };
    };

    const httpReport = await runPaymentProviderTck({
      providerId: 'http-psp',
      createProvider: httpProviderFactory,
      fixture,
      mutationUrlPattern: /\/payments/,
    });
    expect(httpReport.failed).toBe(0);
    expect(httpReport.allPassed).toBe(true);
    expect(httpReport.passed).toBe(5);
    expect(httpReport.skipped).toBe(0);
  });

  it('rejects non-PCI MoneyPathError and intercepted outbound calls during PCI check, and accepts custom webhookFixture', async () => {
    const fakeFailureReport = await runPaymentProviderTck({
      providerId: 'bad-pci-psp',
      createProvider: () => {
        const inner = new MockPaymentProviderAdapter({ providerId: 'bad-pci-psp' });
        return {
          providerId: 'bad-pci-psp',
          async authorize() {
            throw new MoneyPathError('unrelated lookup failure');
          },
          capture: (req) => inner.capture(req),
          void: (req) => inner.void(req),
          refund: (req) => inner.refund(req),
          verifyWebhook: (input) => inner.verifyWebhook(input),
        };
      },
    });
    const pciCheck = fakeFailureReport.checks.find((c) => c.name === 'pci_token_only');
    expect(pciCheck?.passed).toBe(false);
    expect(pciCheck?.error).toContain('PciPayloadViolationError');

    // Without a fixture, an outbound fetch during PCI check must be intercepted and counted.
    const leakingCallReport = await runPaymentProviderTck({
      providerId: 'leaking-psp',
      createProvider: () => {
        const inner = new MockPaymentProviderAdapter({ providerId: 'leaking-psp' });
        return {
          providerId: 'leaking-psp',
          async authorize() {
            await fetch('https://real-psp.example.invalid/charge', { method: 'POST' });
            throw new PciPayloadViolationError('too late');
          },
          capture: (req) => inner.capture(req),
          void: (req) => inner.void(req),
          refund: (req) => inner.refund(req),
          verifyWebhook: (input) => inner.verifyWebhook(input),
        };
      },
    });
    const leakPciCheck = leakingCallReport.checks.find((c) => c.name === 'pci_token_only');
    expect(leakPciCheck?.passed).toBe(false);
    expect(leakPciCheck?.error).toContain('0 outbound wire calls');

    // Custom provider-specific webhook format succeeds via webhookFixture.
    const customWebhookReport = await runPaymentProviderTck({
      providerId: 'custom-wh-psp',
      createProvider: () => {
        const inner = new MockPaymentProviderAdapter({ providerId: 'custom-wh-psp' });
        return {
          providerId: 'custom-wh-psp',
          authorize: (req) => inner.authorize(req),
          capture: (req) => inner.capture(req),
          void: (req) => inner.void(req),
          refund: (req) => inner.refund(req),
          verifyWebhook: ({ payload, signature }) => ({
            valid:
              signature === 'custom-sig-ok' &&
              (typeof payload === 'string' ? payload : Buffer.from(payload).toString('utf8')) ===
                '{"custom":true}',
          }),
        };
      },
      webhookFixture: {
        payload: '{"custom":true}',
        signature: 'custom-sig-ok',
        secret: 'unused-by-custom',
        tamperedSignature: 'custom-sig-bad',
        tamperedPayload: '{"custom":false}',
      },
    });
    expect(customWebhookReport.allPassed).toBe(true);
  });

  it('reports capability mismatch failures on vertical runners', async () => {
    const report = await runRailAdapterTck({
      supplierId: 'expected-rail',
      createAdapter: () => ({
        supplierId: 'expected-rail',
        supplierName: 'Expected Rail',
        searchRail: async () => [],
        bookRail: async () => ({ bookingId: 'x', supplierId: 'expected-rail', status: 'confirmed' }),
        healthCheck: healthProbe,
      }),
      fixture: makeFixture('expected-rail'),
      capabilities: {
        channelId: 'wrong-rail',
        channelKind: 'rail-direct',
        supportedMarkets: ['GB'],
        supportedFunctions: ['search', 'book'],
        updatedAt: '2026-12-27',
      },
      mutationUrlPattern: /\/book/,
    });
    expect(report.allPassed).toBe(false);
    const capCheck = report.checks.find((c) => c.name === 'capability_manifest');
    expect(capCheck?.passed).toBe(false);
    expect(capCheck?.error).toContain('wrong-rail');
  });

  it('passes runEventTicketingAdapterTck with getOrder and skips when omitted', async () => {
    const supplierId = 'mock-ticketing';
    const capabilities: EventTicketingChannelCapability = {
      channelId: supplierId,
      channelKind: 'secondary-exchange',
      supportedMarkets: ['US'],
      supportedFunctions: ['search_events', 'list_inventory', 'create_order', 'get_order'],
      isFinalSale: true,
      updatedAt: '2026-12-28',
    };
    const fixture: VcrFixture = {
      version: '1',
      supplierId,
      sanitized: true,
      interactions: [
        {
          name: 'search_events',
          request: {
            method: 'GET',
            urlIncludes: '/events',
            headers: { 'X-Token': VCR_REDACTED, 'X-Signature': VCR_REDACTED },
          },
          response: { status: 200, body: { events: [{ id: 'evt-1' }] } },
        },
        {
          name: 'list_ticket_groups',
          request: { method: 'GET', urlIncludes: '/ticket_groups' },
          response: { status: 200, body: { ticket_groups: [{ id: 'tg-1' }] } },
        },
        {
          name: 'create_order',
          request: {
            method: 'POST',
            urlIncludes: '/orders',
            body: { buyer: { email: VCR_REDACTED, phone: VCR_REDACTED }, city: 'Chicago' },
          },
          response: { status: 200, body: { id: 'ORD-1', state: 'pending' } },
        },
        {
          name: 'get_order',
          request: { method: 'GET', urlIncludes: '/orders/' },
          response: { status: 200, body: { id: 'ORD-1', state: 'accepted' } },
        },
        {
          name: 'health',
          request: { method: 'GET', urlIncludes: '/health' },
          response: { status: 200, body: { ok: true } },
        },
      ],
    };

    const baseAdapter = (): Omit<EventTicketingAdapter, 'getOrder'> => ({
      supplierId,
      supplierName: 'Mock Ticketing',
      async searchEvents() {
        await probe('https://mock.example/events', { method: 'GET' });
        return [
          {
            eventId: 'evt-1',
            supplierId,
            name: 'Sample Concert',
            occursAt: '2026-09-20T19:30:00Z',
            venueName: 'Sample Arena',
            city: 'Chicago',
            countryCode: 'US',
          },
        ];
      },
      async listTicketGroups(query) {
        await probe(`https://mock.example/ticket_groups?event_id=${query.eventId}`, {
          method: 'GET',
        });
        return [
          {
            ticketGroupId: 'tg-1',
            eventId: query.eventId,
            type: 'event',
            section: '101',
            row: 'A',
            availableQuantity: 4,
            splits: [2, 4],
            wholesalePrice: { amount: '125.00', currency: 'USD' },
            retailPrice: { amount: '140.00', currency: 'USD' },
            eticket: true,
            instantDelivery: true,
            inHand: true,
          },
        ];
      },
      async createOrder(req) {
        await probe('https://mock.example/orders', { method: 'POST' });
        return {
          orderId: 'ORD-1',
          supplierId,
          state: 'pending',
          clientReference: req.clientReference,
          totalPrice: { amount: '250.00', currency: 'USD' },
        };
      },
      healthCheck: healthProbe,
    });

    const fullReport = await runEventTicketingAdapterTck({
      supplierId,
      createAdapter: () => ({
        ...baseAdapter(),
        async getOrder(orderId) {
          await probe(`https://mock.example/orders/${orderId}`, { method: 'GET' });
          return {
            orderId,
            supplierId,
            state: 'accepted',
            clientReference: 'TCK-EVT-1',
            totalPrice: { amount: '250.00', currency: 'USD' },
          };
        },
      }),
      fixture,
      capabilities,
      mutationUrlPattern: /\/orders$/,
    });

    expect(fullReport.failed).toBe(0);
    expect(fullReport.skipped).toBe(0);
    expect(fullReport.allPassed).toBe(true);
    expect(fullReport.passed).toBe(8);

    const noGetOrderReport = await runEventTicketingAdapterTck({
      supplierId,
      createAdapter: baseAdapter,
      fixture,
      capabilities: {
        ...capabilities,
        supportedFunctions: ['search_events', 'list_inventory', 'create_order'],
      },
      mutationUrlPattern: /\/orders$/,
    });
    expect(noGetOrderReport.allPassed).toBe(true);
    expect(noGetOrderReport.passed).toBe(7);
    expect(noGetOrderReport.skipped).toBe(1);
    expect(noGetOrderReport.checks.find((c) => c.name === 'get_event_order')?.skipped).toBe(true);
  });

  it('fails runEventTicketingAdapterTck on unsanitized VCR fixture and bad wholesale price', async () => {
    const supplierId = 'unsanitized-ticketing';
    const badFixture: VcrFixture = {
      version: '1',
      supplierId,
      sanitized: true,
      interactions: [
        {
          name: 'search_events',
          request: {
            method: 'GET',
            urlIncludes: '/events',
            headers: { 'X-Token': 'raw-unredacted-token' },
          },
          response: { status: 200, body: { ok: true } },
        },
        {
          name: 'list_ticket_groups',
          request: { method: 'GET', urlIncludes: '/ticket_groups' },
          response: { status: 200, body: { ok: true } },
        },
        {
          name: 'create_order',
          request: { method: 'POST', urlIncludes: '/orders' },
          response: { status: 200, body: { id: 'ORD-2' } },
        },
        {
          name: 'health',
          request: { method: 'GET', urlIncludes: '/health' },
          response: { status: 200, body: { ok: true } },
        },
      ],
    };

    const report = await runEventTicketingAdapterTck({
      supplierId,
      createAdapter: () => ({
        supplierId,
        supplierName: 'Bad Ticketing',
        async searchEvents() {
          await probe('https://mock.example/events', { method: 'GET' });
          return [
            {
              eventId: 'evt-1',
              supplierId,
              name: 'Sample',
              occursAt: '2026-09-20T19:30:00Z',
            },
          ];
        },
        async listTicketGroups() {
          await probe('https://mock.example/ticket_groups', { method: 'GET' });
          return [
            {
              ticketGroupId: 'tg-1',
              eventId: 'evt-1',
              type: 'event',
              section: '101',
              row: 'A',
              availableQuantity: 2,
              splits: [2],
              wholesalePrice: { amount: 125 as unknown as string, currency: 'USD' },
            },
          ];
        },
        async createOrder(req) {
          await probe('https://mock.example/orders', { method: 'POST' });
          return {
            orderId: 'ORD-2',
            supplierId,
            state: 'pending',
            clientReference: req.clientReference,
          };
        },
        healthCheck: healthProbe,
      }),
      fixture: badFixture,
      mutationUrlPattern: /\/orders$/,
    });

    expect(report.allPassed).toBe(false);
    const sanCheck = report.checks.find((c) => c.name === 'vcr_sanitized');
    expect(sanCheck?.passed).toBe(false);
    expect(sanCheck?.error).toContain('X-Token');

    const groupsCheck = report.checks.find((c) => c.name === 'list_ticket_groups');
    expect(groupsCheck?.passed).toBe(false);
    expect(groupsCheck?.error).toContain('decimal string');
  });
});
