import { describe, expect, it, vi } from 'vitest';
import {
  InMemoryEffectLedger,
  MoneyPathError,
  MutationKillSwitch,
  MutationKillSwitchError,
  OutcomeUnknownError,
} from '@otaip/core';
import { classifyAdapterOperation, isUnsafeAdapterOperation } from '../operation-class.js';
import { MutationExecutor } from '../mutation-executor.js';
import {
  BaseVerticalGuard,
  guardVerticalMutation,
  requireIdempotencyKey,
  unwrapMutationOutcome,
} from '../vertical-guard.js';

describe('classifyAdapterOperation (vertical ops)', () => {
  const safeOps = [
    'searchHotels',
    'getPropertyDetails',
    'checkRate',
    'getHotelBooking',
    'listHotelBookings',
    'simulateHotelCancel',
    'searchRail',
    'quoteRail',
    'getRailBooking',
    'searchCars',
    'quoteCar',
    'getCarBooking',
    'searchTransfers',
    'getTransferBooking',
    'searchActivities',
    'getActivityBooking',
    'searchSailings',
    'quoteSailing',
    'getCruiseBooking',
    'quoteInsurance',
    'getPolicyStatus',
    'getPaymentStatus',
    'verifyWebhook',
  ];

  const unsafeOps = [
    'bookHotel',
    'modifyHotelBooking',
    'cancelHotelBooking',
    'bookRail',
    'cancelRail',
    'bookCar',
    'modifyCarBooking',
    'cancelCarBooking',
    'bookTransfer',
    'cancelTransfer',
    'bookActivity',
    'cancelActivity',
    'holdSailing',
    'bookSailing',
    'cancelCruiseBooking',
    'purchasePolicy',
    'cancelPolicy',
    'authorizePayment',
    'capturePayment',
    'voidPayment',
    'refundPayment',
  ];

  it.each(safeOps)('classifies read op %s as safe', (op) => {
    expect(classifyAdapterOperation(op)).toBe('safe');
    expect(isUnsafeAdapterOperation(op)).toBe(false);
  });

  it.each(unsafeOps)('classifies mutation op %s as unsafe', (op) => {
    expect(classifyAdapterOperation(op)).toBe('unsafe');
    expect(isUnsafeAdapterOperation(op)).toBe(true);
  });

  it('classifies colon-prefixed sub-ops and fails closed for unknown names', () => {
    expect(classifyAdapterOperation('bookHotel:commit')).toBe('unsafe');
    expect(classifyAdapterOperation('searchRail:segment')).toBe('safe');
    expect(classifyAdapterOperation('mysteryOp')).toBe('unsafe');
  });
});

describe('requireIdempotencyKey', () => {
  it('returns trimmed key when non-empty', () => {
    expect(requireIdempotencyKey('  key-1  ', 'bookHotel', 'mock-hotel')).toBe('key-1');
  });

  it('throws MoneyPathError when missing or whitespace-only', () => {
    expect(() => requireIdempotencyKey(undefined, 'bookHotel', 'mock-hotel')).toThrow(
      MoneyPathError,
    );
    expect(() => requireIdempotencyKey('   ', 'bookCar', 'mock-car')).toThrow(MoneyPathError);
  });
});

describe('unwrapMutationOutcome', () => {
  it('returns value on success', () => {
    expect(
      unwrapMutationOutcome<{ ok: boolean }>({
        kind: 'succeeded',
        value: { ok: true },
        replayed: false,
      }),
    ).toEqual({ ok: true });
  });

  it('throws OutcomeUnknownError on unknown outcome', () => {
    expect(() =>
      unwrapMutationOutcome({
        kind: 'unknown',
        idempotencyKey: 'k-1',
        reconcileHint: 'getBookingStatus',
        error: new Error('503'),
      }),
    ).toThrow(OutcomeUnknownError);
  });

  it('rethrows Error instances and wraps non-Error failures', () => {
    const boom = new TypeError('bad input');
    expect(() =>
      unwrapMutationOutcome({ kind: 'failed', error: boom, replayed: false }),
    ).toThrow(boom);
    expect(() =>
      unwrapMutationOutcome({ kind: 'failed', error: 'plain string', replayed: false }),
    ).toThrow(MoneyPathError);
  });
});

describe('guardVerticalMutation & BaseVerticalGuard', () => {
  it('rejects missing idempotencyKey without invoking wire fn', async () => {
    const executor = new MutationExecutor({ liveMode: false });
    const fn = vi.fn(async () => ({ bookingId: 'BK-1' }));

    await expect(
      guardVerticalMutation(executor, {
        operation: 'bookHotel',
        supplierId: 'mock-hotel',
        idempotencyKey: undefined,
        request: { rateKey: 'r1' },
        fn,
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
    expect(fn).not.toHaveBeenCalled();
  });

  it('replays succeeded mutations from ledger with zero extra wire calls', async () => {
    const guard = new BaseVerticalGuard('mock-rail', {
      liveMode: false,
      ledger: new InMemoryEffectLedger(),
    });
    const fn = vi.fn(async () => ({ bookingId: 'RAIL-42', status: 'confirmed' }));

    const first = await guard.runMutation({
      operation: 'bookRail',
      idempotencyKey: 'rail-idemp-1',
      request: { offerId: 'off-1' },
      fn,
    });
    const second = await guard.runMutation({
      operation: 'bookRail',
      idempotencyKey: 'rail-idemp-1',
      request: { offerId: 'off-1' },
      fn,
    });

    expect(first).toEqual({ bookingId: 'RAIL-42', status: 'confirmed' });
    expect(second).toEqual(first);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('throws OutcomeUnknownError on 503 and does not retry on replay', async () => {
    const guard = new BaseVerticalGuard('mock-car', { liveMode: false });
    const fn = vi.fn(async () => {
      throw new Error('HTTP 503 Service Unavailable');
    });

    await expect(
      guard.runMutation({
        operation: 'bookCar',
        idempotencyKey: 'car-503',
        request: { quoteId: 'q1' },
        fn,
      }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);

    await expect(
      guard.runMutation({
        operation: 'bookCar',
        idempotencyKey: 'car-503',
        request: { quoteId: 'q1' },
        fn,
      }),
    ).rejects.toBeInstanceOf(OutcomeUnknownError);

    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('blocks mutations when kill switch is engaged', async () => {
    const killSwitch = new MutationKillSwitch();
    killSwitch.engage('incident-drill');
    const guard = new BaseVerticalGuard('mock-insurance', {
      liveMode: false,
      killSwitch,
    });
    const fn = vi.fn(async () => ({ policyId: 'POL-1' }));

    await expect(
      guard.runMutation({
        operation: 'purchasePolicy',
        idempotencyKey: 'ins-1',
        request: { quoteId: 'iq-1' },
        fn,
      }),
    ).rejects.toBeInstanceOf(MutationKillSwitchError);
    expect(fn).not.toHaveBeenCalled();
  });

  it('exposes the underlying MutationExecutor for inspection and reconciliation', () => {
    const guard = new BaseVerticalGuard('mock-activity', { liveMode: false });
    expect(guard.mutationExecutor).toBeInstanceOf(MutationExecutor);
  });
});
