/**
 * Wire types derived strictly from Musement Partner API v3.5.0 OpenAPI 3.1.0.
 */

export interface MusementPrice {
  readonly currency: string;
  readonly value: number;
  readonly formatted_value?: string;
}

export interface MusementActivity {
  readonly uuid: string;
  readonly title?: string;
  readonly description?: string;
  readonly about?: string;
  readonly cover_image_url?: string;
  readonly duration?: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly retail_price?: MusementPrice;
  readonly free_cancellation?: boolean;
}

export interface MusementActivitySearchResponse {
  readonly data?: readonly MusementActivity[];
  readonly meta?: {
    readonly count?: number;
  };
}

export interface MusementCartCreateRequest {
  readonly customer?: {
    readonly firstname: string;
    readonly lastname: string;
    readonly email: string;
  };
}

export interface MusementCart {
  readonly uuid: string;
}

export interface MusementCartItemInput {
  readonly type: 'musement';
  readonly product_identifier: string;
  readonly quantity: number;
  readonly language?: string;
  readonly pickup?: string;
}

export interface MusementOrderCreateRequest {
  readonly cart_uuid: string;
  readonly email_notification?: 'NONE' | 'ALL' | string;
  readonly extra_data?: string;
}

export type MusementOrderStatus =
  | 'KO'
  | 'OK'
  | 'PENDING'
  | 'REFUND_STARTED'
  | 'REFUNDED';

export interface MusementOrderItem {
  readonly uuid: string;
  readonly status?: string;
  readonly voucher_access_usage?: string;
}

export interface MusementOrder {
  readonly uuid: string;
  readonly identifier?: string;
  readonly status: MusementOrderStatus | string;
  readonly extra_data?: string;
  readonly items?: readonly MusementOrderItem[];
}

export interface MusementErrorResponse {
  readonly code?: string | number;
  readonly message?: string;
  readonly error_description?: string;
}

export interface MusementModalityKey {
  readonly productIdentifier: string;
  readonly language?: string;
  readonly pickup?: string;
}
