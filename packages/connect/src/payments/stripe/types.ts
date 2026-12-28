/**
 * Stripe REST API v1 wire types derived from `github.com/stripe/openapi` (`spec3.json`).
 *
 * Only token-only PaymentIntent, Refund, PaymentLink, Error, and Webhook Event
 * shapes used by `StripePaymentProvider` are modeled here.
 */

export type StripePaymentIntentStatus =
  | 'canceled'
  | 'processing'
  | 'requires_action'
  | 'requires_capture'
  | 'requires_confirmation'
  | 'requires_payment_method'
  | 'succeeded';

export type StripeCancellationReason =
  | 'abandoned'
  | 'duplicate'
  | 'fraudulent'
  | 'requested_by_customer';

export type StripeRefundReason = 'duplicate' | 'fraudulent' | 'requested_by_customer';

export interface StripeApiErrorObject {
  type?: string;
  code?: string;
  decline_code?: string;
  message?: string;
  param?: string;
  doc_url?: string;
}

export interface StripeErrorEnvelope {
  error?: StripeApiErrorObject;
}

export interface StripePaymentIntent {
  id: string;
  object?: 'payment_intent';
  amount: number;
  amount_capturable?: number;
  amount_received?: number;
  currency: string;
  status: StripePaymentIntentStatus;
  latest_charge?: string | { id: string } | null;
  last_payment_error?: StripeApiErrorObject | null;
  created: number;
  canceled_at?: number | null;
  cancellation_reason?: StripeCancellationReason | null;
  description?: string | null;
  metadata?: Record<string, string>;
}

export interface StripeRefund {
  id: string;
  object?: 'refund';
  amount: number;
  currency: string;
  payment_intent?: string | null;
  charge?: string | null;
  status?: string | null;
  failure_reason?: string | null;
  reason?: StripeRefundReason | null;
  created: number;
  metadata?: Record<string, string>;
}

export interface StripePaymentLink {
  id: string;
  object?: 'payment_link';
  url: string;
  active: boolean;
  metadata?: Record<string, string>;
}

export interface StripeWebhookEventEnvelope {
  id: string;
  object?: 'event';
  type: string;
  created?: number;
  data?: {
    object?: {
      id?: string;
      payment_intent?: string | null;
      metadata?: Record<string, string>;
    };
  };
}
