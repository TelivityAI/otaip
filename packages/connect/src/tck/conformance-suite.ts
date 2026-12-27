/**
 * OTAIP TCK (Technology Compatibility Kit) — shared supplier adapter
 * conformance suite.
 *
 * Validates ConnectAdapter implementations (internal and external) against:
 *   1. ChannelCapability manifest hygiene
 *   2. searchFlights mapping & money formatting
 *   3. priceItinerary mapping
 *   4. GuardedConnectAdapter idempotency (missing key rejected; replay = 0 wire)
 *   5. OUTCOME_UNKNOWN on 503 during unsafe mutations (1 wire; replay = 0 wire)
 *   6. Rate limiter backpressure (via BaseAdapter resilience config)
 *   7. Circuit breaker trip & reset
 *   8. Reversal saga (void/refund fail closed; cancel runs once through ledger)
 *   9. healthCheck contract (healthy & network failure)
 *  10. Optional AIDM OrderOperations lifecycle
 */

import {
  CircuitOpenError,
  MoneyPathError,
  OutcomeUnknownError,
  type Order,
} from '@otaip/core';
import { BaseAdapter } from '../base-adapter.js';
import { guardAdapter } from '../guarded-adapter.js';
import { executeReversal, UnsupportedReversalError } from '../reversal-saga.js';
import type { CreateBookingInput, SearchFlightsInput } from '../types.js';
import type {
  AdapterTckConfig,
  TckCheckName,
  TckCheckResult,
  TckReport,
} from './types.js';
import { createVcrFetch, type VcrFetchController } from './vcr.js';

const DEFAULT_SEARCH_INPUT: SearchFlightsInput = {
  origin: 'JFK',
  destination: 'LHR',
  departureDate: '2026-09-15',
  passengers: { adults: 1 },
  cabinClass: 'economy',
  currency: 'USD',
};

const DEFAULT_BOOKING_INPUT: CreateBookingInput = {
  offerId: 'offer-tck-1',
  passengers: [
    {
      type: 'adult',
      gender: 'M',
      firstName: 'Alex',
      lastName: 'Tester',
      dateOfBirth: '1990-01-15',
    },
  ],
  contact: { email: 'tck@example.com', phone: '+15550100' },
  idempotencyKey: 'tck-idemp-book-1',
};

