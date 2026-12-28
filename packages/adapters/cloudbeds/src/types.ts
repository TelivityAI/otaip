/**
 * Wire types derived from Cloudbeds PMS API v1.3 OpenAPI 3.0.1 spec:
 * https://raw.githubusercontent.com/cloudbeds/openapi-specs/main/src/pms-v1.3-openapi.yaml
 */

export interface CloudbedsCurrency {
  readonly currencyCode?: string;
  readonly currencySymbol?: string;
  readonly currencyPosition?: 'before' | 'after' | string;
}

export interface CloudbedsPropertyRoom {
  readonly roomTypeID: string;
  readonly roomTypeName?: string;
  readonly roomTypeNameShort?: string;
  readonly roomRate?: number | string;
  readonly roomRateID?: string;
  readonly ratePlanNamePublic?: string;
  readonly roomsAvailable?: number;
}

export interface CloudbedsAvailableProperty {
  readonly propertyID: string;
  readonly propertyCurrency?: readonly CloudbedsCurrency[];
  readonly propertyRooms?: readonly CloudbedsPropertyRoom[];
}

export interface CloudbedsAvailableRoomTypesResponse {
  readonly success: boolean;
  readonly message?: string;
  readonly data?: readonly CloudbedsAvailableProperty[];
}

export interface CloudbedsGetRateResponse {
  readonly success: boolean;
  readonly message?: string;
  readonly data?: {
    readonly rateID?: string;
    readonly roomRate?: number | string;
    readonly totalRate?: number | string;
    readonly roomsAvailable?: number;
  };
}

export interface CloudbedsPostReservationResponse {
  readonly success: boolean;
  readonly message?: string;
  readonly reservationID?: string;
  readonly status?: 'not_confirmed' | 'confirmed' | string;
  readonly grandTotal?: number | string;
}

export interface CloudbedsGetReservationResponse {
  readonly success: boolean;
  readonly message?: string;
  readonly data?: {
    readonly propertyID?: string;
    readonly reservationID?: string;
    readonly thirdPartyIdentifier?: string;
    readonly status?:
      | 'confirmed'
      | 'not_confirmed'
      | 'canceled'
      | 'checked_in'
      | 'checked_out'
      | 'no_show'
      | string;
    readonly total?: number | string;
  };
}

export interface CloudbedsPutReservationResponse {
  readonly success: boolean;
  readonly message?: string | null;
  readonly data?: Record<string, unknown> | null;
}
