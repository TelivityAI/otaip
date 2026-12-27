/**
 * BookingPipeline — durable booking saga over MoneyPathExecutor and executeReversal.
 *
 * Orchestrates:
 *   search -> evaluate -> price -> (authorize) -> book -> (capture) -> (ticket) -> confirm
 *
 * Every irreversible step executes through MoneyPathExecutor with deterministic
 * derived idempotency keys. On unambiguous failure after prior side effects, the
 * saga runs compensating actions (void/refund payment, cancel booking via
 * executeReversal). On `OUTCOME_UNKNOWN`, the saga halts without blind retry or
 * speculative compensation and returns structured reconciliation metadata.
 */

import { MoneyPathError, MoneyPathExecutor, OutcomeUnknownError } from '@otaip/core';
import type {
  BookingResult,
  BookingStatusResult,
  ConnectAdapter,
  CreateBookingInput,
  FlightOffer,
  PricedItinerary,
  SearchFlightsInput,
} from '../types.js';
import { MutationExecutor } from '../mutation-executor.js';
import { executeReversal, type ReversalCapabilities } from '../reversal-saga.js';
import {
  assertTokenOnlyPayload,
  type PaymentProviderAdapter,
  type PaymentToken,
  type PaymentTransactionResult,
} from './payment-provider.js';

export interface BookingPipelineConfig {
  adapter: ConnectAdapter;
  autoTicket: boolean;
  paymentTimeoutMs: number;
  /** Shared MoneyPathExecutor (recommended: backed by durable Postgres/Redis/File ledger). */
  moneyPathExecutor?: MoneyPathExecutor;
  /** Optional PSP bridge for token-only authorize/capture/void/refund. */
  paymentProvider?: PaymentProviderAdapter;
  /** Optional offer evaluator selector. Default: chooses the first returned offer. */
  evaluateOffers?: (offers: readonly FlightOffer[]) => FlightOffer | null | Promise<FlightOffer | null>;
  /** Explicit reversal capabilities declared by the adapter. Default: `{ cancel: true }`. */
  reversalCapabilities?: ReversalCapabilities;
}

export type BookingPipelineStep =
  | 'search'
  | 'evaluate'
  | 'price'
  | 'authorize'
  | 'book'
  | 'capture'
  | 'ticket'
  | 'confirm';

export interface BookingPipelineExecutionOptions {
  /** Base idempotency key; per-step keys derive deterministically from this value. */
  readonly idempotencyKey: string;
  /** Optional PCI-safe PSP token when `paymentProvider` is configured. */
  readonly paymentToken?: PaymentToken;
}

export interface CompensationActionRecord {
  readonly action: 'void_payment' | 'refund_payment' | 'cancel_booking';
  readonly ok: boolean;
  readonly outcome: 'succeeded' | 'failed' | 'unknown';
  readonly message: string;
}

export interface BookingPipelineSagaResult {
  readonly status: 'completed' | 'compensated' | 'unknown' | 'failed';
  readonly failedStep?: BookingPipelineStep;
  readonly completedSteps: readonly BookingPipelineStep[];
  readonly selectedOffer?: FlightOffer;
  readonly pricedItinerary?: PricedItinerary;
  readonly authorization?: PaymentTransactionResult;
  readonly capture?: PaymentTransactionResult;
  readonly booking?: BookingResult;
  readonly ticketStatus?: BookingStatusResult;
  readonly compensations: readonly CompensationActionRecord[];
  readonly error?: unknown;
  readonly reconcileHint?: string;
}

export class BookingPipeline {
  private readonly config: BookingPipelineConfig;
  private readonly moneyPath: MoneyPathExecutor;
  private readonly mutationExecutor: MutationExecutor;

  constructor(config: BookingPipelineConfig) {
    this.config = config;
    this.moneyPath = config.moneyPathExecutor ?? new MoneyPathExecutor();
    this.mutationExecutor = new MutationExecutor({
      ledger: this.moneyPath.effectLedger,
      killSwitch: this.moneyPath.mutationKillSwitch,
      ops: this.moneyPath.opsCollector,
      liveMode: this.moneyPath.safetyConfig.liveMode,
      mockAdapters: this.moneyPath.safetyConfig.mockAdapters,
    });
  }

