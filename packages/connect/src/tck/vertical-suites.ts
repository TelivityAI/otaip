/**
 * OTAIP TCK (Technology Compatibility Kit) — vertical adapter conformance runners.
 *
 * Covers Lodging, Rail, Car Rental, Transfers, Activities, Cruise, Insurance,
 * and Payment Provider (PSP) adapters using the same `TckReport` format, VCR
 * replay, and `BaseVerticalGuard` money-path invariants as `runAdapterTck`.
 */

import {
  MoneyPathError,
  OutcomeUnknownError,
  type ActivityBookRequest,
  type ActivitySearchRequest,
  type CarBookRequest,
  type CarSearchRequest,
  type CruiseBookRequest,
  type CruiseSearchRequest,
  type EventOrderRequest,
  type EventSearchRequest,
  type InsurancePurchaseRequest,
  type InsuranceQuoteRequest,
  type LodgingBookRequest,
  type LodgingSearchRequest,
  type RailBookRequest,
  type RailSearchRequest,
  type TicketListingQuery,
  type TransferBookRequest,
  type TransferSearchRequest,
  type VerticalChannelCapability,
  type VerticalHealthStatus,
} from '@otaip/core';
import {
  PciPayloadViolationError,
  signPaymentWebhook,
} from '../pipeline/payment-provider.js';
import { BaseVerticalGuard } from '../vertical-guard.js';
import type {
  ActivityAdapterTckConfig,
  CarAdapterTckConfig,
  CruiseAdapterTckConfig,
  EventTicketingAdapterTckConfig,
  InsuranceAdapterTckConfig,
  LodgingAdapterTckConfig,
  PaymentProviderTckConfig,
  RailAdapterTckConfig,
  TckCheckName,
  TckCheckResult,
  TckReport,
  TransferAdapterTckConfig,
  VerticalTckBaseConfig,
} from './types.js';
import {
  ISO_DATE_PATTERN,
  assert,
  assertMoneyAmount,
  buildTckReport,
  runCheck,
  runVerticalCapabilityCheck,
  runVerticalHealthCheck,
  skippedCheck,
  withVcrFetch,
} from './shared.js';
import { createVcrFetch, sanitizeVcrFixture } from './vcr.js';

interface VerticalLifecyclePlan<TAdapter extends { healthCheck(): Promise<VerticalHealthStatus> }> {
  readonly base: VerticalTckBaseConfig;
  readonly createAdapter: () => TAdapter;
  readonly capabilities?: VerticalChannelCapability;
  readonly readCheckName: TckCheckName;
  readonly runReadCheck: (adapter: TAdapter) => Promise<string>;
  readonly bookOperation: string;
  readonly bookIdempotencyKey: string;
  readonly bookRequest: unknown;
  readonly runBook: (adapter: TAdapter, idempotencyKey?: string) => Promise<string>;
  readonly cancelOperation?: string;
  readonly runCancel?: (
    adapter: TAdapter,
    bookingId: string,
    idempotencyKey: string,
  ) => Promise<unknown>;
}

function isSafeReadMethod(method: string): boolean {
  const upper = method.toUpperCase();
  return upper === 'GET' || upper === 'HEAD';
}

function countMutationCalls(vcr: ReturnType<typeof createVcrFetch>, pattern: RegExp): number {
  return vcr.getCalls().filter((call) => !isSafeReadMethod(call.method) && pattern.test(call.url))
    .length;
}

async function runVerticalLifecycleTck<
  TAdapter extends { healthCheck(): Promise<VerticalHealthStatus> },
