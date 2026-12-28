/**
 * Reusable HMAC-bound, single-use approval gate for non-air vertical mutations.
 *
 * Mirrors the tool-binding discipline of `mcpMutationApprovalInput` in
 * `channels/claude/mcp-server.ts` using `@otaip/core`'s `createBoundApprovalPolicy`
 * and `consumeBoundApprovalToken`. Tokens bind to `(sessionId, agentId, operation, input)`
 * so a token issued for one operation or payload (e.g. `bookActivity`) cannot
 * authorize another (e.g. `bookTransfer` or `createOrder`) or be replayed.
 */

import {
  consumeBoundApprovalToken,
  createBoundApprovalPolicy,
  type ActivityAdapter,
  type ActivityBookRequest,
  type ActivityBookResponse,
  type ActivityCancelResponse,
  type BoundApprovalTokenStore,
  type EventOrderRequest,
  type EventOrderResponse,
  type EventTicketingAdapter,
  type TransferAdapter,
  type TransferBookRequest,
  type TransferBookResponse,
  type TransferCancelResponse,
  type VerticalCancelOptions,
} from '@otaip/core';

/** Reserved key in approval input hash — binds token to the vertical mutation operation. */
export const VERTICAL_APPROVAL_OPERATION_KEY = 'verticalOperation' as const;

export type VerticalApprovalOperation =
  | 'bookActivity'
  | 'cancelActivity'
  | 'bookTransfer'
  | 'cancelTransfer'
  | 'createOrder';

export class VerticalApprovalError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'VerticalApprovalError';
    this.code = code;
  }
}

export interface VerticalApprovalGateConfig {
  /** HMAC secret used to verify bound approval tokens. */
  readonly secret: string;
  /** Single-use jti tombstone store. */
  readonly store: BoundApprovalTokenStore;
  /** Expected sessionId bound into approval tokens. */
  readonly sessionId: string;
  /** Expected agentId bound into approval tokens. */
  readonly agentId: string;
  /** Optional clock override for expiry checks. */
  readonly now?: () => number;
}

/**
 * Canonical payload for {@link issueBoundApprovalToken} and verification.
 * Includes `verticalOperation` so tokens cannot cross-authorize different
 * vertical mutations even when arguments happen to match.
 */
export function verticalMutationApprovalInput(
  operation: string,
  input: unknown,
): Record<string, unknown> {
  return {
    [VERTICAL_APPROVAL_OPERATION_KEY]: operation,
    input,
  };
}

/**
 * Enforce bound single-use HMAC approval before executing a vertical mutation.
 * Throws {@link VerticalApprovalError} without calling `execute` if the token is
 * missing, forged, expired, mismatched, or already consumed.
 */
export async function executeApprovedVerticalMutation<T>(
  config: VerticalApprovalGateConfig,
  params: {
    readonly operation: string;
    readonly input: unknown;
    readonly approvalToken: string | undefined;
    readonly execute: () => Promise<T>;
  },
): Promise<T> {
  if (typeof params.approvalToken !== 'string' || params.approvalToken.length === 0) {
    throw new VerticalApprovalError(
      'APPROVAL_TOKEN_INVALID',
      `Approval token is required for ${params.operation}`,
    );
  }

  const expectedInput = verticalMutationApprovalInput(params.operation, params.input);
  const policy = createBoundApprovalPolicy({
    secret: config.secret,
    store: config.store,
    sessionId: config.sessionId,
    agentId: config.agentId,
    expectedInput,
    ...(config.now ? { now: config.now } : {}),
  });

  const structural = policy.validateApprovalToken?.(
    params.approvalToken,
    'mutation_irreversible',
  );
  if (!structural?.ok) {
    const first = structural && !structural.ok ? structural.issues[0] : undefined;
    throw new VerticalApprovalError(
      first?.code ?? 'APPROVAL_TOKEN_INVALID',
      first?.message ?? `Approval token invalid for ${params.operation}`,
    );
  }

  const consumed = await consumeBoundApprovalToken(
    params.approvalToken,
    config.secret,
    config.store,
  );
  if (!consumed.ok) {
    const first = consumed.issues[0];
    throw new VerticalApprovalError(
      first?.code ?? 'APPROVAL_TOKEN_REPLAYED',
      first?.message ?? `Approval token rejected for ${params.operation}`,
    );
  }

  return params.execute();
}

