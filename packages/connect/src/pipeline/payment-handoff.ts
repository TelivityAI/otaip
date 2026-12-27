/**
 * PaymentHandoff — PCI-safe PSP bridge and payment-link polling coordinator.
 *
 * Wraps a `PaymentProviderAdapter` with token-only payload enforcement and
 * supports asynchronous redirect/link handoff polling.
 */

import type { BookingStatus, MoneyAmount } from '../types.js';
import {
  assertTokenOnlyPayload,
  type PaymentAuthorizeRequest,
  type PaymentCaptureRequest,
  type PaymentProviderAdapter,
  type PaymentRefundRequest,
  type PaymentTransactionResult,
  type PaymentTransactionStatus,
  type PaymentVoidRequest,
  type PaymentWebhookVerificationInput,
  type PaymentWebhookVerificationResult,
} from './payment-provider.js';

export interface PaymentHandoffConfig {
  pollIntervalMs: number;
  maxPollAttempts: number;
  provider?: PaymentProviderAdapter;
  /** Optional status poller override for custom PSP redirect links. */
  statusPoller?: (
    bookingId: string,
  ) => Promise<{ paymentLink?: string; status: BookingStatus; completedAt?: string }>;
}

export interface PaymentHandoffResult {
  paymentLink: string;
  status: BookingStatus;
  completedAt?: string;
}

function mapTransactionStatusToBookingStatus(status: PaymentTransactionStatus): BookingStatus {
  switch (status) {
    case 'authorized':
    case 'captured':
      return 'confirmed';
    case 'pending':
      return 'payment_pending';
    case 'voided':
    case 'refunded':
      return 'cancelled';
    case 'declined':
    case 'failed':
      return 'failed';
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class PaymentHandoff {
  private readonly config: PaymentHandoffConfig;

  constructor(config: PaymentHandoffConfig) {
    this.config = config;
  }

  private requireProvider(): PaymentProviderAdapter {
    if (!this.config.provider) {
      throw new Error('PaymentHandoff requires a configured PaymentProviderAdapter');
    }
    return this.config.provider;
  }

  async authorize(request: PaymentAuthorizeRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'authorize');
    return this.requireProvider().authorize(request);
  }

  async capture(request: PaymentCaptureRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'capture');
    return this.requireProvider().capture(request);
  }

  async void(request: PaymentVoidRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'void');
    return this.requireProvider().void(request);
  }

  async refund(request: PaymentRefundRequest): Promise<PaymentTransactionResult> {
    assertTokenOnlyPayload(request, 'refund');
    return this.requireProvider().refund(request);
  }

  verifyWebhook(input: PaymentWebhookVerificationInput): PaymentWebhookVerificationResult {
    return this.requireProvider().verifyWebhook(input);
  }

  async createPaymentLink(
    bookingId: string,
    amount: MoneyAmount,
    idempotencyKey: string,
  ): Promise<{ paymentId: string; paymentLink: string; status: BookingStatus }> {
    const provider = this.requireProvider();
    if (!provider.createPaymentLink) {
      throw new Error(`Payment provider '${provider.providerId}' does not support payment links`);
    }
    const created = await provider.createPaymentLink(bookingId, amount, idempotencyKey);
    return {
      paymentId: created.paymentId,
      paymentLink: created.paymentLink,
      status: mapTransactionStatusToBookingStatus(created.status),
    };
  }

  /**
   * Poll until payment reaches a terminal status (`confirmed`, `cancelled`,
   * `failed`) or `maxPollAttempts` is exhausted.
   */
  async awaitPayment(bookingId: string): Promise<PaymentHandoffResult> {
    if (!this.config.statusPoller && !this.config.provider?.getPaymentStatus) {
      throw new Error(
        'PaymentHandoff.awaitPayment requires either config.statusPoller or provider.getPaymentStatus',
      );
    }

    const attempts = Math.max(1, this.config.maxPollAttempts);
    let lastLink = '';
    let lastStatus: BookingStatus = 'payment_pending';

    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) {
        await sleep(this.config.pollIntervalMs);
      }

      if (this.config.statusPoller) {
        const res = await this.config.statusPoller(bookingId);
        lastLink = res.paymentLink ?? lastLink;
        lastStatus = res.status;
        if (
          res.status === 'confirmed' ||
          res.status === 'ticketed' ||
          res.status === 'cancelled' ||
          res.status === 'failed'
        ) {
          return {
            paymentLink: lastLink,
            status: res.status,
            ...(res.completedAt !== undefined ? { completedAt: res.completedAt } : {}),
          };
        }
        continue;
      }

      const statusRes = await this.config.provider!.getPaymentStatus!(`link_${bookingId}`);
      lastLink = `link_${bookingId}`;
      lastStatus = mapTransactionStatusToBookingStatus(statusRes.status);
      if (
        statusRes.status === 'authorized' ||
        statusRes.status === 'captured' ||
        statusRes.status === 'declined' ||
        statusRes.status === 'failed' ||
        statusRes.status === 'voided' ||
        statusRes.status === 'refunded'
      ) {
        return {
          paymentLink: lastLink,
          status: lastStatus,
          ...(statusRes.completedAt !== undefined ? { completedAt: statusRes.completedAt } : {}),
        };
      }
    }

    return {
      paymentLink: lastLink,
      status: lastStatus,
    };
  }
}
