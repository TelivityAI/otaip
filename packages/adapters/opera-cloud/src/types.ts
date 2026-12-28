/**
 * Wire types derived from Oracle OPERA Cloud OHIP Distribution v1 Swagger 2.0 specs (v26.4):
 * https://github.com/oracle/hospitality-api-docs/tree/main/rest-api-specs/distribution/v1
 */

export interface OperaTokenResponse {
  readonly access_token: string;
  readonly token_type?: string;
  readonly expires_in?: number;
  readonly oracle_tk_context?: string;
}

export interface OperaAmount {
  readonly amountBeforeTax?: number;
  readonly amountAfterTax?: number;
  readonly currencyCode?: string;
}

export interface OperaOffer {
  readonly bookingCode: string;
  readonly offerName?: string;
  readonly availabilityStatus?: string;
  readonly roomType?: string;
  readonly ratePlanCode?: string;
  readonly total?: OperaAmount;
}

export interface OperaRoomStay {
  readonly propertyInfo?: {
    readonly hotelCode?: string;
    readonly hotelName?: string;
  };
  readonly offers?: readonly OperaOffer[];
}

export interface OperaShopOffersResponse {
  readonly roomStays?: readonly OperaRoomStay[];
}

export interface OperaCheckOfferRequest {
  readonly arrivalDate: string;
  readonly departureDate: string;
  readonly adults: number;
  readonly children?: number;
  readonly childrenAges?: readonly number[];
  readonly roomType?: string;
  readonly ratePlanCode?: string;
  readonly bookingCode: string;
}

export interface OperaCheckOfferResponse {
  readonly offer?: OperaOffer;
  readonly roomStays?: readonly OperaRoomStay[];
}

export interface OperaReservationId {
  readonly id: string;
  readonly type: string;
}

export interface OperaCreateReservationResponse {
  readonly reservations?: {
    readonly reservation?: readonly {
      readonly reservationIdList?: readonly OperaReservationId[];
      readonly reservationStatus?: string;
      readonly roomStay?: {
        readonly total?: OperaAmount;
      };
    }[];
  };
}

export interface OperaGetReservationResponse {
  readonly reservations?: {
    readonly reservation?: readonly {
      readonly reservationIdList?: readonly OperaReservationId[];
      readonly reservationStatus?: string;
      readonly externalReferences?: readonly { readonly id?: string; readonly idContext?: string }[];
      readonly roomStay?: {
        readonly total?: OperaAmount;
      };
    }[];
  };
}

export interface OperaCancelReservationResponse {
  readonly cancellationNumber?: {
    readonly id?: string;
    readonly type?: string;
  };
  readonly status?: string;
}