const DECIMAL_PATTERN = /^-?\d+(\.\d+)?$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function withVcrFetch<T>(
  controller: VcrFetchController,
  fn: () => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = controller.fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

async function runCheck(
  name: TckCheckName,
  fn: () => Promise<string | void>,
): Promise<TckCheckResult> {
  const start = Date.now();
  try {
    const details = await fn();
    return {
      name,
      passed: true,
      durationMs: Date.now() - start,
      ...(details ? { details } : {}),
    };
  } catch (err) {
    return {
      name,
      passed: false,
      durationMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function skippedCheck(name: TckCheckName, details: string): TckCheckResult {
  return { name, passed: true, skipped: true, durationMs: 0, details };
}

/**
 * Execute the full OTAIP adapter conformance suite against a supplier adapter
 * and its sanitized VCR HTTP fixture.
 */
export async function runAdapterTck(config: AdapterTckConfig): Promise<TckReport> {
  const searchInput = config.searchInput ?? DEFAULT_SEARCH_INPUT;
  const bookingInput = config.bookingInput ?? DEFAULT_BOOKING_INPUT;
  const bookingId = config.bookingId ?? 'TCK-BK-1';
  const priceOfferId = config.priceOfferId ?? bookingInput.offerId;
  const checks: TckCheckResult[] = [];

  // 1. Capability manifest check
  if (config.capabilities) {
    const caps = config.capabilities;
    checks.push(
      await runCheck('capability_manifest', async () => {
        assert(
          caps.channelId === config.supplierId,
          `channelId '${caps.channelId}' does not match supplierId '${config.supplierId}'`,
        );
        assert(caps.supportedCarriers.length > 0, 'supportedCarriers must be non-empty');
        assert(caps.supportedFunctions.length > 0, 'supportedFunctions must be non-empty');
        assert(
          /^\d{4}-\d{2}-\d{2}/.test(caps.updatedAt),
          `updatedAt '${caps.updatedAt}' must be an ISO date`,
        );
        if (caps.supportsOrders) {
          assert(
            (caps.orderOperations?.length ?? 0) > 0,
            'supportsOrders=true requires non-empty orderOperations',
          );
        }
        return `channelType=${caps.channelType}, functions=${caps.supportedFunctions.length}`;
      }),
    );
  } else {
    checks.push(skippedCheck('capability_manifest', 'no capability manifest provided'));
  }

  // 2. searchFlights
  checks.push(
    await runCheck('search_flights', async () => {
      const vcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter();
      const offers = await withVcrFetch(vcr, () => adapter.searchFlights(searchInput));
      assert(Array.isArray(offers) && offers.length > 0, 'searchFlights must return >= 1 offer');
      for (const offer of offers) {
        assert(offer.offerId.length > 0, 'offer.offerId must be non-empty');
        assert(
          offer.supplier === config.supplierId,
          `offer.supplier '${offer.supplier}' !== '${config.supplierId}'`,
        );
        assert(
          DECIMAL_PATTERN.test(offer.totalPrice.amount),
          `offer.totalPrice.amount '${offer.totalPrice.amount}' is not a decimal string`,
        );
        assert(
          CURRENCY_PATTERN.test(offer.totalPrice.currency),
          `offer.totalPrice.currency '${offer.totalPrice.currency}' is not ISO 4217`,
        );
        assert(offer.segments.length > 0, 'offer.segments must be non-empty');
      }
      return `${offers.length} offer(s) validated`;
    }),
  );

  // 3. priceItinerary
  checks.push(
    await runCheck('price_itinerary', async () => {
      const vcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter();
      const priced = await withVcrFetch(vcr, () =>
        adapter.priceItinerary(priceOfferId, searchInput.passengers),
      );
      assert(priced.offerId.length > 0, 'priced.offerId must be non-empty');
      assert(
        priced.supplier === config.supplierId,
        `priced.supplier '${priced.supplier}' !== '${config.supplierId}'`,
      );
      assert(
        DECIMAL_PATTERN.test(priced.totalPrice.amount),
        `priced.totalPrice.amount '${priced.totalPrice.amount}' is not a decimal string`,
      );
      assert(
        CURRENCY_PATTERN.test(priced.totalPrice.currency),
        `priced.totalPrice.currency '${priced.totalPrice.currency}' is not ISO 4217`,
      );
      assert(typeof priced.available === 'boolean', 'priced.available must be boolean');
      assert(typeof priced.priceChanged === 'boolean', 'priced.priceChanged must be boolean');
      assert(
        typeof priced.fareRules?.refundable === 'boolean',
        'priced.fareRules.refundable must be boolean',
      );
      return `total=${priced.totalPrice.amount} ${priced.totalPrice.currency}`;
    }),
  );

  // 4. Guarded idempotency
  checks.push(
    await runCheck('guarded_idempotency', async () => {
      const vcr = createVcrFetch(config.fixture);
      const guarded = guardAdapter(config.createAdapter(), { liveMode: false });

      let missingKeyError: unknown;
      try {
        await withVcrFetch(vcr, () =>
          guarded.createBooking({ ...bookingInput, idempotencyKey: undefined }),
        );
      } catch (err) {
        missingKeyError = err;
      }
      assert(
        missingKeyError instanceof MoneyPathError,
        'missing idempotencyKey must throw MoneyPathError',
      );

      const first = await withVcrFetch(vcr, () => guarded.createBooking(bookingInput));
      const second = await withVcrFetch(vcr, () => guarded.createBooking(bookingInput));
      assert(first.bookingId === second.bookingId, 'idempotent replay must return same bookingId');
      const mutationCalls = vcr.countCalls(config.mutationUrlPattern);
      assert(
        mutationCalls === 1,
        `expected 1 mutation wire call across replay, observed ${mutationCalls}`,
      );
      return `bookingId=${first.bookingId}, mutationWireCalls=1`;
    }),
  );

  // 5. OUTCOME_UNKNOWN on 503 during unsafe mutations
  checks.push(
    await runCheck('outcome_unknown', async () => {
      const vcr = createVcrFetch(config.fixture, {
        override: (_method, url) => {
          if (config.authUrlPattern?.test(url)) return undefined;
          if (config.mutationUrlPattern.test(url)) {
            return {
              status: 503,
              statusText: 'Service Unavailable',
              body: { error: 'simulated outage' },
            };
          }
          return undefined;
        },
      });
      const guarded = guardAdapter(config.createAdapter(), { liveMode: false });

      const ops: Array<{ label: string; run: () => Promise<unknown> }> = [
        {
          label: 'createBooking',
          run: () =>
            guarded.createBooking({
              ...bookingInput,
              idempotencyKey: `${bookingInput.idempotencyKey ?? 'tck'}-503`,
            }),
        },
      ];
      if (config.supportsTicketing) {
        ops.push({
          label: 'requestTicketing',
          run: () => guarded.requestTicketing(bookingId),
        });
      }
      if (config.supportsCancel) {
        ops.push({
          label: 'cancelBooking',
          run: () => guarded.cancelBooking(bookingId),
        });
      }

      for (const op of ops) {
        const before = vcr.countCalls(config.mutationUrlPattern);
        let firstErr: unknown;
        let secondErr: unknown;
        try {
          await withVcrFetch(vcr, op.run);
        } catch (err) {
          firstErr = err;
        }
        try {
          await withVcrFetch(vcr, op.run);
        } catch (err) {
          secondErr = err;
        }
        assert(
          firstErr instanceof OutcomeUnknownError,
          `${op.label} 503 must throw OutcomeUnknownError (got ${String(firstErr)})`,
        );
        assert(
          secondErr instanceof OutcomeUnknownError,
          `${op.label} replay after 503 must throw OutcomeUnknownError`,
        );
        const delta = vcr.countCalls(config.mutationUrlPattern) - before;
        assert(
          delta === 1,
          `${op.label} 503 + replay must make exactly 1 wire call, observed ${delta}`,
        );
      }
      return `verified ${ops.map((o) => o.label).join(', ')}`;
    }),
  );

  // 6. Rate limiting
  checks.push(
    await runCheck('rate_limiting', async () => {
      const vcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter({
        resilience: {
          rateLimiter: { maxRequests: 1, windowMs: 80 },
        },
      });
      await withVcrFetch(vcr, async () => {
        await adapter.searchFlights(searchInput);
        const t0 = Date.now();
        await adapter.searchFlights(searchInput);
        const elapsed = Date.now() - t0;
        assert(
          elapsed >= 50,
          `expected rate limiter to delay second request >= 50ms, elapsed=${elapsed}ms`,
        );
      });
      return 'rate limiter throttled back-to-back requests';
    }),
  );

  // 7. Circuit breaker
  checks.push(
    await runCheck('circuit_breaker', async () => {
      const searchPattern = config.searchUrlPattern;
      const vcr = createVcrFetch(config.fixture, {
        override: (_method, url) => {
          if (config.authUrlPattern?.test(url)) return undefined;
          if (!searchPattern || searchPattern.test(url)) {
            return {
              status: 503,
              statusText: 'Service Unavailable',
              body: { error: 'breaker trip' },
            };
          }
          return undefined;
        },
      });
      const adapter = config.createAdapter({
        resilience: {
          rateLimiter: false,
          circuitBreaker: { failureThreshold: 2, resetMs: 60_000 },
        },
      });
      assert(
        adapter instanceof BaseAdapter,
        'circuit_breaker check requires adapter extending BaseAdapter',
      );

      await withVcrFetch(vcr, async () => {
        for (let i = 0; i < 2; i++) {
          await adapter.searchFlights(searchInput).catch(() => undefined);
        }
        const status = adapter.getCircuitBreakerStatus();
        assert(
          status.state === 'open',
          `expected circuit breaker state 'open' after 2 transport failures, got '${status.state}'`,
        );

        const callsBeforeOpen = vcr.getCalls().length;
        let openErr: unknown;
        try {
          await adapter.searchFlights(searchInput);
        } catch (err) {
          openErr = err;
        }
        assert(
          openErr instanceof Error && openErr.cause instanceof CircuitOpenError,
          'open circuit breaker must reject with CircuitOpenError cause',
        );
        assert(
          vcr.getCalls().length === callsBeforeOpen,
          'open circuit breaker must not issue outbound HTTP calls',
        );

        adapter.resetCircuitBreaker();
        assert(
          adapter.getCircuitBreakerStatus().state === 'closed',
          'resetCircuitBreaker() must restore state to closed',
        );
      });
      return 'breaker tripped at 2 failures, short-circuited wire, and reset cleanly';
    }),
  );

  // 8. Reversal saga
  checks.push(
    await runCheck('reversal_saga', async () => {
      const vcr = createVcrFetch(config.fixture);
      const raw = config.createAdapter();
      const guarded = guardAdapter(raw, { liveMode: false });

      const noExec = await executeReversal(raw, {
        kind: 'cancel',
        bookingId,
        idempotencyKey: 'rev-no-exec',
      });
      assert(noExec.kind === 'failed', 'executeReversal without executor must fail closed');

      const voidOutcome = await executeReversal(
        raw,
        { kind: 'void', bookingId, idempotencyKey: 'rev-void' },
        guarded.mutationExecutor,
      );
      assert(
        voidOutcome.kind === 'failed' && voidOutcome.error instanceof UnsupportedReversalError,
        'void reversal must fail closed with UnsupportedReversalError',
      );

      const refundOutcome = await executeReversal(
        raw,
        { kind: 'refund', bookingId, idempotencyKey: 'rev-refund' },
        guarded.mutationExecutor,
      );
      assert(
        refundOutcome.kind === 'failed' &&
          refundOutcome.error instanceof UnsupportedReversalError,
        'refund reversal must fail closed with UnsupportedReversalError',
      );

      if (config.supportsCancel && raw.cancelBooking) {
        const first = await withVcrFetch(vcr, () =>
          executeReversal(
            raw,
            { kind: 'cancel', bookingId, idempotencyKey: 'rev-cancel-1' },
            guarded.mutationExecutor,
            { cancel: true },
          ),
        );
        assert(first.kind === 'succeeded' && first.value.success, 'cancel reversal must succeed');
        const replay = await withVcrFetch(vcr, () =>
          executeReversal(
            raw,
            { kind: 'cancel', bookingId, idempotencyKey: 'rev-cancel-1' },
            guarded.mutationExecutor,
            { cancel: true },
          ),
        );
        assert(replay.kind === 'succeeded' && replay.replayed, 'cancel reversal replay must hit ledger');
        const cancelCalls = vcr.countCalls(config.mutationUrlPattern);
        assert(
          cancelCalls === 1,
          `expected 1 cancel wire call across replay, observed ${cancelCalls}`,
        );
        return 'void/refund failed closed; cancel succeeded once with replay';
      }
      return 'void/refund failed closed (cancel not declared)';
    }),
  );

  // 9. Health check
  checks.push(
    await runCheck('health_check', async () => {
      const okVcr = createVcrFetch(config.fixture);
      const adapter = config.createAdapter();
      const healthy = await withVcrFetch(okVcr, () => adapter.healthCheck());
      assert(typeof healthy.healthy === 'boolean', 'healthCheck().healthy must be boolean');
      assert(
        typeof healthy.latencyMs === 'number' && healthy.latencyMs >= 0,
        'healthCheck().latencyMs must be >= 0',
      );

      const failVcr = createVcrFetch(config.fixture, {
        override: () => {
          throw new Error('ECONNREFUSED');
        },
      });
      const unhealthy = await withVcrFetch(failVcr, () => adapter.healthCheck());
      assert(unhealthy.healthy === false, 'healthCheck() must return healthy=false on network error');
      return `healthy=${healthy.healthy}, offline=${unhealthy.healthy}`;
    }),
  );

  // 10. Optional OrderOperations lifecycle
  if (
    config.createOrderOperations &&
    config.sampleOffer &&
    config.samplePassengers &&
    config.samplePayment &&
    config.buildOrderChange
  ) {
    const { createOrderOperations, sampleOffer, samplePassengers, samplePayment, buildOrderChange } =
      config;
    checks.push(
      await runCheck('order_operations', async () => {
        const vcr = createVcrFetch(config.fixture);
        const ops = createOrderOperations();
        const created: Order = await withVcrFetch(vcr, () =>
          ops.orderCreate(sampleOffer, samplePassengers, samplePayment),
        );
        assert(created.orderId.length > 0, 'orderCreate must return non-empty orderId');
        const retrieved = await withVcrFetch(vcr, () => ops.orderRetrieve(created.orderId));
        assert(
          retrieved.orderId === created.orderId,
          'orderRetrieve must return matching orderId',
        );
        const changed = await withVcrFetch(vcr, () =>
          ops.orderChange(buildOrderChange(created.orderId)),
        );
        assert(changed.orderId === created.orderId, 'orderChange must return matching orderId');
        const cancelled = await withVcrFetch(vcr, () =>
          ops.orderCancel(created.orderId, 'TCK verification'),
        );
        assert(cancelled.status === 'cancelled', 'orderCancel must yield cancelled status');
        return `orderId=${created.orderId} lifecycle verified`;
      }),
    );
  } else {
    checks.push(skippedCheck('order_operations', 'OrderOperations not configured'));
  }

  const passed = checks.filter((c) => c.passed && !c.skipped).length;
  const failed = checks.filter((c) => !c.passed).length;
  const skipped = checks.filter((c) => c.skipped).length;

  return {
    supplierId: config.supplierId,
    total: checks.length,
    passed,
    failed,
    skipped,
    allPassed: failed === 0,
    checks,
  };
}
