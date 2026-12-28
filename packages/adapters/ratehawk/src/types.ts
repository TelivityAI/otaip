/**
 * Typed wire types derived strictly from RateHawk / ETG Swagger 2.0 spec:
 * https://api.ratehawk.com/openapi.json (v3.0.0)
 *
 * Untyped `proxy.JSONBody` endpoints are intentionally omitted.
 */

export interface RateHawkEnvelope<T> {
  readonly data: T | null;
  readonly error: string | null;
  readonly status: 'ok' | 'error' | string;
}

export interface RateHawkGuestGroup {
  readonly adults: number;
  readonly children: readonly number[];
}

export interface RateHawkSerpHotelsRequest {
  readonly checkin: string;
  readonly checkout: string;
  readonly residency: string;
  readonly language?: string;
  readonly currency?: string;
  readonly guests: readonly RateHawkGuestGroup[];
  readonly hids?: readonly number[];
  readonly ids?: readonly string[];
}

export interface RateHawkSerpRegionRequest {
  readonly checkin: string;
  readonly checkout: string;
  readonly residency: string;
  readonly language?: string;
  readonly currency?: string;
  readonly guests: readonly RateHawkGuestGroup[];
  readonly region_id: number;
}

export interface RateHawkPaymentType {
  readonly amount: string;
  readonly currency_code: string;
  readonly show_amount?: string;
  readonly show_currency_code?: string;
  readonly type: string;
  readonly is_need_credit_card_data?: boolean;
  readonly is_need_cvc?: boolean;
  readonly cancellation_penalties?: {
    readonly free_cancellation_before?: string | null;
    readonly policies?: readonly {
      readonly start_at?: string | null;
      readonly end_at?: string | null;
      readonly amount_charge?: string;
      readonly amount_show?: string;
    }[];
  };
}

export interface RateHawkRate {
  readonly book_hash?: string;
  readonly match_hash?: string;
  readonly search_hash?: string;
  readonly room_name?: string;
  readonly room_code?: string;
  readonly meal?: string;
  readonly allotment?: number;
  readonly payment_options?: {
    readonly payment_types?: readonly RateHawkPaymentType[];
  };
}

export interface RateHawkHotel {
  readonly hid: number;
  readonly id: string;
  readonly rates?: readonly RateHawkRate[];
}

export interface RateHawkSerpData {
  readonly hotels?: readonly RateHawkHotel[];
  readonly total_hotels?: number;
}

export interface RateHawkPrebookRequest {
  readonly hash: string;
  readonly price_increase_percent?: number;
}

export interface RateHawkPrebookData {
  readonly changes?: {
    readonly price_changed?: boolean;
  };
  readonly hotels?: readonly RateHawkHotel[];
  readonly total_hotels?: number;
}

export interface RateHawkBookingFormRequest {
  readonly partner_order_id: string;
  readonly book_hash: string;
  readonly language: string;
  readonly user_ip: string;
}

export interface RateHawkBookingFormData {
  readonly order_id: number;
  readonly item_id: number;
  readonly partner_order_id: string;
  readonly is_gender_specification_required?: boolean;
  readonly payment_types?: readonly RateHawkPaymentType[];
}

export interface RateHawkBookingFinishRequest {
  readonly partner: {
    readonly partner_order_id: string;
  };
  readonly language: string;
  readonly payment_type: {
    readonly type: string;
    readonly amount: string;
    readonly currency_code: string;
  };
  readonly rooms: readonly {
    readonly guests: readonly {
      readonly first_name: string;
      readonly last_name: string;
    }[];
  }[];
  readonly supplier_data?: {
    readonly email: string;
    readonly first_name_original: string;
    readonly last_name_original: string;
    readonly phone?: string;
  };
}

export interface RateHawkAmount {
  readonly amount: string;
  readonly currency_code: string;
}

export interface RateHawkOrderCancelRequest {
  readonly partner_order_id: string;
}

export interface RateHawkOrderCancelData {
  readonly amount_payable?: RateHawkAmount;
  readonly amount_refunded?: RateHawkAmount;
  readonly amount_sell?: RateHawkAmount;
}

export interface RateHawkOrderInfoRequest {
  readonly language?: string;
  readonly search?: {
    readonly order_ids?: readonly number[];
  };
  readonly pagination?: {
    readonly page_number: number;
    readonly page_size: number;
  };
}

export interface RateHawkOrder {
  readonly order_id: number;
  readonly status: string;
  readonly is_cancellable?: boolean;
  readonly amount_payable?: RateHawkAmount;
  readonly amount_sell?: RateHawkAmount;
  readonly partner_data?: {
    readonly order_id?: string;
  };
  readonly supplier_data?: {
    readonly confirmation_id?: string;
  };
}

export interface RateHawkOrderInfoData {
  readonly orders?: readonly RateHawkOrder[];
  readonly total_orders?: number;
}