>(plan: VerticalLifecyclePlan<TAdapter>): Promise<TckReport> {
  const { base } = plan;
  const bookingId = base.bookingId ?? 'TCK-BK-1';
  const checks: TckCheckResult[] = [];

  checks.push(await runVerticalCapabilityCheck(base.supplierId, plan.capabilities));

  checks.push(
    await runCheck(plan.readCheckName, async () => {
      const vcr = createVcrFetch(base.fixture);
      const adapter = plan.createAdapter();
      return withVcrFetch(vcr, () => plan.runReadCheck(adapter));
    }),
  );

  checks.push(
    await runCheck('guarded_idempotency', async () => {
      const vcr = createVcrFetch(base.fixture);
      const adapter = plan.createAdapter();
      const guard = new BaseVerticalGuard(base.supplierId, { liveMode: false });

      let missingKeyError: unknown;
      try {
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: plan.bookOperation,
            idempotencyKey: undefined,
            request: plan.bookRequest,
            fn: () => plan.runBook(adapter, undefined),
          }),
        );
      } catch (err) {
        missingKeyError = err;
      }
      assert(
        missingKeyError instanceof MoneyPathError,
        'missing idempotencyKey must throw MoneyPathError',
      );

      const first = await withVcrFetch(vcr, () =>
        guard.runMutation({
          operation: plan.bookOperation,
          idempotencyKey: plan.bookIdempotencyKey,
          request: plan.bookRequest,
          fn: () => plan.runBook(adapter, plan.bookIdempotencyKey),
        }),
      );
      const second = await withVcrFetch(vcr, () =>
        guard.runMutation({
          operation: plan.bookOperation,
          idempotencyKey: plan.bookIdempotencyKey,
          request: plan.bookRequest,
          fn: () => plan.runBook(adapter, plan.bookIdempotencyKey),
        }),
      );
      assert(first.length > 0, `${plan.bookOperation} must return non-empty booking/policy ID`);
      assert(first === second, 'idempotent replay must return the same reference');
      const mutationCalls = countMutationCalls(vcr, base.mutationUrlPattern);
      assert(
        mutationCalls === 1,
        `expected 1 mutation wire call across replay, observed ${mutationCalls}`,
      );
      return `ref=${first}, mutationWireCalls=1`;
    }),
  );

  checks.push(
    await runCheck('outcome_unknown', async () => {
      const vcr = createVcrFetch(base.fixture, {
        override: (method, url) => {
          if (base.authUrlPattern?.test(url)) return undefined;
          if (!isSafeReadMethod(method) && base.mutationUrlPattern.test(url)) {
            return {
              status: 503,
              statusText: 'Service Unavailable',
              body: { error: 'simulated outage' },
            };
          }
          return undefined;
        },
      });
      const adapter = plan.createAdapter();
      const guard = new BaseVerticalGuard(base.supplierId, { liveMode: false });
      const key = `${plan.bookIdempotencyKey}-503`;

      let firstErr: unknown;
      let secondErr: unknown;
      try {
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: plan.bookOperation,
            idempotencyKey: key,
            request: plan.bookRequest,
            fn: () => plan.runBook(adapter, key),
          }),
        );
      } catch (err) {
        firstErr = err;
      }
      try {
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: plan.bookOperation,
            idempotencyKey: key,
            request: plan.bookRequest,
            fn: () => plan.runBook(adapter, key),
          }),
        );
      } catch (err) {
        secondErr = err;
      }
      assert(
        firstErr instanceof OutcomeUnknownError,
        `${plan.bookOperation} 503 must throw OutcomeUnknownError (got ${String(firstErr)})`,
      );
      assert(
        secondErr instanceof OutcomeUnknownError,
        `${plan.bookOperation} replay after 503 must throw OutcomeUnknownError`,
      );
      const calls = countMutationCalls(vcr, base.mutationUrlPattern);
      assert(calls === 1, `${plan.bookOperation} 503 + replay must make 1 wire call, got ${calls}`);
      return `verified ${plan.bookOperation} 503 -> OutcomeUnknownError`;
    }),
  );

  if (base.supportsCancel && plan.cancelOperation && plan.runCancel) {
    const cancelOp = plan.cancelOperation;
    const cancelFn = plan.runCancel;
    checks.push(
      await runCheck('vertical_cancel', async () => {
        const vcr = createVcrFetch(base.fixture);
        const adapter = plan.createAdapter();
        const guard = new BaseVerticalGuard(base.supplierId, { liveMode: false });
        const key = `tck-cancel-${bookingId}`;
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: cancelOp,
            idempotencyKey: key,
            request: { bookingId },
            fn: () => cancelFn(adapter, bookingId, key),
          }),
        );
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: cancelOp,
            idempotencyKey: key,
            request: { bookingId },
            fn: () => cancelFn(adapter, bookingId, key),
          }),
        );
        const cancelCalls = countMutationCalls(vcr, base.mutationUrlPattern);
        assert(
          cancelCalls === 1,
          `expected 1 cancel wire call across replay, observed ${cancelCalls}`,
        );
        return `${cancelOp} verified once with replay`;
      }),
    );
  } else {
    checks.push(skippedCheck('vertical_cancel', 'cancel not declared'));
  }

  checks.push(await runVerticalHealthCheck(plan.createAdapter, base.fixture));

  return buildTckReport(base.supplierId, checks);
}

const DEFAULT_LODGING_SEARCH: LodgingSearchRequest = {
  destination: 'NYC',
  checkIn: '2026-09-15',
  checkOut: '2026-09-17',
  rooms: 1,
  adults: 2,
  currency: 'USD',
};

const DEFAULT_LODGING_BOOK: LodgingBookRequest = {
  rateKey: 'rate-tck-1',
  holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
  clientReference: 'TCK-REF-1',
  idempotencyKey: 'tck-idemp-hotel-1',
};

export function runLodgingAdapterTck(config: LodgingAdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_LODGING_SEARCH;
  const bookingInput = config.bookingInput ?? DEFAULT_LODGING_BOOK;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'search_hotels',
    runReadCheck: async (adapter) => {
      const offers = await adapter.searchHotels(searchInput);
      assert(Array.isArray(offers) && offers.length > 0, 'searchHotels must return >= 1 offer');
      for (const offer of offers) {
        assert(offer.propertyId.length > 0, 'offer.propertyId must be non-empty');
        assert(
          offer.supplierId === config.supplierId,
          `offer.supplierId '${offer.supplierId}' !== '${config.supplierId}'`,
        );
        assert(offer.rates.length > 0, 'offer.rates must be non-empty');
        for (const rate of offer.rates) {
          assertMoneyAmount(rate.totalPrice, 'rate.totalPrice');
        }
      }
      return `${offers.length} property offer(s) validated`;
    },
    bookOperation: 'bookHotel',
    bookIdempotencyKey: bookingInput.idempotencyKey ?? 'tck-idemp-hotel-1',
    bookRequest: bookingInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.bookHotel({ ...bookingInput, idempotencyKey });
      assert(res.supplierId === config.supplierId, `bookHotel supplierId mismatch`);
      if (res.totalPrice) assertMoneyAmount(res.totalPrice, 'booking.totalPrice');
      return res.bookingReference;
    },
    cancelOperation: 'cancelHotelBooking',
    runCancel: async (adapter, bookingId, idempotencyKey) => {
      assert(adapter.cancelHotelBooking, 'cancelHotelBooking not implemented');
      const res = await adapter.cancelHotelBooking(bookingId, idempotencyKey);
      assert(res.status.toLowerCase() === 'cancelled', 'cancelHotelBooking must yield cancelled');
      return res;
    },
  });
}

const DEFAULT_RAIL_SEARCH: RailSearchRequest = {
  origin: { code: 'FRPAR' },
  destination: { code: 'GBLON' },
  departure: '2026-09-15',
  passengers: [{ type: 'ADT', count: 1 }],
  currency: 'EUR',
};

