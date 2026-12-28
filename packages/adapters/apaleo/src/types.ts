/**
 * Wire types derived strictly from Apaleo PMS Swagger 2.0 specifications:
 *   - https://api.apaleo.com/swagger/booking-v1/swagger.json
 *   - https://api.apaleo.com/swagger/inventory-v1/swagger.json
 */

import type { ApaleoChannelCode } from './config.js';

export type ApaleoReservationStatus =
  | 'Confirmed'
  | 'InHouse'
  | 'CheckedOut'
  | 'Canceled'
  | 'NoShow';

export interface ApaleoTokenResponse {
  readonly access_token: string;
  readonly token_type?: string;
  readonly expires_in?: number;
  readonly scope?: string;
}

export interface ApaleoMonetaryValue {
  readonly amount: number;
  readonly currency: string;
}

export interface ApaleoEmbeddedProperty {
  readonly id: string;
  readonly code?: string;
  readonly name?: string;
  readonly description?: string;
}

export interface ApaleoOfferUnitGroup {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly description: string;
  readonly maxPersons: number;
  readonly rank?: number;
  readonly type: 'BedRoom' | 'MeetingRoom' | 'EventSpace' | 'ParkingLot' | 'Other' | string;
}

export interface ApaleoEmbeddedRatePlan {
  readonly id: string;
  readonly code?: string;
  readonly name?: string;
  readonly description?: string;
  readonly isSubjectToCityTax: boolean;
}

export interface ApaleoOfferCancellationFee {
  readonly code?: string;
  readonly name?: string;
  readonly description?: string;
  readonly dueDateTime: string;
  readonly fee?: ApaleoMonetaryValue;
}

export interface ApaleoOfferTimeSlice {
  readonly from: string;
  readonly to: string;
  readonly availableUnits: number;
  readonly totalGrossAmount: ApaleoMonetaryValue;
}

export interface ApaleoOffer {
  readonly arrival: string;
  readonly departure: string;
  readonly unitGroup: ApaleoOfferUnitGroup;
  readonly minGuaranteeType: 'PM6Hold' | 'CreditCard' | 'Prepayment' | 'Company' | string;
  readonly availableUnits: number;
  readonly ratePlan: ApaleoEmbeddedRatePlan;
  readonly totalGrossAmount: ApaleoMonetaryValue;
  readonly cancellationFee: ApaleoOfferCancellationFee;
  readonly timeSlices: readonly ApaleoOfferTimeSlice[];
  readonly isCorporate: boolean;
  readonly prePaymentAmount: ApaleoMonetaryValue;
}

export interface ApaleoStayOffersResponse {
  readonly property: ApaleoEmbeddedProperty;
  readonly offers: readonly ApaleoOffer[];
}

export interface ApaleoPerson {
  readonly firstName?: string;
  readonly lastName: string;
  readonly email?: string;
  readonly phone?: string;
}

export interface ApaleoCreateReservationTimeSlice {
  readonly ratePlanId: string;
  readonly totalAmount?: ApaleoMonetaryValue;
}

export interface ApaleoCreateReservation {
  readonly arrival: string;
  readonly departure: string;
  readonly adults: number;
  readonly childrenAges?: readonly number[];
  readonly externalCode?: string;
  readonly channelCode: ApaleoChannelCode;
  readonly primaryGuest?: ApaleoPerson;
  readonly timeSlices: readonly ApaleoCreateReservationTimeSlice[];
}

export interface ApaleoCreateBookingRequest {
  readonly booker: ApaleoPerson;
  readonly reservations: readonly ApaleoCreateReservation[];
  readonly transactionReference?: string;
}

export interface ApaleoReservationCreated {
  readonly id: string;
}

export interface ApaleoBookingCreatedResponse {
  readonly id: string;
  readonly reservationIds: readonly ApaleoReservationCreated[];
}

export interface ApaleoReservationModel {
  readonly id: string;
  readonly bookingId: string;
  readonly status: ApaleoReservationStatus | string;
  readonly property: ApaleoEmbeddedProperty;
  readonly ratePlan: ApaleoEmbeddedRatePlan;
  readonly unitGroup: ApaleoOfferUnitGroup;
  readonly totalGrossAmount: ApaleoMonetaryValue;
  readonly arrival: string;
  readonly departure: string;
  readonly adults: number;
  readonly childrenAges?: readonly number[];
  readonly externalCode?: string;
  readonly primaryGuest?: ApaleoPerson;
  readonly balance?: ApaleoMonetaryValue;
}

export interface ApaleoPropertyListResponse {
  readonly properties?: readonly {
    readonly id: string;
    readonly code?: string;
    readonly name?: string;
  }[];
  readonly count?: number;
}

export interface ApaleoMessageItemCollection {
  readonly messages?: readonly string[];
}
