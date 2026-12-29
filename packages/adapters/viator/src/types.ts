/**
 * Wire types derived strictly from Viator Partner API v2.0 OpenAPI 3.0.2.
 */

export interface ViatorImageVariant {
  readonly url: string;
  readonly width?: number;
  readonly height?: number;
}

export interface ViatorProductImage {
  readonly isCover?: boolean;
  readonly variants?: readonly ViatorImageVariant[];
}

export interface ViatorProductDuration {
  readonly fixedDurationInMinutes?: number;
  readonly variableDurationFromMinutes?: number;
  readonly variableDurationToMinutes?: number;
}

export interface ViatorProductPricing {
  readonly summary?: {
    readonly fromPrice: number;
    readonly fromPriceBeforeDiscount?: number;
  };
  readonly currency: string;
  readonly partnerNetFromPrice?: number;
}

export interface ViatorProductSummary {
  readonly productCode: string;
  readonly title?: string;
  readonly description?: string;
  readonly images?: readonly ViatorProductImage[];
  readonly duration?: ViatorProductDuration;
  readonly pricing?: ViatorProductPricing;
  readonly flags?: readonly string[];
  readonly confirmationType?: string;
}

export interface ViatorProductsSearchRequest {
  readonly filtering: {
    readonly destination: string;
    readonly startDate?: string;
    readonly endDate?: string;
  };
  readonly currency: string;
  readonly pagination?: {
    readonly start: number;
    readonly count: number;
  };
}

export interface ViatorProductsSearchResponse {
  readonly products: readonly ViatorProductSummary[];
  readonly totalCount?: number;
}

export interface ViatorPaxMixItem {
  readonly ageBand: 'ADULT' | 'CHILD' | 'INFANT' | 'YOUTH' | 'SENIOR' | 'TRAVELER';
  readonly numberOfTravelers: number;
}

export interface ViatorBookableItem {
  readonly productOptionCode?: string;
  readonly startTime?: string;
  readonly available: boolean;
  readonly unavailableReason?: string;
  readonly totalPrice?: {
    readonly price?: {
      readonly recommendedRetailPrice?: number;
      readonly partnerNetPrice?: number;
    };
  };
}

export interface ViatorAvailabilityCheckResponse {
  readonly currency: string;
  readonly productCode: string;
  readonly travelDate: string;
  readonly bookableItems: readonly ViatorBookableItem[];
}

export type ViatorBookingStatus =
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCELED'
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'ON_HOLD'
  | 'FAILED';

export interface ViatorBookRequest {
  readonly productCode: string;
  readonly productOptionCode?: string;
  readonly travelDate: string;
  readonly startTime?: string;
  readonly currency: string;
  readonly paxMix: readonly ViatorPaxMixItem[];
  readonly bookerInfo: {
    readonly firstName: string;
    readonly lastName: string;
  };
  readonly communication: {
    readonly email: string;
    readonly phone: string;
  };
  readonly partnerBookingRef: string;
}

export interface ViatorBookingResponse {
  readonly status?: ViatorBookingStatus;
  readonly rejectionReasonCode?: string;
  readonly bookingRef?: string;
  readonly partnerBookingRef?: string;
  readonly currency?: string;
  readonly voucherInfo?: {
    readonly url?: string;
    readonly format?: string;
  };
}

export interface ViatorCancelResponse {
  readonly bookingId: string;
  readonly status: string;
  readonly reason?: string;
}

export interface ViatorErrorResponse {
  readonly code?: string;
  readonly message?: string;
  readonly timestamp?: string;
  readonly trackingId?: string;
}

export interface ViatorModalityKey {
  readonly productOptionCode?: string;
  readonly startTime?: string;
}