const DEFAULT_RAIL_BOOK: RailBookRequest = {
  offerId: 'rail-offer-1',
  passengers: [{ givenName: 'Alex', surname: 'Tester', email: 'tck@example.com' }],
  clientReference: 'TCK-RAIL-1',
  idempotencyKey: 'tck-idemp-rail-1',
};

export function runRailAdapterTck(config: RailAdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_RAIL_SEARCH;
  const bookingInput = config.bookingInput ?? DEFAULT_RAIL_BOOK;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'search_rail',
    runReadCheck: async (adapter) => {
      const offers = await adapter.searchRail(searchInput);
      assert(Array.isArray(offers) && offers.length > 0, 'searchRail must return >= 1 offer');
      for (const offer of offers) {
        assert(offer.offerId.length > 0, 'offer.offerId must be non-empty');
        assert(
          offer.supplierId === config.supplierId,
          `offer.supplierId '${offer.supplierId}' !== '${config.supplierId}'`,
        );
        assertMoneyAmount(offer.totalPrice, 'offer.totalPrice');
      }
      return `${offers.length} rail offer(s) validated`;
    },
    bookOperation: 'bookRail',
    bookIdempotencyKey: bookingInput.idempotencyKey ?? 'tck-idemp-rail-1',
    bookRequest: bookingInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.bookRail({ ...bookingInput, idempotencyKey });
      assert(res.supplierId === config.supplierId, 'bookRail supplierId mismatch');
      if (res.totalPrice) assertMoneyAmount(res.totalPrice, 'booking.totalPrice');
      return res.bookingId;
    },
    cancelOperation: 'cancelRail',
    runCancel: async (adapter, bookingId, idempotencyKey) => {
      assert(adapter.cancelRail, 'cancelRail not implemented');
      const res = await adapter.cancelRail(bookingId, idempotencyKey);
      assert(res.status.toLowerCase() === 'cancelled', 'cancelRail must yield cancelled');
      return res;
    },
  });
}

const DEFAULT_CAR_SEARCH: CarSearchRequest = {
  pickupDate: '2026-09-15',
  pickupTime: '10:00',
  pickupLocation: { latitude: 40.6413, longitude: -73.7781, radius: 5 },
  dropoffDate: '2026-09-18',
  dropoffTime: '10:00',
  dropoffLocation: { latitude: 40.6413, longitude: -73.7781, radius: 5 },
  driver: { age: 30, residenceCountryCode: 'US' },
};

const DEFAULT_CAR_BOOK: CarBookRequest = {
  quoteId: 'car-quote-1',
  driver: {
    givenName: 'Alex',
    familyName: 'Tester',
    email: 'tck@example.com',
    phoneNumber: '+15550100',
  },
  idempotencyKey: 'tck-idemp-car-1',
};

export function runCarAdapterTck(config: CarAdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_CAR_SEARCH;
  const bookingInput = config.bookingInput ?? DEFAULT_CAR_BOOK;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'search_cars',
    runReadCheck: async (adapter) => {
      const result = await adapter.searchCars(searchInput);
      assert(result.searchId.length > 0, 'searchCars.searchId must be non-empty');
      assert(Array.isArray(result.rates) && result.rates.length > 0, 'searchCars.rates must be non-empty');
      for (const rate of result.rates) {
        assert(rate.rateId.length > 0, 'rate.rateId must be non-empty');
        assertMoneyAmount(rate.baseAmount, 'rate.baseAmount');
        assertMoneyAmount(rate.totalAmount, 'rate.totalAmount');
      }
      return `${result.rates.length} car rate(s) validated`;
    },
    bookOperation: 'bookCar',
    bookIdempotencyKey: bookingInput.idempotencyKey ?? 'tck-idemp-car-1',
    bookRequest: bookingInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.bookCar({ ...bookingInput, idempotencyKey });
      assertMoneyAmount(res.totalAmount, 'booking.totalAmount');
      return res.bookingId;
    },
    cancelOperation: 'cancelCarBooking',
    runCancel: async (adapter, bookingId, idempotencyKey) => {
      assert(adapter.cancelCarBooking, 'cancelCarBooking not implemented');
      const res = await adapter.cancelCarBooking(bookingId, { idempotencyKey });
      assert(res.status === 'cancelled', 'cancelCarBooking must yield cancelled');
      return res;
    },
  });
}

const DEFAULT_TRANSFER_SEARCH: TransferSearchRequest = {
  from: { type: 'IATA', code: 'LHR' },
  to: { type: 'IATA', code: 'LON' },
  outboundDate: '2026-09-15',
  outboundTime: '12:00',
  adults: 2,
};

const DEFAULT_TRANSFER_BOOK: TransferBookRequest = {
  transferCode: 'trf-1',
  holder: { name: 'Alex', surname: 'Tester' },
  passengers: [{ type: 'ADULT', name: 'Alex', surname: 'Tester' }],
  clientReference: 'TCK-TRF-1',
  idempotencyKey: 'tck-idemp-transfer-1',
};

