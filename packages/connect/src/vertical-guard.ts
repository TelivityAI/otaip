/**
 * Reusable money-path guard helpers for non-air vertical adapters.
 *
 * Wraps `MutationExecutor` so every unsafe vertical mutation enforces:
 *   - non-empty `idempotencyKey` (throws `MoneyPathError` if missing)
 *   - ledger-backed exactly-once execution (replay = 0 extra wire calls)
 *   - `OutcomeUnknownError` on ambiguous/503 failures (no silent auto-retry)
 *   - mutation kill switch and live-safety mode enforcement
 */

import {
  MoneyPathError,
  OutcomeUnknownError,
  type MoneyPathExecutorConfig,
} from '@otaip/core';
import { MutationExecutor, type MutationOutcome } from './mutation-executor.js';

export interface GuardVerticalMutationParams<T> {
  readonly operation: string;
  readonly supplierId: string;
  readonly idempotencyKey: string | undefined;
  readonly request: unknown;
  readonly fn: () => Promise<T>;
  /** Optional message used when throwing OutcomeUnknownError. */
  readonly unknownMessage?: string;
}

/** Unwrap a MutationOutcome, throwing OutcomeUnknownError on unknown outcomes. */
export function unwrapMutationOutcome<T>(
  outcome: MutationOutcome<unknown>,
  unknownMessage = 'Mutation outcome unknown — reconcile via getBookingStatus before retry',
): T {
  if (outcome.kind === 'succeeded') return outcome.value as T;
  if (outcome.kind === 'unknown') {
    throw new OutcomeUnknownError(unknownMessage, {
      idempotencyKey: outcome.idempotencyKey,
      reconcileHint: outcome.reconcileHint,
      cause: outcome.error,
    });
  }
  if (outcome.error instanceof Error) throw outcome.error;
  throw new MoneyPathError(String(outcome.error));
}

/** Require a non-empty trimmed idempotency key for money-path mutations. */
export function requireIdempotencyKey(
  idempotencyKey: string | undefined,
  operation: string,
  supplierId: string,
): string {
  const key = idempotencyKey?.trim();
  if (!key) {
    throw new MoneyPathError(
      `${operation} on ${supplierId} requires idempotencyKey for money-path safety`,
    );
  }
  return key;
}

/**
 * Execute a vertical adapter mutation through a MutationExecutor.
 * Throws MoneyPathError when `idempotencyKey` is missing/blank and
 * OutcomeUnknownError on ambiguous failures.
 */
export async function guardVerticalMutation<T>(
  executor: MutationExecutor,
  params: GuardVerticalMutationParams<T>,
): Promise<T> {
  const key = requireIdempotencyKey(params.idempotencyKey, params.operation, params.supplierId);
  const outcome = await executor.execute({
    operation: params.operation,
    idempotencyKey: key,
    request: params.request,
    supplierId: params.supplierId,
    fn: params.fn,
  });
  return unwrapMutationOutcome<T>(
    outcome,
    params.unknownMessage ??
      `Mutation outcome unknown for ${params.operation} on ${params.supplierId} — reconcile before retry`,
  );
}

export type BaseVerticalGuardOptions = MoneyPathExecutorConfig;

/**
 * Composable base guard for non-air vertical adapters (lodging, rail, car,
 * transfer, activity, cruise, insurance, and payment providers).
 */
export class BaseVerticalGuard {
  protected readonly supplierId: string;
  private readonly executor: MutationExecutor;

  constructor(supplierId: string, config?: BaseVerticalGuardOptions) {
    this.supplierId = supplierId;
    this.executor = new MutationExecutor(config);
  }

  get mutationExecutor(): MutationExecutor {
    return this.executor;
  }

  runMutation<T>(params: Omit<GuardVerticalMutationParams<T>, 'supplierId'>): Promise<T> {
    return guardVerticalMutation(this.executor, {
      ...params,
      supplierId: this.supplierId,
    });
  }
}
