/**
 * Wire types derived strictly from SiteMinder Channels Plus Channel API
 * embedded OpenAPI 3.0.0 specs in https://developer.siteminder.com/llms-full.txt
 */

export interface SiteMinderTranslationText {
  readonly text: string;
  readonly language: string;
}

export interface SiteMinderRoomPrice {
  readonly totalPrice: number;
  readonly dealCode?: string;
  readonly totalCommissionPercentage: number;
  readonly siteminderCommissionPercentage: number;
  readonly channelCommissionPercentage: number;
}

export interface SiteMinderRoomRate {
  readonly roomRateUuid: string;
  readonly roomTypeName?: SiteMinderTranslationText;
  readonly roomTypeDescription?: SiteMinderTranslationText;
  readonly ratePlanName?: string;
  readonly breakfastIncluded?: boolean;
  readonly adults?: number;
  readonly children?: number;
  readonly rateType?: 'sell' | 'net' | string;
  readonly prices?: readonly SiteMinderRoomPrice[];
}

export interface SiteMinderProperty {
  readonly uuid: string;
  readonly name: string;
  readonly latitude?: number;
  readonly longitude?: number;
  readonly currency: string;
  readonly rooms?: readonly SiteMinderRoomRate[];
}

export interface SiteMinderCreatePendingReservationRoom {
  readonly roomRateUuid: string;
  readonly adults: number;
  readonly children: number;
  readonly applyDeal?: boolean | null;
}

export interface SiteMinderCreatePendingReservationRequest {
  readonly checkin: string;
  readonly checkout: string;
  readonly dealCode?: string | null;
  readonly netInvoicing?: boolean;
  readonly rooms: readonly SiteMinderCreatePendingReservationRoom[];
}

export interface SiteMinderPendingReservationResponse {
  readonly propertyUuid: string;
  readonly bookingReferenceId: string;
  readonly expiresInMinutes?: number;
  readonly currencyCode: string;
  readonly paymentTotal: number;
  readonly paymentTotalLessCommission?: number;
}

export interface SiteMinderModifyReservationRequest {
  readonly guestTitle?: string | null;
  readonly guestFirstName?: string | null;
  readonly guestLastName?: string | null;
  readonly guestEmail?: string | null;
  readonly guestPhoneNumber?: string | null;
}

export interface SiteMinderReservationSummary {
  readonly bookingReferenceId: string;
  readonly propertyUuid?: string;
  readonly propertyName?: string;
  readonly bookedOnDate?: string;
  readonly checkInDate?: string;
  readonly checkOutDate?: string;
  readonly currencyCode?: string;
  readonly paymentTotal?: number;
  readonly status?: string;
}

export interface SiteMinderErrorResponse {
  readonly code?: string;
  readonly message?: string;
  readonly errors?: readonly { readonly code?: string; readonly message?: string }[];
}