export function runTransferAdapterTck(config: TransferAdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_TRANSFER_SEARCH;
  const bookingInput = config.bookingInput ?? DEFAULT_TRANSFER_BOOK;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'search_transfers',
    runReadCheck: async (adapter) => {
      const offers = await adapter.searchTransfers(searchInput);
      assert(Array.isArray(offers) && offers.length > 0, 'searchTransfers must return >= 1 offer');
      for (const offer of offers) {
        assert(offer.transferCode.length > 0, 'offer.transferCode must be non-empty');
        assertMoneyAmount(offer.price, 'offer.price');
        if (offer.totalPrice) assertMoneyAmount(offer.totalPrice, 'offer.totalPrice');
      }
      return `${offers.length} transfer offer(s) validated`;
    },
    bookOperation: 'bookTransfer',
    bookIdempotencyKey: bookingInput.idempotencyKey ?? 'tck-idemp-transfer-1',
    bookRequest: bookingInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.bookTransfer({ ...bookingInput, idempotencyKey });
      return res.bookingReference;
    },
    cancelOperation: 'cancelTransfer',
    runCancel: async (adapter, bookingId, idempotencyKey) => {
      assert(adapter.cancelTransfer, 'cancelTransfer not implemented');
      const res = await adapter.cancelTransfer(bookingId, { idempotencyKey });
      assert(res.status.toUpperCase() === 'CANCELLED', 'cancelTransfer must yield CANCELLED');
      return res;
    },
  });
}

const DEFAULT_ACTIVITY_SEARCH: ActivitySearchRequest = {
  destination: 'PAR',
  dateFrom: '2026-09-15',
  dateTo: '2026-09-16',
  paxes: { adults: 2 },
};

const DEFAULT_ACTIVITY_BOOK: ActivityBookRequest = {
  activityCode: 'act-1',
  modalityCode: 'mod-1',
  date: '2026-09-15',
  paxes: [{ age: 30 }],
  holder: { name: 'Alex', surname: 'Tester' },
  clientReference: 'TCK-ACT-1',
  idempotencyKey: 'tck-idemp-activity-1',
};

export function runActivityAdapterTck(config: ActivityAdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_ACTIVITY_SEARCH;
  const bookingInput = config.bookingInput ?? DEFAULT_ACTIVITY_BOOK;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'search_activities',
    runReadCheck: async (adapter) => {
      const offers = await adapter.searchActivities(searchInput);
      assert(Array.isArray(offers) && offers.length > 0, 'searchActivities must return >= 1 offer');
      for (const offer of offers) {
        assert(offer.activityCode.length > 0, 'offer.activityCode must be non-empty');
        assert(offer.modalities.length > 0, 'offer.modalities must be non-empty');
        for (const mod of offer.modalities) {
          assertMoneyAmount(mod.price, 'modality.price');
        }
      }
      return `${offers.length} activity offer(s) validated`;
    },
    bookOperation: 'bookActivity',
    bookIdempotencyKey: bookingInput.idempotencyKey ?? 'tck-idemp-activity-1',
    bookRequest: bookingInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.bookActivity({ ...bookingInput, idempotencyKey });
      return res.bookingReference;
    },
    cancelOperation: 'cancelActivity',
    runCancel: async (adapter, bookingId, idempotencyKey) => {
      assert(adapter.cancelActivity, 'cancelActivity not implemented');
      const res = await adapter.cancelActivity(bookingId, { idempotencyKey });
      assert(res.status.toUpperCase() === 'CANCELLED', 'cancelActivity must yield CANCELLED');
      return res;
    },
  });
}

const DEFAULT_CRUISE_SEARCH: CruiseSearchRequest = {
  embarkationDateFrom: '2026-10-01',
  embarkationDateTo: '2026-10-31',
  guests: 2,
  currency: 'USD',
};

const DEFAULT_CRUISE_BOOK: CruiseBookRequest = {
  quoteId: 'cruise-quote-1',
  guests: [{ givenName: 'Alex', surname: 'Tester' }],
  clientReference: 'TCK-CRUISE-1',
  idempotencyKey: 'tck-idemp-cruise-1',
};

export function runCruiseAdapterTck(config: CruiseAdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_CRUISE_SEARCH;
  const bookingInput = config.bookingInput ?? DEFAULT_CRUISE_BOOK;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'search_sailings',
    runReadCheck: async (adapter) => {
      const sailings = await adapter.searchSailings(searchInput);
      assert(Array.isArray(sailings) && sailings.length > 0, 'searchSailings must return >= 1 offer');
      for (const sailing of sailings) {
        assert(sailing.sailingId.length > 0, 'sailing.sailingId must be non-empty');
        assert(
          sailing.supplierId === config.supplierId,
          `sailing.supplierId '${sailing.supplierId}' !== '${config.supplierId}'`,
        );
        assertMoneyAmount(sailing.totalPrice, 'sailing.totalPrice');
      }
      return `${sailings.length} sailing offer(s) validated`;
    },
    bookOperation: 'bookSailing',
    bookIdempotencyKey: bookingInput.idempotencyKey ?? 'tck-idemp-cruise-1',
    bookRequest: bookingInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.bookSailing({ ...bookingInput, idempotencyKey });
      assert(res.supplierId === config.supplierId, 'bookSailing supplierId mismatch');
      if (res.totalPrice) assertMoneyAmount(res.totalPrice, 'booking.totalPrice');
      return res.bookingId;
    },
    cancelOperation: 'cancelCruiseBooking',
    runCancel: async (adapter, bookingId, idempotencyKey) => {
      assert(adapter.cancelCruiseBooking, 'cancelCruiseBooking not implemented');
      const res = await adapter.cancelCruiseBooking(bookingId, idempotencyKey);
      assert(
        res.status.toLowerCase() === 'cancelled',
        'cancelCruiseBooking must yield cancelled',
      );
      return res;
    },
  });
}

const DEFAULT_INSURANCE_QUOTE: InsuranceQuoteRequest = {
  tripStartDate: '2026-09-15',
  tripEndDate: '2026-09-22',
  tripValue: { amount: '2500.00', currency: 'USD' },
  travelers: [{ givenName: 'Alex', surname: 'Tester', residenceCountry: 'US' }],
  destinationCountries: ['GB'],
};