  /**
   * Execute the full saga and return a structured outcome including step audit
   * and any executed compensations.
   */
  async runSaga(
    searchInput: SearchFlightsInput,
    bookingInput: Omit<CreateBookingInput, 'offerId'>,
    options: BookingPipelineExecutionOptions,
  ): Promise<BookingPipelineSagaResult> {
    if (!options.idempotencyKey || options.idempotencyKey.trim().length === 0) {
      throw new MoneyPathError('BookingPipeline requires a non-empty idempotencyKey');
    }
    if (options.paymentToken) {
      assertTokenOnlyPayload(options.paymentToken, 'paymentToken');
    }

    const baseKey = options.idempotencyKey.trim();
    const completedSteps: BookingPipelineStep[] = [];
    const compensations: CompensationActionRecord[] = [];

    let selectedOffer: FlightOffer | undefined;
    let pricedItinerary: PricedItinerary | undefined;
    let authorization: PaymentTransactionResult | undefined;
    let capture: PaymentTransactionResult | undefined;
    let booking: BookingResult | undefined;
    let ticketStatus: BookingStatusResult | undefined;

    const runCompensations = async (reason: string): Promise<void> => {
      // Compensate in reverse order of side effects.
      if (booking && !ticketStatus) {
        const cancelOutcome = await executeReversal(
          this.config.adapter,
          {
            kind: 'cancel',
            bookingId: booking.bookingId,
            idempotencyKey: `${baseKey}:cancel`,
          },
          this.mutationExecutor,
          this.config.reversalCapabilities ?? { cancel: true },
        );
        compensations.push({
          action: 'cancel_booking',
          ok: cancelOutcome.kind === 'succeeded' && cancelOutcome.value.success,
          outcome: cancelOutcome.kind,
          message:
            cancelOutcome.kind === 'succeeded'
              ? cancelOutcome.value.message
              : cancelOutcome.kind === 'unknown'
                ? 'Booking cancellation outcome unknown — reconcile required'
                : String(cancelOutcome.error),
        });
      }

      if (this.config.paymentProvider && capture && pricedItinerary) {
        const refundOutcome = await this.moneyPath.executeUnsafe({
          operation: 'refundPayment',
          idempotencyKey: `${baseKey}:refund`,
          request: { transactionId: capture.transactionId, amount: pricedItinerary.totalPrice },
          supplierId: this.config.paymentProvider.providerId,
          fn: () =>
            this.config.paymentProvider!.refund({
              idempotencyKey: `${baseKey}:refund`,
              transactionId: capture!.transactionId,
              amount: pricedItinerary!.totalPrice,
              reason,
            }),
        });
        compensations.push({
          action: 'refund_payment',
          ok: refundOutcome.kind === 'succeeded',
          outcome: refundOutcome.kind,
          message:
            refundOutcome.kind === 'succeeded'
              ? `Refunded ${refundOutcome.value.transactionId}`
              : refundOutcome.kind === 'unknown'
                ? 'Payment refund outcome unknown — reconcile required'
                : String(refundOutcome.error),
        });
      } else if (this.config.paymentProvider && authorization) {
        const voidOutcome = await this.moneyPath.executeUnsafe({
          operation: 'voidPayment',
          idempotencyKey: `${baseKey}:void`,
          request: { authorizationId: authorization.authorizationId ?? authorization.transactionId },
          supplierId: this.config.paymentProvider.providerId,
          fn: () =>
            this.config.paymentProvider!.void({
              idempotencyKey: `${baseKey}:void`,
              authorizationId: authorization!.authorizationId ?? authorization!.transactionId,
              reason,
            }),
        });
        compensations.push({
          action: 'void_payment',
          ok: voidOutcome.kind === 'succeeded',
          outcome: voidOutcome.kind,
          message:
            voidOutcome.kind === 'succeeded'
              ? `Voided ${voidOutcome.value.transactionId}`
              : voidOutcome.kind === 'unknown'
                ? 'Payment void outcome unknown — reconcile required'
                : String(voidOutcome.error),
        });
      }
    };

    const buildSnapshot = (
      status: BookingPipelineSagaResult['status'],
      extra?: { failedStep?: BookingPipelineStep; error?: unknown; reconcileHint?: string },
    ): BookingPipelineSagaResult => ({
      status,
      ...(extra?.failedStep !== undefined ? { failedStep: extra.failedStep } : {}),
      completedSteps: [...completedSteps],
      ...(selectedOffer !== undefined ? { selectedOffer } : {}),
      ...(pricedItinerary !== undefined ? { pricedItinerary } : {}),
      ...(authorization !== undefined ? { authorization } : {}),
      ...(capture !== undefined ? { capture } : {}),
      ...(booking !== undefined ? { booking } : {}),
      ...(ticketStatus !== undefined ? { ticketStatus } : {}),
      compensations: [...compensations],
      ...(extra?.error !== undefined ? { error: extra.error } : {}),
      ...(extra?.reconcileHint !== undefined ? { reconcileHint: extra.reconcileHint } : {}),
    });

    // 1. Search
    let offers: FlightOffer[];
    try {
      offers = await this.config.adapter.searchFlights(searchInput);
      completedSteps.push('search');
    } catch (error) {
      return buildSnapshot('failed', { failedStep: 'search', error });
    }

    // 2. Evaluate
    try {
      const pick = this.config.evaluateOffers
        ? await this.config.evaluateOffers(offers)
        : (offers[0] ?? null);
      if (!pick) {
        return buildSnapshot('failed', {
          failedStep: 'evaluate',
          error: new MoneyPathError('No eligible flight offers found'),
        });
      }
      selectedOffer = pick;
      completedSteps.push('evaluate');
    } catch (error) {
      return buildSnapshot('failed', { failedStep: 'evaluate', error });
    }

    // 3. Price
    try {
      pricedItinerary = await this.config.adapter.priceItinerary(
        selectedOffer.offerId,
        searchInput.passengers,
      );
      if (!pricedItinerary.available) {
        return buildSnapshot('failed', {
          failedStep: 'price',
          error: new MoneyPathError(`Offer '${selectedOffer.offerId}' is no longer available`),
        });
      }
      completedSteps.push('price');
    } catch (error) {
      return buildSnapshot('failed', { failedStep: 'price', error });
    }

    // 4. Optional PSP authorization (token-only, ledger-backed)
    // TODO: DOMAIN_QUESTION: Whether payment authorization must precede PNR hold vs follow price-guarantee varies by carrier/market/BSP rules.
    if (this.config.paymentProvider && options.paymentToken) {
      const authOutcome = await this.moneyPath.executeUnsafe({
        operation: 'payAuthorize',
        idempotencyKey: `${baseKey}:authorize`,
        request: {
          offerId: selectedOffer.offerId,
          amount: pricedItinerary.totalPrice,
          tokenId: options.paymentToken.tokenId,
        },
        supplierId: this.config.paymentProvider.providerId,
        fn: () =>
          this.config.paymentProvider!.authorize({
            idempotencyKey: `${baseKey}:authorize`,
            amount: pricedItinerary!.totalPrice,
            token: options.paymentToken!,
          }),
      });
      if (authOutcome.kind === 'unknown') {
        return buildSnapshot('unknown', {
          failedStep: 'authorize',
          error: authOutcome.error,
          reconcileHint: authOutcome.reconcileHint,
        });
      }
      if (authOutcome.kind === 'failed' || authOutcome.value.status === 'declined' || authOutcome.value.status === 'failed') {
        return buildSnapshot('failed', {
          failedStep: 'authorize',
          error:
            authOutcome.kind === 'failed'
              ? authOutcome.error
              : new MoneyPathError(
                  authOutcome.value.declineReason ?? `Payment authorization ${authOutcome.value.status}`,
                ),
        });
      }
      authorization = authOutcome.value;
      completedSteps.push('authorize');
    }

    // 5. Book (ledger-backed; never auto-retry on OUTCOME_UNKNOWN)
    const fullBookingInput: CreateBookingInput = {
      ...bookingInput,
      offerId: selectedOffer.offerId,
      idempotencyKey: `${baseKey}:book`,
    };
    const bookOutcome = await this.moneyPath.executeUnsafe({
      operation: 'createBooking',
      idempotencyKey: `${baseKey}:book`,
      request: fullBookingInput,
      supplierId: this.config.adapter.supplierId,
      fn: () => this.config.adapter.createBooking(fullBookingInput),
    });
    if (bookOutcome.kind === 'unknown') {
      return buildSnapshot('unknown', {
        failedStep: 'book',
        error: bookOutcome.error,
        reconcileHint: bookOutcome.reconcileHint,
      });
    }
    if (bookOutcome.kind === 'failed') {
      await runCompensations('booking_failed');
      return buildSnapshot(compensations.length > 0 ? 'compensated' : 'failed', {
        failedStep: 'book',
        error: bookOutcome.error,
      });
    }
    booking = bookOutcome.value;
    completedSteps.push('book');

    // 6. Optional PSP capture
    if (this.config.paymentProvider && authorization) {
      const capOutcome = await this.moneyPath.executeUnsafe({
        operation: 'payCapture',
        idempotencyKey: `${baseKey}:capture`,
        request: {
          authorizationId: authorization.authorizationId ?? authorization.transactionId,
          amount: pricedItinerary.totalPrice,
          bookingId: booking.bookingId,
        },
        supplierId: this.config.paymentProvider.providerId,
        fn: () =>
          this.config.paymentProvider!.capture({
            idempotencyKey: `${baseKey}:capture`,
            authorizationId: authorization!.authorizationId ?? authorization!.transactionId,
            amount: pricedItinerary!.totalPrice,
          }),
      });
      if (capOutcome.kind === 'unknown') {
        return buildSnapshot('unknown', {
          failedStep: 'capture',
          error: capOutcome.error,
          reconcileHint: capOutcome.reconcileHint,
        });
      }
      if (capOutcome.kind === 'failed') {
        await runCompensations('capture_failed');
        return buildSnapshot('compensated', {
          failedStep: 'capture',
          error: capOutcome.error,
        });
      }
      capture = capOutcome.value;
      completedSteps.push('capture');
    }

    // 7. Optional auto-ticketing
    // TODO: DOMAIN_QUESTION: Auto-ticket timing and void-window eligibility depend on carrier TTL and BSP market rules (not assumed here).
    if (this.config.autoTicket) {
      if (!this.config.adapter.requestTicketing) {
        await runCompensations('ticketing_unsupported');
        return buildSnapshot('compensated', {
          failedStep: 'ticket',
          error: new MoneyPathError(
            `Adapter '${this.config.adapter.supplierId}' does not implement requestTicketing`,
          ),
        });
      }
      const ticketFn = this.config.adapter.requestTicketing.bind(this.config.adapter);
      const ticketOutcome = await this.moneyPath.executeUnsafe({
        operation: 'requestTicketing',
        idempotencyKey: `${baseKey}:ticket`,
        request: { bookingId: booking.bookingId },
        supplierId: this.config.adapter.supplierId,
        fn: () => ticketFn(booking!.bookingId),
      });
      if (ticketOutcome.kind === 'unknown') {
        return buildSnapshot('unknown', {
          failedStep: 'ticket',
          error: ticketOutcome.error,
          reconcileHint: ticketOutcome.reconcileHint,
        });
      }
      if (ticketOutcome.kind === 'failed') {
        await runCompensations('ticketing_failed');
        return buildSnapshot('compensated', {
          failedStep: 'ticket',
          error: ticketOutcome.error,
        });
      }
      ticketStatus = ticketOutcome.value;
      booking = {
        ...booking,
        status: ticketStatus.status,
        ...(ticketStatus.pnr !== undefined ? { pnr: ticketStatus.pnr } : {}),
      };
      completedSteps.push('ticket');
    }

    completedSteps.push('confirm');
    return buildSnapshot('completed');
  }

  /**
   * Convenience wrapper returning `BookingResult` or throwing `OutcomeUnknownError` /
   * `MoneyPathError` on non-completed saga outcomes.
   */
  async execute(
    searchInput: SearchFlightsInput,
    bookingInput: Omit<CreateBookingInput, 'offerId'>,
    options: BookingPipelineExecutionOptions,
  ): Promise<BookingResult> {
    const result = await this.runSaga(searchInput, bookingInput, options);
    if (result.status === 'completed' && result.booking) {
      return result.booking;
    }
    if (result.status === 'unknown') {
      throw new OutcomeUnknownError(
        `BookingPipeline outcome unknown at step '${result.failedStep ?? 'unknown'}' — reconcile before retry`,
        {
          idempotencyKey: `${options.idempotencyKey}:${result.failedStep ?? 'unknown'}`,
          reconcileHint: (result.reconcileHint as 'getBookingStatus' | 'getOrder') ?? 'getBookingStatus',
          cause: result.error,
        },
      );
    }
    if (result.error instanceof Error) {
      throw result.error;
    }
    throw new MoneyPathError(
      `BookingPipeline failed at step '${result.failedStep ?? 'unknown'}': ${String(result.error)}`,
    );
  }
}
