/**
 * Adyen Checkout API v72 wire types derived from `CheckoutService-v72.yaml`.
 */

export interface AdyenAmount {
  currency: string;
  /** Integer minor-unit amount (e.g. `12500` for USD 125.00). */
  value: number;
}

export type AdyenResultCode =
  | 'AuthenticationFinished'
  | 'AuthenticationNotRequired'
  | 'Authorised'
  | 'Cancelled'
  | 'ChallengeShopper'
  | 'Error'
  | 'IdentifyShopper'
  | 'PartiallyAuthorised'
  | 'Pending'
  | 'PresentToShopper'
  | 'Received'
  | 'RedirectShopper'
  | 'Refused'
  | 'Success';

export interface AdyenTokenPaymentMethod {
  type: 'scheme';
  storedPaymentMethodId: string;
}

export interface AdyenPaymentRequest {
  amount: AdyenAmount;
  merchantAccount: string;
  paymentMethod: AdyenTokenPaymentMethod;
  reference: string;
  returnUrl: string;
  captureDelayHours?: number;
  additionalData?: Record<string, string>;
}

export interface AdyenPaymentResponse {
  pspReference?: string;
  resultCode?: AdyenResultCode;
  refusalReason?: string;
  amount?: AdyenAmount;
  additionalData?: Record<string, string>;
}

export interface AdyenCaptureRequest {
  merchantAccount: string;
  amount: AdyenAmount;
  reference?: string;
}

export interface AdyenCaptureResponse {
  merchantAccount: string;
  paymentPspReference: string;
  pspReference: string;
  amount: AdyenAmount;
  reference?: string;
  status: 'received';
}

export interface AdyenCancelRequest {
  merchantAccount: string;
  reference?: string;
}

export interface AdyenCancelResponse {
  merchantAccount: string;
  paymentPspReference: string;
  pspReference: string;
  reference?: string;
  status: 'received';
}

export interface AdyenRefundRequest {
  merchantAccount: string;
  amount: AdyenAmount;
  reference?: string;
}

export interface AdyenRefundResponse {
  merchantAccount: string;
  paymentPspReference: string;
  pspReference: string;
  amount: AdyenAmount;
  reference?: string;
  status: 'received';
}

export interface AdyenPaymentLinkRequest {
  amount: AdyenAmount;
  merchantAccount: string;
  reference: string;
  returnUrl?: string;
  captureDelayHours?: number;
  expiresAt?: string;
}

export type AdyenPaymentLinkStatus = 'active' | 'completed' | 'expired' | 'paid' | 'paymentPending';

export interface AdyenPaymentLinkResponse {
  id: string;
  url: string;
  merchantAccount: string;
  reference: string;
  amount: AdyenAmount;
  status: AdyenPaymentLinkStatus;
  expiresAt?: string;
}

export interface AdyenServiceError {
  status?: number;
  errorCode?: string;
  message?: string;
  errorType?: string;
  pspReference?: string;
}

export interface AdyenNotificationRequestItem {
  pspReference?: string;
  originalReference?: string;
  merchantAccountCode?: string;
  merchantReference?: string;
  amount?: AdyenAmount;
  eventCode?: string;
  eventDate?: string;
  success?: string;
  additionalData?: {
    hmacSignature?: string;
    [k: string]: string | undefined;
  };
}

export interface AdyenWebhookEnvelope {
  live?: string;
  notificationItems?: Array<{
    NotificationRequestItem?: AdyenNotificationRequestItem;
  }>;
}