const DEFAULT_INSURANCE_PURCHASE: InsurancePurchaseRequest = {
  quoteId: 'ins-quote-1',
  travelers: [{ givenName: 'Alex', surname: 'Tester', residenceCountry: 'US' }],
  contactEmail: 'tck@example.com',
  clientReference: 'TCK-INS-1',
  idempotencyKey: 'tck-idemp-ins-1',
};

export function runInsuranceAdapterTck(config: InsuranceAdapterTckConfig): Promise<TckReport> {
  const quoteInput = config.quoteInput ?? DEFAULT_INSURANCE_QUOTE;
  const purchaseInput = config.purchaseInput ?? DEFAULT_INSURANCE_PURCHASE;
  return runVerticalLifecycleTck({
    base: config,
    createAdapter: config.createAdapter,
    capabilities: config.capabilities,
    readCheckName: 'quote_insurance',
    runReadCheck: async (adapter) => {
      const quotes = await adapter.quoteInsurance(quoteInput);
      assert(Array.isArray(quotes) && quotes.length > 0, 'quoteInsurance must return >= 1 quote');
      for (const quote of quotes) {
        assert(quote.quoteId.length > 0, 'quote.quoteId must be non-empty');
        assert(
          quote.supplierId === config.supplierId,
          `quote.supplierId '${quote.supplierId}' !== '${config.supplierId}'`,
        );
        assertMoneyAmount(quote.premium, 'quote.premium');
      }
      return `${quotes.length} insurance quote(s) validated`;
    },
    bookOperation: 'purchasePolicy',
    bookIdempotencyKey: purchaseInput.idempotencyKey ?? 'tck-idemp-ins-1',
    bookRequest: purchaseInput,
    runBook: async (adapter, idempotencyKey) => {
      const res = await adapter.purchasePolicy({ ...purchaseInput, idempotencyKey });
      assert(res.supplierId === config.supplierId, 'purchasePolicy supplierId mismatch');
      if (res.premium) assertMoneyAmount(res.premium, 'policy.premium');
      return res.policyId;
    },
    cancelOperation: 'cancelPolicy',
    runCancel: async (adapter, policyId, idempotencyKey) => {
      assert(adapter.cancelPolicy, 'cancelPolicy not implemented');
      const res = await adapter.cancelPolicy(policyId, idempotencyKey);
      assert(res.status.toLowerCase() === 'cancelled', 'cancelPolicy must yield cancelled');
      return res;
    },
  });
}

// ---------------------------------------------------------------------------
// Event Ticketing TCK
// ---------------------------------------------------------------------------

const DEFAULT_EVENT_SEARCH: EventSearchRequest = {
  city: 'Chicago',
  countryCode: 'US',
  dateFrom: '2026-09-15',
  dateTo: '2026-09-30',
};

const DEFAULT_TICKET_LISTING_QUERY: TicketListingQuery = {
  eventId: 'evt-1',
  quantity: 2,
};

const DEFAULT_EVENT_ORDER: EventOrderRequest = {
  items: [
    {
      ticketGroupId: 'tg-1',
      quantity: 2,
      price: { amount: '125.00', currency: 'USD' },
    },
  ],
  clientReference: 'TCK-EVT-1',
  idempotencyKey: 'tck-idemp-event-1',
};

function findUnsanitizedPath(raw: unknown, sanitized: unknown, path: string): string | undefined {
  if (raw === sanitized) return undefined;
  if (typeof raw !== typeof sanitized || raw === null || sanitized === null) {
    return path;
  }
  if (Array.isArray(raw) && Array.isArray(sanitized)) {
    if (raw.length !== sanitized.length) return path;
    for (let i = 0; i < raw.length; i++) {
      const diff = findUnsanitizedPath(raw[i], sanitized[i], `${path}[${i}]`);
      if (diff) return diff;
    }
    return undefined;
  }
  if (typeof raw === 'object' && typeof sanitized === 'object') {
    const rawRec = raw as Record<string, unknown>;
    const sanRec = sanitized as Record<string, unknown>;
    for (const key of Object.keys(rawRec)) {
      const diff = findUnsanitizedPath(rawRec[key], sanRec[key], `${path}.${key}`);
      if (diff) return diff;
    }
    return undefined;
  }
  return path;
}

