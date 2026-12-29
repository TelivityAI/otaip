/**
 * Wire types derived strictly from Tiqets Distributor API v2.10.0 OpenAPI 3.1.0.
 */

export interface TiqetsImage {
  readonly small?: string;
  readonly medium?: string;
  readonly large?: string;
}

export interface TiqetsProduct {
  readonly id: number;
  readonly title?: string;
  readonly summary?: string;
  readonly tagline?: string;
  readonly price?: number;
  readonly currency?: string;
  readonly images?: readonly TiqetsImage[];
  readonly geolocation?: {
    readonly lat?: number;
    readonly lng?: number;
  };
  readonly cancellation?: string;
}

export interface TiqetsProductsResponse {
  readonly success: boolean;
  readonly products: readonly TiqetsProduct[];
}

export interface TiqetsOrderCreateRequest {
  readonly product_id: number;
  readonly day: string;
  readonly timeslot?: string | null;
  readonly variants: readonly {
    readonly variant_id: number;
    readonly count: number;
  }[];
  readonly customer_details: {
    readonly firstname: string;
    readonly lastname: string;
    readonly email: string;
  };
  readonly external_reference?: string;
}

export interface TiqetsOrderCreateResponse {
  readonly success: boolean;
  readonly order_reference_id: string;
  readonly payment_confirmation_token: string;
  readonly expected_ticket_delivery_date?: string | null;
}

export interface TiqetsOrderConfirmRequest {
  readonly payment_confirmation_token: string;
}

export interface TiqetsOrderConfirmResponse {
  readonly success: boolean;
  readonly order_reference_id?: string | number;
}

export interface TiqetsOrderDetailResponse {
  readonly product_id?: number;
  readonly order_reference_id: string;
  readonly external_reference?: string | null;
  readonly order_status: 'new' | 'pending' | 'failed' | 'done' | 'cancelled' | string;
  readonly is_currently_cancellable?: boolean;
  readonly cancellation_deadline?: string | null;
}

export interface TiqetsOrderTicketsResponse {
  readonly success: boolean;
  readonly order_reference_id: string;
  readonly order_status: string;
  readonly tickets_pdf_url?: string | null;
}

export interface TiqetsOrderCancelResponse {
  readonly success: boolean;
}

export interface TiqetsErrorResponse {
  readonly success?: boolean;
  readonly error_code?: string;
  readonly message?: string;
}

export interface TiqetsModalityKey {
  readonly adultVariantId: number;
  readonly childVariantId?: number;
  readonly timeslot?: string;
}
