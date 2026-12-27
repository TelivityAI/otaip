import { describe, it, expect, vi } from 'vitest';
import { InMemoryEffectLedger, MoneyPathExecutor } from '@otaip/core';
import type {
  BookingResult,
  BookingStatusResult,
  ConnectAdapter,
  FlightOffer,
  PricedItinerary,
  SearchFlightsInput,
} from '../../types.js';
import { BookingPipeline } from '../booking-flow.js';
import { PaymentHandoff } from '../payment-handoff.js';
import {
  MockPaymentProviderAdapter,
  PciPayloadViolationError,
  assertTokenOnlyPayload,
  signPaymentWebhook,
} from '../payment-provider.js';

const SEARCH_INPUT: SearchFlightsInput = {
  origin: 'JFK',
  destination: 'LAX',
  departureDate: '2026-09-15',
  passengers: { adults: 1 },
  cabinClass: 'economy',
};

const BOOKING_INPUT = {
  passengers: [
    {
      type: 'adult' as const,
      gender: 'F' as const,
      firstName: 'Ada',
      lastName: 'Lovelace',
      dateOfBirth: '1990-01-01',
    },
  ],
  contact: { email: 'ada@example.com', phone: '+12125550100' },
};

const OFFER: FlightOffer = {
  offerId: 'off_1',
  supplier: 'mock-air',
  validatingCarrier: 'AA',
  segments: [
    [
      {
        origin: 'JFK',
        destination: 'LAX',
        marketingCarrier: 'AA',
        flightNumber: '100',
        departure: '2026-09-15T08:00:00Z',
        arrival: '2026-09-15T11:30:00Z',
        cabinClass: 'economy',
        bookingClass: 'Y',
        stops: 0,
      },
    ],
  ],
  fares: [
    {
      passengerType: 'adult',
      baseFare: { amount: '300.00', currency: 'USD' },
      taxes: { amount: '50.00', currency: 'USD' },
      total: { amount: '350.00', currency: 'USD' },
      count: 1,
    },
  ],
  totalPrice: { amount: '350.00', currency: 'USD' },
  fareType: 'published',
  cabinClass: 'economy',
  refundable: true,
  changeable: true,
};

const PRICED: PricedItinerary = {
  offerId: 'off_1',
  supplier: 'mock-air',
  totalPrice: { amount: '350.00', currency: 'USD' },
  fares: OFFER.fares,
  fareRules: { refundable: true, changeable: true },
  priceChanged: false,
  available: true,
};

const BOOKING: BookingResult = {
  bookingId: 'bk_100',
  supplier: 'mock-air',
  status: 'confirmed',
  pnr: 'ABC123',
  segments: OFFER.segments,
  passengers: BOOKING_INPUT.passengers,
  totalPrice: PRICED.totalPrice,
};

const TICKETED: BookingStatusResult = {
  bookingId: 'bk_100',
  supplier: 'mock-air',
  status: 'ticketed',
  pnr: 'ABC123',
  ticketNumbers: ['0011234567890'],
  segments: OFFER.segments,
  passengers: BOOKING_INPUT.passengers,
  totalPrice: PRICED.totalPrice,
};

function makeAdapter(overrides?: Partial<ConnectAdapter>): ConnectAdapter {
  return {
    supplierId: 'mock-air',
    supplierName: 'Mock Air',
    searchFlights: vi.fn(async () => [OFFER]),
    priceItinerary: vi.fn(async () => PRICED),
    createBooking: vi.fn(async () => BOOKING),
    getBookingStatus: vi.fn(async () => TICKETED),
    requestTicketing: vi.fn(async () => TICKETED),
    cancelBooking: vi.fn(async () => ({ success: true, message: 'cancelled' })),
    healthCheck: vi.fn(async () => ({ healthy: true, latencyMs: 5 })),
    ...overrides,
  };
}