export async function runEventTicketingAdapterTck(
  config: EventTicketingAdapterTckConfig,
): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_EVENT_SEARCH;
  const listingQuery = config.listingQuery ?? DEFAULT_TICKET_LISTING_QUERY;
  const orderInput = config.orderInput ?? DEFAULT_EVENT_ORDER;
  const orderIdempotencyKey = orderInput.idempotencyKey ?? 'tck-idemp-event-1';
  const checks: TckCheckResult[] = [];
  let createdOrderId: string | undefined;

  checks.push(await runVerticalCapabilityCheck(config.supplierId, config.capabilities));

  checks.push(
    await runCheck('vcr_sanitized', async () => {
      assert(config.fixture.sanitized === true, 'VCR fixture must set sanitized=true');
      const cleaned = sanitizeVcrFixture(config.fixture);
      const unsanitized = findUnsanitizedPath(
        config.fixture.interactions,
        cleaned.interactions,
        'interactions',
      );
      assert(
        unsanitized === undefined,
        `VCR fixture contains unsanitized sensitive data at ${unsanitized}`,
      );
      return `${config.fixture.interactions.length} interaction(s) verified sanitized`;
    }),
  );

  checks.push(
    await runCheck('search_events', async () => {
      const vcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter();
      const events = await withVcrFetch(vcr, () => adapter.searchEvents(searchInput));
      assert(Array.isArray(events) && events.length > 0, 'searchEvents must return >= 1 event');
      for (const event of events) {
        assert(event.eventId.length > 0, 'event.eventId must be non-empty');
        assert(
          event.supplierId === config.supplierId,
          `event.supplierId '${event.supplierId}' !== '${config.supplierId}'`,
        );
        assert(event.name.length > 0, 'event.name must be non-empty');
        assert(
          ISO_DATE_PATTERN.test(event.occursAt),
          `event.occursAt '${event.occursAt}' must be an ISO date`,
        );
      }
      return `${events.length} event(s) validated`;
    }),
  );

  checks.push(
    await runCheck('list_ticket_groups', async () => {
      const vcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter();
      const groups = await withVcrFetch(vcr, () => adapter.listTicketGroups(listingQuery));
      assert(Array.isArray(groups) && groups.length > 0, 'listTicketGroups must return >= 1 offer');
      for (const group of groups) {
        assert(group.ticketGroupId.length > 0, 'ticketGroup.ticketGroupId must be non-empty');
        assert(group.eventId.length > 0, 'ticketGroup.eventId must be non-empty');
        assert(group.section.length > 0, 'ticketGroup.section must be non-empty');
        assert(group.row.length > 0, 'ticketGroup.row must be non-empty');
        assert(
          typeof group.availableQuantity === 'number' && group.availableQuantity >= 0,
          'ticketGroup.availableQuantity must be >= 0',
        );
        assert(Array.isArray(group.splits), 'ticketGroup.splits must be an array');
        assertMoneyAmount(group.wholesalePrice, 'ticketGroup.wholesalePrice');
        if (group.retailPrice) {
          assertMoneyAmount(group.retailPrice, 'ticketGroup.retailPrice');
        }
      }
      return `${groups.length} ticket group offer(s) validated`;
    }),
  );

  checks.push(
    await runCheck('guarded_idempotency', async () => {
      const vcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter();
      const guard = new BaseVerticalGuard(config.supplierId, { liveMode: false });

      let missingKeyError: unknown;
      try {
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: 'createOrder',
            idempotencyKey: undefined,
            request: orderInput,
            fn: () => adapter.createOrder({ ...orderInput, idempotencyKey: undefined }),
          }),
        );
      } catch (err) {
        missingKeyError = err;
      }
      assert(
        missingKeyError instanceof MoneyPathError,
        'missing idempotencyKey must throw MoneyPathError',
      );

      const first = await withVcrFetch(vcr, () =>
        guard.runMutation({
          operation: 'createOrder',
          idempotencyKey: orderIdempotencyKey,
          request: orderInput,
          fn: async () => {
            const res = await adapter.createOrder({
              ...orderInput,
              idempotencyKey: orderIdempotencyKey,
            });
            assert(res.supplierId === config.supplierId, 'createOrder supplierId mismatch');
            assert(res.state.length > 0, 'createOrder state must be non-empty');
            if (res.totalPrice) assertMoneyAmount(res.totalPrice, 'order.totalPrice');
            return res.orderId;
          },
        }),
      );
      const second = await withVcrFetch(vcr, () =>
        guard.runMutation({
          operation: 'createOrder',
          idempotencyKey: orderIdempotencyKey,
          request: orderInput,
          fn: async () => {
            const res = await adapter.createOrder({
              ...orderInput,
              idempotencyKey: orderIdempotencyKey,
            });
            return res.orderId;
          },
        }),
      );
      assert(first.length > 0, 'createOrder must return non-empty orderId');
      assert(first === second, 'idempotent replay must return the same orderId');
      const mutationCalls = countMutationCalls(vcr, config.mutationUrlPattern);
      assert(
        mutationCalls === 1,
        `expected 1 mutation wire call across replay, observed ${mutationCalls}`,
      );
      createdOrderId = first;
      return `orderId=${first}, mutationWireCalls=1`;
    }),
  );

  checks.push(
    await runCheck('outcome_unknown', async () => {
      const vcr = createVcrFetch(config.fixture, {
        override: (method, url) => {
          if (config.authUrlPattern?.test(url)) return undefined;
          if (!isSafeReadMethod(method) && config.mutationUrlPattern.test(url)) {
            return {
              status: 503,
              statusText: 'Service Unavailable',
              body: { error: 'simulated outage' },
            };
          }
          return undefined;
        },
      });
      const adapter = config.createAdapter();
      const guard = new BaseVerticalGuard(config.supplierId, { liveMode: false });
      const key = `${orderIdempotencyKey}-503`;

      let firstErr: unknown;
      let secondErr: unknown;
      try {
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: 'createOrder',
            idempotencyKey: key,
            request: orderInput,
            fn: async () => {
              const res = await adapter.createOrder({ ...orderInput, idempotencyKey: key });
              return res.orderId;
            },
          }),
        );
      } catch (err) {
        firstErr = err;
      }
      try {
        await withVcrFetch(vcr, () =>
          guard.runMutation({
            operation: 'createOrder',
            idempotencyKey: key,
            request: orderInput,
            fn: async () => {
              const res = await adapter.createOrder({ ...orderInput, idempotencyKey: key });
              return res.orderId;
            },
          }),
        );
      } catch (err) {
        secondErr = err;
      }
      assert(
        firstErr instanceof OutcomeUnknownError,
        `createOrder 503 must throw OutcomeUnknownError (got ${String(firstErr)})`,
      );
      assert(
        secondErr instanceof OutcomeUnknownError,
        'createOrder replay after 503 must throw OutcomeUnknownError',
      );
      const calls = countMutationCalls(vcr, config.mutationUrlPattern);
      assert(calls === 1, `createOrder 503 + replay must make 1 wire call, got ${calls}`);
      return 'verified createOrder 503 -> OutcomeUnknownError';
    }),
  );

  const probeAdapter = config.createAdapter();
  if (probeAdapter.getOrder) {
    const targetOrderId = config.orderId ?? config.bookingId ?? createdOrderId ?? 'TCK-ORD-1';
    checks.push(
      await runCheck('get_event_order', async () => {
        const vcr = createVcrFetch(config.fixture);
        const adapter = config.createAdapter();
        assert(adapter.getOrder, 'getOrder not implemented');
        const res = await withVcrFetch(vcr, () => adapter.getOrder!(targetOrderId));
        assert(res.orderId.length > 0, 'getOrder.orderId must be non-empty');
        assert(
          res.supplierId === config.supplierId,
          `getOrder.supplierId '${res.supplierId}' !== '${config.supplierId}'`,
        );
        assert(res.state.length > 0, 'getOrder.state must be non-empty');
        if (res.totalPrice) assertMoneyAmount(res.totalPrice, 'order.totalPrice');
        return `orderId=${res.orderId}, state=${res.state}`;
      }),
    );
  } else {
    checks.push(skippedCheck('get_event_order', 'getOrder not implemented'));
  }

  checks.push(await runVerticalHealthCheck(config.createAdapter, config.fixture));

  return buildTckReport(config.supplierId, checks);
}