export interface ApprovedVerticalAdapters {
  readonly activity?: ActivityAdapter;
  readonly transfer?: TransferAdapter;
  readonly eventTicketing?: EventTicketingAdapter;
}

export interface ApprovedVerticalOperations {
  bookActivity(
    request: ActivityBookRequest,
    approvalToken?: string,
  ): Promise<ActivityBookResponse>;
  cancelActivity(
    bookingReference: string,
    options?: VerticalCancelOptions,
    approvalToken?: string,
  ): Promise<ActivityCancelResponse>;
  bookTransfer(
    request: TransferBookRequest,
    approvalToken?: string,
  ): Promise<TransferBookResponse>;
  cancelTransfer(
    bookingReference: string,
    options?: VerticalCancelOptions,
    approvalToken?: string,
  ): Promise<TransferCancelResponse>;
  createOrder(
    request: EventOrderRequest,
    approvalToken?: string,
  ): Promise<EventOrderResponse>;
}

/**
 * Wrap `ActivityAdapter`, `TransferAdapter`, and `EventTicketingAdapter`
 * mutation methods behind a shared single-use HMAC bound approval gate.
 */
export function createApprovedVerticalOperations(
  adapters: ApprovedVerticalAdapters,
  config: VerticalApprovalGateConfig,
): ApprovedVerticalOperations {
  return {
    bookActivity(request, approvalToken) {
      if (!adapters.activity) {
        return Promise.reject(new Error('No ActivityAdapter configured'));
      }
      const adapter = adapters.activity;
      return executeApprovedVerticalMutation(config, {
        operation: 'bookActivity',
        input: request,
        approvalToken,
        execute: () => adapter.bookActivity(request),
      });
    },

    cancelActivity(bookingReference, options, approvalToken) {
      if (!adapters.activity?.cancelActivity) {
        return Promise.reject(new Error('ActivityAdapter does not support cancelActivity'));
      }
      const cancelFn = adapters.activity.cancelActivity.bind(adapters.activity);
      return executeApprovedVerticalMutation(config, {
        operation: 'cancelActivity',
        input: { bookingReference, ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}) },
        approvalToken,
        execute: () => cancelFn(bookingReference, options),
      });
    },

    bookTransfer(request, approvalToken) {
      if (!adapters.transfer) {
        return Promise.reject(new Error('No TransferAdapter configured'));
      }
      const adapter = adapters.transfer;
      return executeApprovedVerticalMutation(config, {
        operation: 'bookTransfer',
        input: request,
        approvalToken,
        execute: () => adapter.bookTransfer(request),
      });
    },

    cancelTransfer(bookingReference, options, approvalToken) {
      if (!adapters.transfer?.cancelTransfer) {
        return Promise.reject(new Error('TransferAdapter does not support cancelTransfer'));
      }
      const cancelFn = adapters.transfer.cancelTransfer.bind(adapters.transfer);
      return executeApprovedVerticalMutation(config, {
        operation: 'cancelTransfer',
        input: { bookingReference, ...(options?.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : {}) },
        approvalToken,
        execute: () => cancelFn(bookingReference, options),
      });
    },

    createOrder(request, approvalToken) {
      if (!adapters.eventTicketing) {
        return Promise.reject(new Error('No EventTicketingAdapter configured'));
      }
      const adapter = adapters.eventTicketing;
      return executeApprovedVerticalMutation(config, {
        operation: 'createOrder',
        input: request,
        approvalToken,
        execute: () => adapter.createOrder(request),
      });
    },
  };
}
