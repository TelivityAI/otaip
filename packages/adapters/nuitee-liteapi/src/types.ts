/**
 * Wire types derived from Nuitee Connect / LiteAPI v3.0 OpenAPI 3.0.0 specs:
 *   - https://docs.liteapi.travel/openapi/api-search.json
 *   - https://docs.liteapi.travel/openapi/api-booking.json
 *   - https://docs.liteapi.travel/openapi/api-hotel-data.json
 */

export interface NuiteeMoneyEntry {
  readonly amount: number;
  readonly currency: string;
}

export interface NuiteeRate {
  readonly rateId: string;
  readonly name?: string;
  readonly boardType?: string;
  readonly boardName?: string;
  readonly retailRate?: {
    readonly total?: readonly NuiteeMoneyEntry[];
    readonly suggestedSellingPrice?: readonly NuiteeMoneyEntry[];
  };
  readonly cancellationPolicies?: {
    readonly refundableTag?: string;
    readonly cancelPolicyInfos?: readonly {
      readonly cancelTime?: string;
      readonly amount?: number;
      readonly currency?: string;
      readonly type?: string;
    }[];
  };
}

export interface NuiteeRoomType {
  readonly roomTypeId?: string;
  readonly name?: string;
  readonly offerId: string;
  readonly rates?: readonly NuiteeRate[];
  readonly offerRetailRate?: {
    readonly amount?: number;
    readonly currency?: string;
  };
}

export interface NuiteeHotelRateData {
  readonly hotelId: string;
  readonly roomTypes?: readonly NuiteeRoomType[];
}

export interface NuiteeSearchRequest {
  readonly hotelIds?: readonly string[];
  readonly cityName?: string;
  readonly countryCode?: string;
  readonly occupancies: readonly {
    readonly adults: number;
    readonly children?: readonly number[];
  }[];
  readonly currency: string;
  readonly guestNationality: string;
  readonly checkin: string;
  readonly checkout: string;
}

export interface NuiteeSearchResponse {
  readonly data?: readonly NuiteeHotelRateData[];
  readonly sandbox?: boolean;
}

export interface NuiteePrebookRequest {
  readonly offerId: string;
  readonly usePaymentSdk: boolean;
}

export interface NuiteePrebookResponse {
  readonly data?: {
    readonly prebookId: string;
    readonly offerId?: string;
    readonly hotelId?: string;
    readonly currency?: string;
    readonly price?: number;
    readonly priceDifferencePercent?: number;
    readonly cancellationChanged?: boolean;
    readonly boardChanged?: boolean;
  };
}

export interface NuiteeBookRequest {
  readonly prebookId: string;
  readonly clientReference?: string;
  readonly holder: {
    readonly firstName: string;
    readonly lastName: string;
    readonly email: string;
    readonly phone: string;
  };
  readonly guests: readonly {
    readonly occupancyNumber: number;
    readonly firstName: string;
    readonly lastName: string;
    readonly email: string;
    readonly phone?: string;
  }[];
  readonly payment: {
    readonly method: 'ACC_CREDIT_CARD' | 'WALLET' | 'CREDIT';
  };
}

export interface NuiteeBookingData {
  readonly bookingId: string;
  readonly clientReference?: string;
  readonly status?: string;
  readonly hotelConfirmationCode?: string;
  readonly supplierBookingId?: string;
  readonly price?: number;
  readonly currency?: string;
}

export interface NuiteeBookingResponse {
  readonly data?: NuiteeBookingData;
  readonly sandbox?: boolean;
}

export interface NuiteeCancelResponse {
  readonly data?: {
    readonly bookingId?: string;
    readonly status?: string;
    readonly cancellation_fee?: number;
    readonly refund_amount?: number;
    readonly currency?: string;
  };
  readonly sandbox?: boolean;
}

export interface NuiteeErrorResponse {
  readonly error?: {
    readonly code?: number | string;
    readonly message?: string;
    readonly description?: string;
  };
  readonly message?: string;
}