// ---------------------------------------------------------------------------
// Payment Provider (PSP) TCK
// ---------------------------------------------------------------------------

// Public test card number (Luhn-valid dummy value, never a live credential).
const TEST_LUHN_PAN = ['4111', '1111', '1111', '1111'].join('');

export async function runPaymentProviderTck(
  config: PaymentProviderTckConfig,
): Promise<TckReport> {
  const currency = config.currency ?? 'USD';
  const webhookSecret = config.webhookSecret ?? 'tck-webhook-test-secret';
  const amount = { amount: '125.00', currency };
  const checks: TckCheckResult[] = [];

  const vcrFixture = config.fixture ?? {
    version: '1' as const,
    supplierId: config.providerId,
    sanitized: true as const,
    interactions: [],
  };

  // Always intercept fetch (even without a fixture) so payment TCK runs can
  // never hit real PSP endpoints or fabricate zero outbound call counts.
  const withInterceptedVcr = async <T>(
    fn: (countMutations: () => number) => Promise<T>,
  ): Promise<T> => {
    const vcr = createVcrFetch(vcrFixture);
    return withVcrFetch(vcr, () =>
      fn(() =>
        config.mutationUrlPattern
          ? vcr.countCalls(config.mutationUrlPattern)
          : vcr.getCalls().length,
      ),
    );
  };

  // 1. PCI token-only payload enforcement
  checks.push(
    await runCheck('pci_token_only', async () => {
      await withInterceptedVcr(async (countMutations) => {
        const psp = config.createProvider();
        assert(psp.providerId === config.providerId, 'providerId mismatch');

        const cases: Array<{ label: string; run: () => Promise<unknown> }> = [
          {
            label: 'authorize(raw PAN)',
            run: () =>
              psp.authorize({
                idempotencyKey: 'pci-pan',
                amount,
                token: { tokenId: TEST_LUHN_PAN },
              }),
          },
          {
            label: 'authorize(cvv field)',
            run: () =>
              psp.authorize({
                idempotencyKey: 'pci-cvv',
                amount,
                token: { tokenId: 'tok_safe', cvv: '123' } as never,
              }),
          },
          {
            label: 'authorize(track1 field)',
            run: () =>
              psp.authorize({
                idempotencyKey: 'pci-track1',
                amount,
                token: { tokenId: 'tok_safe', track1: '%B4111^TEST^/' } as never,
              }),
          },
          {
            label: 'capture(securityCode field)',
            run: () =>
              psp.capture({
                idempotencyKey: 'pci-sec',
                authorizationId: 'auth_1',
                securityCode: '999',
              } as never),
          },
          {
            label: 'refund(cardNumber field)',
            run: () =>
              psp.refund({
                idempotencyKey: 'pci-refund-pan',
                transactionId: 'tx_1',
                amount,
                cardNumber: TEST_LUHN_PAN,
              } as never),
          },
        ];

        for (const testCase of cases) {
          let caught: unknown;
          try {
            await testCase.run();
          } catch (err) {
            caught = err;
          }
          assert(
            caught instanceof PciPayloadViolationError,
            `${testCase.label} must reject with PciPayloadViolationError (got ${String(caught)})`,
          );
        }

        assert(countMutations() === 0, 'PCI-rejected calls must emit 0 outbound wire calls');
      });
      return 'raw PAN, cvv, track1, securityCode, and cardNumber rejected with 0 wire calls';
    }),
  );

  // 2. Payment lifecycle (authorize -> capture, authorize -> void, refund)
  checks.push(
    await runCheck('payment_lifecycle', async () => {
      await withInterceptedVcr(async () => {
        const psp = config.createProvider();

        const auth1 = await psp.authorize({
          idempotencyKey: 'tck-auth-cap',
          amount,
          token: { tokenId: 'tok_tck_1', cardBrand: 'VI', lastFour: '4242' },
        });
        assert(auth1.transactionId.length > 0, 'authorize must return transactionId');
        assert(auth1.status === 'authorized', `expected status 'authorized', got '${auth1.status}'`);
        assertMoneyAmount(auth1.amount, 'auth.amount');

        const authId = auth1.authorizationId ?? auth1.transactionId;
        const cap = await psp.capture({
          idempotencyKey: 'tck-cap-1',
          authorizationId: authId,
          amount,
        });
        assert(cap.status === 'captured', `expected status 'captured', got '${cap.status}'`);
        assertMoneyAmount(cap.amount, 'capture.amount');

        const ref = await psp.refund({
          idempotencyKey: 'tck-ref-1',
          transactionId: cap.transactionId,
          amount,
        });
        assert(ref.status === 'refunded', `expected status 'refunded', got '${ref.status}'`);
        assertMoneyAmount(ref.amount, 'refund.amount');

        const auth2 = await psp.authorize({
          idempotencyKey: 'tck-auth-void',
          amount,
          token: { tokenId: 'tok_tck_2', cardBrand: 'MC', lastFour: '4444' },
        });
        const voided = await psp.void({
          idempotencyKey: 'tck-void-1',
          authorizationId: auth2.authorizationId ?? auth2.transactionId,
        });
        assert(voided.status === 'voided', `expected status 'voided', got '${voided.status}'`);
      });
      return 'authorize, capture, refund, and void verified';
    }),
  );

  // 3. Idempotency replay (guarded via BaseVerticalGuard for consistent single-wire semantics)
  checks.push(
    await runCheck('payment_idempotency', async () => {
      await withInterceptedVcr(async (countMutations) => {
        const psp = config.createProvider();
        const guard = new BaseVerticalGuard(config.providerId, { liveMode: false });
        const req = {
          idempotencyKey: 'tck-psp-idemp-1',
          amount,
          token: { tokenId: 'tok_tck_idemp' },
        };
        const first = await guard.runMutation({
          operation: 'authorizePayment',
          idempotencyKey: req.idempotencyKey,
          request: req,
          fn: () => psp.authorize(req),
        });
        const second = await guard.runMutation({
          operation: 'authorizePayment',
          idempotencyKey: req.idempotencyKey,
          request: req,
          fn: () => psp.authorize(req),
        });
        assert(
          first.transactionId === second.transactionId,
          'authorize replay must return identical transactionId',
        );
        if (config.fixture && config.mutationUrlPattern) {
          const calls = countMutations();
          assert(calls === 1, `expected 1 mutation wire call across replay, observed ${calls}`);
        }
      });
      return 'idempotent authorize replay returned same transactionId';
    }),
  );

  // 4. Webhook HMAC verification
  checks.push(
    await runCheck('webhook_hmac', async () => {
      const psp = config.createProvider();
      const defaultPayload = JSON.stringify({
        eventId: 'evt_tck_1',
        type: 'payment.captured',
        transactionId: 'tx_tck_1',
        timestamp: '2026-12-27T00:00:00.000Z',
      });
      const webhookFixture = config.webhookFixture ?? {
        payload: defaultPayload,
        signature: signPaymentWebhook(defaultPayload, webhookSecret),
        secret: webhookSecret,
      };
      const valid = psp.verifyWebhook({
        payload: webhookFixture.payload,
        signature: webhookFixture.signature,
        secret: webhookFixture.secret,
      });
      assert(valid.valid === true, 'valid HMAC signature must verify');

      const badSig = psp.verifyWebhook({
        payload: webhookFixture.payload,
        signature: webhookFixture.tamperedSignature ?? 'sha256=deadbeef',
        secret: webhookFixture.secret,
      });
      assert(badSig.valid === false, 'tampered signature must fail verification');

      const tamperedPayload =
        webhookFixture.tamperedPayload ??
        (typeof webhookFixture.payload === 'string'
          ? `${webhookFixture.payload} `
          : Buffer.concat([Buffer.from(webhookFixture.payload), Buffer.from(' ')]));
      const badPayload = psp.verifyWebhook({
        payload: tamperedPayload,
        signature: webhookFixture.signature,
        secret: webhookFixture.secret,
      });
      assert(badPayload.valid === false, 'tampered payload must fail verification');
      return 'valid HMAC accepted; tampered signature and payload rejected';
    }),
  );

  // 5. Optional 503 OUTCOME_UNKNOWN check for HTTP-backed PSPs
  if (config.fixture && config.mutationUrlPattern) {
    const fixture = config.fixture;
    const mutationPattern = config.mutationUrlPattern;
    checks.push(
      await runCheck('outcome_unknown', async () => {
        const vcr = createVcrFetch(fixture, {
          override: (_method, url) => {
            if (config.authUrlPattern?.test(url)) return undefined;
            if (mutationPattern.test(url)) {
              return {
                status: 503,
                statusText: 'Service Unavailable',
                body: { error: 'psp outage' },
              };
            }
            return undefined;
          },
        });
        const psp = config.createProvider();
        const guard = new BaseVerticalGuard(config.providerId, { liveMode: false });
        const req = {
          idempotencyKey: 'tck-psp-503',
          amount,
          token: { tokenId: 'tok_tck_503' },
        };

        let firstErr: unknown;
        let secondErr: unknown;
        try {
          await withVcrFetch(vcr, () =>
            guard.runMutation({
              operation: 'authorizePayment',
              idempotencyKey: req.idempotencyKey,
              request: req,
              fn: () => psp.authorize(req),
            }),
          );
        } catch (err) {
          firstErr = err;
        }
        try {
          await withVcrFetch(vcr, () =>
            guard.runMutation({
              operation: 'authorizePayment',
              idempotencyKey: req.idempotencyKey,
              request: req,
              fn: () => psp.authorize(req),
            }),
          );
        } catch (err) {
          secondErr = err;
        }
        assert(
          firstErr instanceof OutcomeUnknownError,
          `authorizePayment 503 must throw OutcomeUnknownError (got ${String(firstErr)})`,
        );
        assert(
          secondErr instanceof OutcomeUnknownError,
          'authorizePayment replay after 503 must throw OutcomeUnknownError',
        );
        const calls = vcr.countCalls(mutationPattern);
        assert(calls === 1, `expected 1 wire call across 503 + replay, observed ${calls}`);
        return 'authorizePayment 503 -> OutcomeUnknownError verified';
      }),
    );
  } else {
    checks.push(skippedCheck('outcome_unknown', 'no VCR fixture / mutationUrlPattern provided'));
  }

  return buildTckReport(config.providerId, checks);
}
