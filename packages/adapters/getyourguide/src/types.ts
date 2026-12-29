/**
 * Wire types derived strictly from `getyourguide/partner-api-spec` OpenAPI 3.0.0.
 */

export interface GygPrice {
  readonly values?: {
    readonly amount?: number;
    readonly special?: {
      readonly amount?: number;
    };
  };
  readonly description?: string;
}

export interface GygTourDuration {
  readonly duration?: number;
  readonly unit?: string;
}

export interface GygTourPicture {
  readonly url?: string;
}

export interface GygTour {
  readonly tour_id: number;
  readonly tour_code?: string;
  readonly title?: string;
  readonly abstract?: string;
  readonly description?: string;
  readonly coordinates?: {
    readonly lat?: number;
    readonly long?: number;
  };
  readonly price?: GygPrice;
  readonly pictures?: readonly GygTourPicture[];
  readonly durations?: readonly GygTourDuration[];
  readonly cancellation_policy?: string;
  readonly cancellation_policy_text?: string;
}

export interface GygEnvelope<T> {
  readonly _metadata?: {
    readonly descriptor?: string;
    readonly apiVersion?: string;
    readonly status?: string;
    readonly totalCount?: number;
    readonly currency?: string;
  };
  readonly data: T;
}

export interface GygBookingCreateRequest {
  readonly base_data: {
    readonly cnt_language: string;
    readonly currency: string;
  };
  readonly data: {
    readonly booking: {
      readonly shopping_cart_hash?: string;
      readonly bookable: {
        readonly external_reference_id?: string;
        readonly option_id: number;
        readonly datetime: string;
        readonly price: number;
        readonly categories: readonly {
          readonly category_id: number;
          readonly number_of_participants: number;
        }[];
      };
    };
  };
}

export interface GygBookingCreateResponse {
  readonly bookings: {
    readonly shopping_cart_id?: number;
    readonly shopping_cart_hash: string;
    readonly booking_id?: number;
    readonly booking_hash: string;
    readonly status?: string;
    readonly return_code?: number;
    readonly reservation_expires_at?: string;
  };
}

export interface GygCartConfirmRequest {
  readonly base_data: {
    readonly cnt_language: string;
    readonly currency: string;
  };
  readonly data: {
    readonly shopping_cart: {
      readonly shopping_cart_hash: string;
      readonly billing: {
        readonly salutation_code?: string;
        readonly first_name: string;
        readonly last_name: string;
        readonly email: string;
        readonly country_code: string;
      };
      readonly traveler: {
        readonly salutation_code?: string;
        readonly first_name: string;
        readonly last_name: string;
        readonly email: string;
      };
      readonly payment: Record<string, unknown>;
    };
  };
}

export interface GygBookingRecord {
  readonly booking_id?: number;
  readonly booking_hash: string;
  readonly booking_status?: string;
  readonly shopping_cart_id?: number;
  readonly shopping_cart_hash?: string;
  readonly bookable?: {
    readonly external_reference_id?: string;
  };
  readonly ticket?: {
    readonly booking_reference?: string;
    readonly ticket_url?: string;
    readonly ticket_hash?: string;
  };
}

export interface GygCartConfirmResponse {
  readonly shopping_cart_id?: number;
  readonly shopping_cart_hash: string;
  readonly status?: string;
  readonly bookings?: readonly GygBookingRecord[];
}

export interface GygBookingGetResponse {
  readonly booking: GygBookingRecord;
}

export interface GygBookingDeleteResponse {
  readonly bookings: {
    readonly shopping_cart_hash?: string;
    readonly booking_id?: number;
    readonly booking_hash: string;
    readonly booking_status?: string;
    readonly return_code?: number;
  };
}

export interface GygErrorResponse {
  readonly status?: string;
  readonly descriptor?: string;
  readonly errors?: readonly {
    readonly errorCode?: string | number;
    readonly errorMessage?: string;
  }[];
}

export interface GygModalityKey {
  readonly optionId: number;
  readonly price: string;
  readonly adultCategoryId?: number;
  readonly childCategoryId?: number;
  readonly datetime?: string;
}
