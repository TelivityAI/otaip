/**
 * Wire types derived strictly from Beds24 API v2 OpenAPI 3.0.0 spec:
 * https://beds24.com/api/v2/apiV2.yaml
 */

export type Beds24BookingStatus =
  | 'confirmed'
  | 'request'
  | 'new'
  | 'cancelled'
  | 'black'
  | 'inquiry';

export interface Beds24TokenResponse {
  readonly token?: string;
  readonly expiresIn?: number;
}

export interface Beds24TokenDetailsResponse {
  readonly validToken?: boolean;
}

export interface Beds24UnsuccessfulResponse {
  readonly success: false;
  readonly type: string;
  readonly code: number;
  readonly error: string;
}

export interface Beds24OfferItem {
  readonly offerId?: number;
  readonly offerName?: string;
  readonly price?: number;
  readonly unitsAvailable?: number;
}

export interface Beds24RoomOffers {
  readonly roomId: number;
  readonly propertyId: number;
  readonly offers?: readonly Beds24OfferItem[];
}

export interface Beds24OffersResponse {
  readonly success?: boolean;
  readonly type?: string;
  readonly data?: readonly Beds24RoomOffers[];
}

export interface Beds24NewBookingWrite {
  readonly id?: number;
  readonly roomId?: number;
  readonly status?: Beds24BookingStatus;
  readonly arrival?: string;
  readonly departure?: string;
  readonly numAdult?: number;
  readonly numChild?: number;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly mobile?: string;
  readonly price?: number;
  readonly reference?: string;
  readonly apiReference?: string;
}

export interface Beds24PostError {
  readonly action?: string;
  readonly field?: string;
  readonly message?: string;
}

export interface Beds24MultiplePostResponse {
  readonly success?: boolean;
  readonly new?: {
    readonly id?: number | string;
    readonly field?: string;
  };
  readonly modified?: {
    readonly id?: number | string;
    readonly field?: string;
  };
  readonly errors?: readonly Beds24PostError[];
}

export interface Beds24BookingRecord {
  readonly id: number;
  readonly propertyId?: number;
  readonly roomId?: number;
  readonly status?: Beds24BookingStatus | string;
  readonly arrival?: string;
  readonly departure?: string;
  readonly numAdult?: number;
  readonly numChild?: number;
  readonly firstName?: string;
  readonly lastName?: string;
  readonly email?: string;
  readonly price?: number;
  readonly reference?: string;
  readonly apiReference?: string;
}

export interface Beds24BookingsResponse {
  readonly success?: boolean;
  readonly data?: readonly Beds24BookingRecord[];
}
