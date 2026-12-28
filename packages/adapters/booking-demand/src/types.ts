/**
 * Wire types derived from Booking.com Demand API v3.3 OpenAPI 3.1.0 spec:
 * https://developers.booking.com/_bundle/demand/docs/open-api/3.3/demand-api.yaml
 */

export interface BookingDemandEnvelope<T> {
  readonly request_id: string;
  readonly data: T;
  readonly metadata?: {
    readonly next_page?: string;
  };
}

export interface BookingDemandPriceAmount {
  readonly accommodation_currency?: number;
  readonly booker_currency?: number;
}

export interface BookingDemandPrice {
  readonly base?: BookingDemandPriceAmount;
  readonly display?: BookingDemandPriceAmount;
  readonly total?: BookingDemandPriceAmount;
}

export interface BookingDemandProductPolicies {
  readonly cancellation?: {
    readonly type?: string;
    readonly free_cancellation_until?: string;
  };
  readonly meal_plan?: {
    readonly meals?: readonly string[];
    readonly plan?: string;
  };
  readonly payment?: {
    readonly timing?: string;
  };
}

export interface BookingDemandProduct {
  readonly id: string;
  readonly bundle?: number;
  readonly room?: string;
  readonly number_available?: number;
  readonly number_of_adults?: number;
  readonly price?: BookingDemandPrice;
  readonly policies?: BookingDemandProductPolicies;
}

export interface BookingDemandAccommodation {
  readonly id: number;
  readonly currency?: {
    readonly accommodation?: string | null;
    readonly booker?: string | null;
  };
  readonly price?: BookingDemandPrice;
  readonly products?: readonly BookingDemandProduct[];
  readonly deep_link_url?: string;
  readonly url?: string;
}

export interface BookingDemandSearchRequest {
  readonly booker: {
    readonly country: string;
    readonly platform: string;
  };
  readonly checkin: string;
  readonly checkout: string;
  readonly guests: {
    readonly number_of_adults: number;
    readonly number_of_rooms: number;
    readonly children?: readonly number[];
  };
  readonly currency?: string;
  readonly accommodations?: readonly number[];
  readonly city?: number;
}

export interface BookingDemandOrderPreviewRequest {
  readonly accommodation: {
    readonly id: number;
    readonly booker: {
      readonly country: string;
      readonly platform: string;
    };
    readonly checkin: string;
    readonly checkout: string;
    readonly products: readonly {
      readonly id: string;
      readonly allocation?: {
        readonly number_of_adults: number;
        readonly children?: readonly number[];
      };
    }[];
  };
  readonly currency?: string;
}

export interface BookingDemandOrderPreviewResponse {
  readonly order_token: string;
  readonly accommodation?: {
    readonly id?: number;
    readonly price?: BookingDemandPrice;
    readonly currency?: {
      readonly accommodation?: string | null;
      readonly booker?: string | null;
    };
  };
}

export interface BookingDemandOrderCreateRequest {
  readonly order_token: string;
  readonly booker: {
    readonly name: {
      readonly first: string;
      readonly last: string;
    };
    readonly email: string;
    readonly telephone?: string;
  };
  readonly accommodation?: {
    readonly label?: string;
  };
}

export interface BookingDemandOrderCreateResponse {
  readonly order: string;
  readonly accommodation?: {
    readonly pincode?: string;
    readonly reservation?: string;
    readonly third_party_inventory?: boolean;
  };
}

export interface BookingDemandOrderDetail {
  readonly order?: string;
  readonly reservation?: string;
  readonly status?: string;
  readonly currency?: {
    readonly booker?: string | null;
    readonly accommodation?: string | null;
  };
  readonly price?: BookingDemandPrice;
}

export interface BookingDemandOrderCancelRequest {
  readonly order: string;
}

export interface BookingDemandOrderCancelResponse {
  readonly status: string;
}

export interface BookingDemandErrorResponse {
  readonly request_id?: string;
  readonly message?: string;
  readonly errors?: readonly { readonly message?: string; readonly code?: string }[];
}
