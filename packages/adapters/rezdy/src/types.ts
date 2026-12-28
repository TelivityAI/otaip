/**
 * Wire types derived strictly from Rezdy Agent API v1 OpenAPI 3.0.1.
 */

export interface RezdyError {
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

export interface RezdyRequestStatus {
  readonly success: boolean;
  readonly version?: string;
  readonly error?: RezdyError;
}

export interface RezdyAddress {
  readonly addressLine?: string;
  readonly city?: string;
  readonly state?: string;
  readonly countryCode?: string;
  readonly latitude?: number;
  readonly longitude?: number;
}

export interface RezdyImage {
  readonly id?: number;
  readonly itemUrl?: string;
  readonly mediumSizeUrl?: string;
  readonly largeSizeUrl?: string;
}

export interface RezdyPriceOption {
  readonly id?: number;
  readonly price?: number;
  readonly label?: string;
  readonly seatsUsed?: number;
}

export interface RezdyProduct {
  readonly productCode: string;
  readonly name?: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly advertisedPrice?: number;
  readonly currency?: string;
  readonly quantityRequiredMax?: number;
  readonly priceOptions?: readonly RezdyPriceOption[];
  readonly images?: readonly RezdyImage[];
  readonly locationAddress?: RezdyAddress;
  readonly bookingMode?: string;
}

export interface RezdyProductListResponse {
  readonly requestStatus: RezdyRequestStatus;
  readonly products?: readonly RezdyProduct[];
}

export interface RezdyBookingQuantity {
  readonly optionLabel: string;
  readonly value: number;
}

export interface RezdyBookingItemCreate {
  readonly productCode: string;
  readonly startTime?: string;
  readonly startTimeLocal?: string;
  readonly quantities: readonly RezdyBookingQuantity[];
}

export interface RezdyCustomer {
  readonly firstName: string;
  readonly lastName: string;
  readonly email?: string;
  readonly phone?: string;
}

export interface RezdyBookingCreateRequest {
  readonly customer: RezdyCustomer;
  readonly items: readonly RezdyBookingItemCreate[];
  readonly resellerReference?: string;
  readonly sendNotifications?: boolean;
}

export type RezdyBookingStatus =
  | 'PROCESSING'
  | 'NEW'
  | 'ON_HOLD'
  | 'PENDING_SUPPLIER'
  | 'PENDING_CUSTOMER'
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'ABANDONED_CART';

export interface RezdyBooking {
  readonly orderNumber: string;
  readonly status: RezdyBookingStatus | string;
  readonly resellerReference?: string;
}

export interface RezdyBookingResponse {
  readonly requestStatus: RezdyRequestStatus;
  readonly booking?: RezdyBooking;
}

export interface RezdyModalityKey {
  readonly optionLabel: string;
  readonly startTimeLocal?: string;
}