describe('BookingPipeline durable saga', () => {
  it('completes search -> evaluate -> price -> authorize -> book -> capture -> ticket -> confirm', async () => {
    const adapter = makeAdapter();
    const psp = new MockPaymentProviderAdapter();
    const pipeline = new BookingPipeline({
      adapter,
      autoTicket: true,
      paymentTimeoutMs: 5000,
      moneyPathExecutor: new MoneyPathExecutor({ ledger: new InMemoryEffectLedger() }),
      paymentProvider: psp,
    });

    const result = await pipeline.runSaga(SEARCH_INPUT, BOOKING_INPUT, {
      idempotencyKey: 'saga-1',
      paymentToken: { tokenId: 'pm_tok_visa_1', cardBrand: 'VI', lastFour: '1111' },
    });

    expect(result.status).toBe('completed');
    expect(result.completedSteps).toEqual([
      'search',
      'evaluate',
      'price',
      'authorize',
      'book',
      'capture',
      'ticket',
      'confirm',
    ]);
    expect(result.authorization?.status).toBe('authorized');
    expect(result.capture?.status).toBe('captured');
    expect(result.booking?.status).toBe('ticketed');
    expect(result.compensations).toEqual([]);
  });

  it('replays ledger-backed steps on retry with same idempotencyKey', async () => {
    const adapter = makeAdapter();
    const psp = new MockPaymentProviderAdapter();
    const moneyPathExecutor = new MoneyPathExecutor({ ledger: new InMemoryEffectLedger() });
    const pipeline = new BookingPipeline({
      adapter,
      autoTicket: false,
      paymentTimeoutMs: 5000,
      moneyPathExecutor,
      paymentProvider: psp,
    });

    const opts = {
      idempotencyKey: 'saga-replay',
      paymentToken: { tokenId: 'pm_tok_2', lastFour: '4444' },
    };
    const r1 = await pipeline.execute(SEARCH_INPUT, BOOKING_INPUT, opts);
    const r2 = await pipeline.execute(SEARCH_INPUT, BOOKING_INPUT, opts);

    expect(r1.bookingId).toBe('bk_100');
    expect(r2.bookingId).toBe('bk_100');
    expect(adapter.createBooking).toHaveBeenCalledTimes(1);
  });

  it('voids payment when booking fails after authorization', async () => {
    const adapter = makeAdapter({
      createBooking: vi.fn(async () => {
        throw new Error('400 inventory gone');
      }),
    });
    const voidSpy = vi.fn();
    const psp = new MockPaymentProviderAdapter({
      onOperation(op) {
        if (op === 'void') voidSpy();
      },
    });
    const pipeline = new BookingPipeline({
      adapter,
      autoTicket: false,
      paymentTimeoutMs: 5000,
      moneyPathExecutor: new MoneyPathExecutor({ ledger: new InMemoryEffectLedger() }),
      paymentProvider: psp,
    });

    const result = await pipeline.runSaga(SEARCH_INPUT, BOOKING_INPUT, {
      idempotencyKey: 'saga-void',
      paymentToken: { tokenId: 'pm_tok_3' },
    });

    expect(result.status).toBe('compensated');
    expect(result.failedStep).toBe('book');
    expect(result.compensations).toHaveLength(1);
    expect(result.compensations[0]?.action).toBe('void_payment');
    expect(result.compensations[0]?.ok).toBe(true);
    expect(voidSpy).toHaveBeenCalledTimes(1);
  });

  it('cancels booking and refunds captured payment when ticketing fails', async () => {
    const adapter = makeAdapter({
      requestTicketing: vi.fn(async () => {
        throw new Error('400 ticketing rejected');
      }),
    });
    const psp = new MockPaymentProviderAdapter();
    const pipeline = new BookingPipeline({
      adapter,
      autoTicket: true,
      paymentTimeoutMs: 5000,
      moneyPathExecutor: new MoneyPathExecutor({ ledger: new InMemoryEffectLedger() }),
      paymentProvider: psp,
    });

    const result = await pipeline.runSaga(SEARCH_INPUT, BOOKING_INPUT, {
      idempotencyKey: 'saga-refund',
      paymentToken: { tokenId: 'pm_tok_4' },
    });

    expect(result.status).toBe('compensated');
    expect(result.failedStep).toBe('ticket');
    expect(result.compensations.map((c) => c.action)).toEqual([
      'cancel_booking',
      'refund_payment',
    ]);
    expect(result.compensations.every((c) => c.ok)).toBe(true);
    expect(adapter.cancelBooking).toHaveBeenCalledWith('bk_100');
  });

  it('halts with status=unknown and does NOT compensate on ambiguous timeout', async () => {
    const adapter = makeAdapter({
      createBooking: vi.fn(async () => {
        throw new Error('ETIMEDOUT waiting for supplier');
      }),
    });
    const voidSpy = vi.fn();
    const psp = new MockPaymentProviderAdapter({
      onOperation(op) {
        if (op === 'void') voidSpy();
      },
    });
    const pipeline = new BookingPipeline({
      adapter,
      autoTicket: false,
      paymentTimeoutMs: 5000,
      moneyPathExecutor: new MoneyPathExecutor({ ledger: new InMemoryEffectLedger() }),
      paymentProvider: psp,
    });

    const result = await pipeline.runSaga(SEARCH_INPUT, BOOKING_INPUT, {
      idempotencyKey: 'saga-timeout',
      paymentToken: { tokenId: 'pm_tok_5' },
    });

    expect(result.status).toBe('unknown');
    expect(result.failedStep).toBe('book');
    expect(result.reconcileHint).toBe('getBookingStatus');
    expect(result.compensations).toEqual([]);
    expect(voidSpy).not.toHaveBeenCalled();
  });

  it('rejects raw PAN fields in paymentToken (PCI safety)', async () => {
    const adapter = makeAdapter();
    const pipeline = new BookingPipeline({
      adapter,
      autoTicket: false,
      paymentTimeoutMs: 5000,
      paymentProvider: new MockPaymentProviderAdapter(),
    });

    await expect(
      pipeline.runSaga(SEARCH_INPUT, BOOKING_INPUT, {
        idempotencyKey: 'saga-pci',
        paymentToken: { tokenId: '4111 1111 1111 1111' },
      }),
    ).rejects.toThrow(PciPayloadViolationError);

    expect(() => assertTokenOnlyPayload({ cardNumber: 'not-luhn' })).toThrow(
      PciPayloadViolationError,
    );
  });
});

