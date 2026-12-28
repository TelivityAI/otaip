/**
 * Checkout.com REST API v1 wire types derived from `api-reference.checkout.com/v1/swagger.json`.
 */

export type CheckoutPaymentStatus =
  | 'Pending'
  | 'Authorized'
  | 'Card Verified'
  | 'Voided'
  | 'Partially Captured'
  | 'Captured'
  | 'Partially Refunded'
  | 'Refunded'
  | 'Declined'
  | 'Canceled'
  | 'Expired'
  | 'Paid'
  | 'Retry Scheduled';

export type CheckoutPaymentSource = { type: 'token'; token: string } | { type: 'id'; id: string };

export interface CheckoutPaymentRequest {
  source: CheckoutPaymentSource;
  amount: number;
  currency: string;
  capture: boolean;
  reference?: string;
  description?: string;
  processing_channel_id?: string;
}

export interface CheckoutPaymentResponse {
  id: string;
  action_id?: string;
  amount?: number;
  currency?: string;
  approved?: boolean;
  status: CheckoutPaymentStatus;
  response_code?: string;
  response_summary?: string;
  processed_on?: string;
  reference?: string;
}

export interface CheckoutPaymentDetails {
  id: string;
  requested_on?: string;
  amount?: number;
  currency?: string;
  approved?: boolean;
  status: CheckoutPaymentStatus;
  reference?: string;
}

export interface CheckoutCaptureRequest {
  amount?: number;
  reference?: string;
  description?: string;
}

export interface CheckoutActionAcceptedResponse {
  action_id: string;
  reference?: string;
  _links?: {
    payment?: { href: string };
    self?: { href: string };
  };
}

export interface CheckoutVoidRequest {
  reference?: string;
}

export interface CheckoutRefundRequest {
  amount?: number;
  reference?: string;
}

export interface CheckoutPaymentLinkRequest {
  amount: number;
  currency: string;
  reference?: string;
  description?: string;
  processing_channel_id?: string;
  capture?: boolean;
  billing: {
    address: {
      country: string;
    };
  };
}

export interface CheckoutPaymentLinksResponse {
  id: string;
  expires_on?: string;
  reference?: string;
  _links: {
    redirect?: { href: string };
    self?: { href: string };
  };
}

export type CheckoutPaymentLinkStatus = 'Active' | 'Payment Received' | 'Expired';

export interface CheckoutGetPaymentLinkResponse {
  id: string;
  status: CheckoutPaymentLinkStatus;
  payment_id?: string;
  amount: number;
  currency: string;
  reference?: string;
  expires_on?: string;
  created_on?: string;
}

export interface CheckoutErrorResponse {
  request_id?: string;
  error_type?: string;
  error_codes?: string[];
}

export interface CheckoutWebhookEventEnvelope {
  id?: string;
  type?: string;
  created_on?: string;
  data?: {
    id?: string;
    payment_id?: string;
    reference?: string;
  };
}
