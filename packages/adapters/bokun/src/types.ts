/**
 * Wire types derived strictly from Bókun REST API v1 OpenAPI 3.0.1 (`rest-v1.yaml`).
 */

export type BokunBookingStatus =
  | 'CART'
  | 'REQUESTED'
  | 'RESERVED'
  | 'CONFIRMED'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'CANCELLED'
  | 'ERROR'
  | 'ARRIVED'
  | 'NO_SHOW'
  | 'REJECTED';

export interface BokunActivityQuery {
  readonly textFilter?: string;
  readonly startDate?: string;
  readonly endDate?: string;
  readonly participants?: number;
  readonly page?: number;
  readonly pageSize?: number;
}

export interface BokunSearchResultItem {
  readonly id: string;
  readonly title?: string;
  readonly excerpt?: string;
  readonly summary?: string;
  readonly price?: number;
  readonly keyPhoto?: {
    readonly originalUrl?: string;
  };
  readonly location?: {
    readonly latitude?: number;
    readonly longitude?: number;
  };
  readonly locationCode?: {
    readonly name?: string;
  };
  readonly flags?: readonly string[];
}

export interface BokunSearchResponse {
  readonly items: readonly BokunSearchResultItem[];
  readonly totalHits?: number;
}

export interface BokunActivityAvailabilityDto {
  readonly id: string;
  readonly activityId: number;
  readonly startTime?: string;
  readonly startTimeId?: number;
  readonly defaultRateId?: number;
  readonly defaultPrice?: number;
  readonly availabilityCount?: number;
  readonly soldOut?: boolean;
  readonly unavailable?: boolean;
}

export interface BokunSingleActivityBookingRequest {
  readonly activityRequest: {
    readonly activityId: number;
    readonly rateId?: number;
    readonly startTimeId?: number;
    readonly date: string;
    readonly pricingCategoryBookings: readonly {
      readonly pricingCategoryId: number;
    }[];
  };
  readonly customer: {
    readonly firstName: string;
    readonly lastName: string;
    readonly email: string;
  };
  readonly externalBookingReference: string;
  readonly paymentOption: string;
  readonly sendCustomerNotification?: boolean;
}

export interface BokunBookingDetails {
  readonly bookingId?: number;
  readonly confirmationCode: string;
  readonly externalBookingReference?: string;
  readonly status: BokunBookingStatus;
  readonly currency?: string;
  readonly totalPrice?: number;
}

export interface BokunCancelResponse {
  readonly message?: string;
}

export interface BokunErrorResponse {
  readonly message?: string;
  readonly error?: string;
}

export interface BokunModalityKey {
  readonly startTimeId?: number;
  readonly rateId?: number;
  readonly adultPricingCategoryId?: number;
  readonly childPricingCategoryId?: number;
}