describe('PaymentHandoff & MockPaymentProviderAdapter', () => {
  it('verifies HMAC webhooks and polls payment link to completion', async () => {
    const psp = new MockPaymentProviderAdapter();
    const handoff = new PaymentHandoff({
      pollIntervalMs: 1,
      maxPollAttempts: 5,
      provider: psp,
    });

    const link = await handoff.createPaymentLink(
      'bk_99',
      { amount: '200.00', currency: 'USD' },
      'link-idem-1',
    );
    expect(link.status).toBe('payment_pending');

    setTimeout(() => psp.setLinkStatus('bk_99', 'captured'), 2);
    const done = await handoff.awaitPayment('bk_99');
    expect(done.status).toBe('confirmed');
    expect(done.completedAt).toBeDefined();

    const payload = JSON.stringify({
      eventId: 'evt_1',
      type: 'payment.captured',
      transactionId: 'cap_1',
      bookingId: 'bk_99',
      timestamp: '2026-09-01T00:00:00Z',
    });
    const secret = 'whsec_test_secret';
    const sig = signPaymentWebhook(payload, secret);

    expect(handoff.verifyWebhook({ payload, signature: sig, secret }).valid).toBe(true);
    expect(
      handoff.verifyWebhook({ payload, signature: 'sha256=deadbeef', secret }).valid,
    ).toBe(false);
  });
});
