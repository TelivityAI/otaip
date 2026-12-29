/**
 * Wire types derived strictly from OCTO OpenAPI 3.1.0 (`OCTO-API.yaml` v1.0)
 * and the official `octo/pricing` capability schema.
 */

export type OctoAvailabilityStatus =
  | 'AVAILABLE'
  | 'FREESALE'
  | 'SOLD_OUT'
  | 'LIMITED'
  | 'CLOSED';

export type OctoBookingStatus =
  | 'ON_HOLD'
  | 'CONFIRMED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REDEEMED'
  | 'PENDING'
  | 'REJECTED';

export type OctoDurationUnit = 'hour' | 'minute' | 'day';
export type OctoRedemptionMethod = 'DIGITAL' | 'PRINT' | 'MANIFEST';
export type OctoDeliveryFormat = 'PDF_URL' | 'QRCODE';

export interface OctoPricing {
  readonly original: number;
  readonly retail: number;
  readonly net: number | null;
  readonly currency: string;
  readonly currencyPrecision: number;
  readonly unitId?: string;
}

export interface OctoUnitRestrictions {
  readonly minAge: number;
  readonly maxAge: number;
  readonly idRequired: boolean;
  readonly minQuantity: number | null;
  readonly maxQuantity: number | null;
  readonly paxCount: number;
  readonly accompaniedBy: readonly string[];
}

export interface OctoUnit {
  readonly id: string;
  readonly internalName: string;
  readonly reference?: string | null;
  readonly type: string;
  readonly requiredContactFields?: readonly string[];
  readonly restrictions: OctoUnitRestrictions;
  readonly pricingFrom?: readonly OctoPricing[];
}

export interface OctoOptionRestrictions {
  readonly minUnits?: number;
  readonly maxUnits?: number | null;
}

export interface OctoOption {
  readonly id: string;
  readonly default: boolean;
  readonly internalName: string;
  readonly reference: string | null;
  readonly availabilityLocalStartTimes: readonly string[];
  readonly cancellationCutoff: string;
  readonly cancellationCutoffAmount: number;
  readonly cancellationCutoffUnit: OctoDurationUnit;
  readonly requiredContactFields: readonly string[];
  readonly restrictions: OctoOptionRestrictions;
  readonly units: readonly OctoUnit[];
  readonly pricingFrom?: readonly OctoPricing[];
}

export interface OctoProduct {
  readonly id: string;
  readonly internalName: string;
  readonly reference: string | null;
  readonly locale: string;
  readonly timeZone?: string;
  readonly allowFreesale: boolean;
  readonly instantConfirmation: boolean;
  readonly instantDelivery: boolean;
  readonly availabilityRequired: boolean;
  readonly availabilityType: 'START_TIME' | 'OPENING_HOURS' | string;
  readonly deliveryFormats: readonly OctoDeliveryFormat[];
  readonly deliveryMethods: readonly string[];
  readonly redemptionMethod: OctoRedemptionMethod;
  readonly options: readonly OctoOption[];
  // Optional fields added when `octo/content` capability is negotiated
  readonly title?: string;
  readonly shortDescription?: string;
  readonly description?: string;
  readonly duration?: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly coverImageUrl?: string;
  readonly bannerImageUrl?: string;
}

export interface OctoAvailability {
  readonly id: string;
  readonly localDateTimeStart: string;
  readonly localDateTimeEnd: string;
  readonly allDay: boolean;
  readonly available: boolean;
  readonly status: OctoAvailabilityStatus;
  readonly vacancies: number | null;
  readonly capacity: number | null;
  readonly maxUnits: number | null;
  readonly utcCutoffAt: string;
  readonly openingHours: readonly { readonly from: string; readonly to: string }[];
  readonly unitPricing?: readonly OctoPricing[];
  readonly pricing?: OctoPricing;
}

export interface OctoContact {
  readonly fullName?: string;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly emailAddress?: string;
  readonly phoneNumber?: string;
  readonly locales?: readonly string[];
  readonly postalCode?: string;
  readonly country?: string;
  readonly notes?: string;
}

export interface OctoDeliveryOption {
  readonly deliveryFormat: OctoDeliveryFormat;
  readonly deliveryValue: string;
}

export interface OctoTicket {
  readonly redemptionMethod: OctoRedemptionMethod;
  readonly utcRedeemedAt: string | null;
  readonly deliveryOptions: readonly OctoDeliveryOption[];
}

export interface OctoUnitItemRequest {
  readonly uuid?: string;
  readonly unitId: string;
  readonly resellerReference?: string;
  readonly contact?: OctoContact;
}

export interface OctoUnitItem {
  readonly uuid: string;
  readonly unitId: string;
  readonly resellerReference?: string | null;
  readonly supplierReference?: string | null;
  readonly status?: OctoBookingStatus;
  readonly ticket?: OctoTicket | null;
  readonly pricing?: OctoPricing;
}

export interface OctoBooking {
  readonly id: string;
  readonly uuid: string;
  readonly testMode: boolean;
  readonly resellerReference: string | null;
  readonly supplierReference: string | null;
  readonly status: OctoBookingStatus;
  readonly utcCreatedAt: string;
  readonly utcUpdatedAt: string;
  readonly utcExpiresAt: string | null;
  readonly utcRedeemedAt: string | null;
  readonly utcConfirmedAt: string | null;
  readonly productId: string;
  readonly product?: OctoProduct;
  readonly optionId: string;
  readonly option?: OctoOption;
  readonly cancellable: boolean;
  readonly cancellation?: {
    readonly refund?: string;
    readonly reason?: string | null;
    readonly utcCancelledAt?: string;
  } | null;
  readonly freesale: boolean;
  readonly availabilityId: string;
  readonly availability?: OctoAvailability;
  readonly contact: OctoContact;
  readonly notes: string | null;
  readonly deliveryMethods: readonly string[];
  readonly voucher?: OctoTicket | null;
  readonly unitItems: readonly OctoUnitItem[];
  readonly pricing?: OctoPricing;
}

export interface OctoSupplier {
  readonly id: string;
  readonly name: string;
  readonly endpoint: string;
  readonly contact: {
    readonly website: string | null;
    readonly email: string | null;
    readonly telephone: string | null;
    readonly address: string | null;
  };
}

export interface OctoAvailabilityRequest {
  readonly productId: string;
  readonly optionId: string;
  readonly localDateStart?: string;
  readonly localDateEnd?: string;
  readonly availabilityIds?: readonly string[];
  readonly units?: readonly { readonly id: string; readonly quantity: number }[];
}

export interface OctoBookingReservationRequest {
  readonly uuid?: string;
  readonly productId: string;
  readonly optionId: string;
  readonly availabilityId?: string;
  readonly expirationMinutes?: number;
  readonly notes?: string;
  readonly unitItems: readonly OctoUnitItemRequest[];
}

export interface OctoBookingConfirmRequest {
  readonly resellerReference?: string;
  readonly emailReceipt?: boolean;
  readonly notes?: string;
  readonly contact?: OctoContact;
}

export interface OctoBookingCancelRequest {
  readonly reason?: string;
  readonly force?: boolean;
}

export interface OctoErrorResponse {
  readonly error?: string;
  readonly errorMessage?: string;
  readonly errorCode?: string;
}

export interface OctoModalityKey {
  readonly optionId: string;
  readonly availabilityId?: string;
  readonly defaultUnitId: string;
  readonly childUnitId?: string;
}
