/**
 * Wire types derived strictly from FareHarbor External API v1 OpenAPI 3.1.0.
 */

export interface FareHarborLocation {
  readonly latitude?: number;
  readonly longitude?: number;
  readonly address?: string;
}

export interface FareHarborCompany {
  readonly shortname: string;
  readonly name?: string;
  readonly currency?: string;
  readonly primary_location?: FareHarborLocation;
}

export interface FareHarborCompaniesResponse {
  readonly companies: readonly FareHarborCompany[];
}

export interface FareHarborCustomerPrototype {
  readonly pk: number;
  readonly display_name?: string;
  readonly total?: number;
  readonly total_including_tax?: number;
}

export interface FareHarborItem {
  readonly pk: number;
  readonly name?: string;
  readonly headline?: string;
  readonly description?: string;
  readonly description_text?: string;
  readonly image_cdn_url?: string;
  readonly images?: readonly { readonly image_cdn_url?: string }[];
  readonly primary_location?: FareHarborLocation;
  readonly location?: string;
  readonly customer_prototypes?: readonly FareHarborCustomerPrototype[];
  readonly effective_cancellation_policy?: {
    readonly type?: string;
    readonly cutoff?: number;
  };
}

export interface FareHarborItemsResponse {
  readonly items: readonly FareHarborItem[];
}

export interface FareHarborCustomerTypeRate {
  readonly pk: number;
  readonly capacity?: number | null;
  readonly customer_prototype?: FareHarborCustomerPrototype;
  readonly total?: number;
  readonly total_including_tax?: number;
}

export interface FareHarborAvailability {
  readonly pk: number;
  readonly start_at?: string;
  readonly end_at?: string;
  readonly capacity?: number;
  readonly headline?: string;
  readonly customer_type_rates?: readonly FareHarborCustomerTypeRate[];
}

export interface FareHarborAvailabilitiesResponse {
  readonly availabilities: readonly FareHarborAvailability[];
}

export interface FareHarborBookingCreateRequest {
  readonly contact: {
    readonly name: string;
    readonly email: string;
    readonly phone: string;
  };
  readonly customers: readonly {
    readonly customer_type_rate: number;
  }[];
  readonly external_id?: string;
}

export type FareHarborBookingStatus = 'booked' | 'cancelled' | 'rebooked';

export interface FareHarborBooking {
  readonly uuid: string;
  readonly display_id?: string;
  readonly status: FareHarborBookingStatus | string;
  readonly external_id?: string;
  readonly company?: { readonly shortname?: string };
}

export interface FareHarborBookingResponse {
  readonly booking: FareHarborBooking;
}

export interface FareHarborModalityKey {
  readonly companyShortname: string;
  readonly availabilityPk: number;
  readonly customerTypeRatePk: number;
}
