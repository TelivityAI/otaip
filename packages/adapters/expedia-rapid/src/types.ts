/**
 * Wire types derived from Expedia Group Rapid API v3 OpenAPI 3.0.1 spec:
 * https://raw.githubusercontent.com/ExpediaGroup/rapid-java-sdk/main/specs.yaml
 */

export interface ExpediaAmount {
  readonly value: string;
  readonly currency: string;
}

export interface ExpediaCharge {
  readonly billable_currency?: ExpediaAmount;
  readonly request_currency?: ExpediaAmount;
}

export interface ExpediaLink {
  readonly method: string;
  readonly href: string;
}

export interface ExpediaTotals {
  readonly inclusive?: ExpediaCharge;
  readonly exclusive?: ExpediaCharge;
  readonly property_inclusive?: ExpediaCharge;
  readonly inclusive_strikethrough?: ExpediaCharge;
  readonly strikethrough?: ExpediaCharge;
  readonly property_inclusive_strikethrough?: ExpediaCharge;
  readonly marketing_fee?: ExpediaCharge;
  readonly gross_profit?: ExpediaCharge;
  readonly minimum_selling_price?: ExpediaCharge;
  readonly property_fees?: ExpediaCharge;
}

export interface ExpediaPricingInformation {
  readonly totals?: ExpediaTotals;
}

export interface ExpediaCancelPenalty {
  readonly currency?: string;
  readonly start?: string;
  readonly end?: string;
  readonly amount?: string;
  readonly nights?: string;
  readonly percent?: string;
}

export interface ExpediaRate {
  readonly id: string;
  readonly status: 'available' | 'price_changed' | 'sold_out' | string;
  readonly available_rooms?: number;
  readonly refundable?: boolean;
  readonly holdable?: boolean;
  readonly current_refundability?: string;
  readonly cancel_penalties?: readonly ExpediaCancelPenalty[];
  readonly occupancy_pricing?: Readonly<Record<string, ExpediaPricingInformation>>;
  readonly links?: Readonly<Record<string, ExpediaLink>>;
  readonly amenities?: Readonly<Record<string, { readonly id?: string; readonly name?: string }>>;
}

export interface ExpediaRoomAvailability {
  readonly id: string;
  readonly room_name?: string;
  readonly rates?: readonly ExpediaRate[];
}

export interface ExpediaPropertyAvailability {
  readonly property_id: string;
  readonly status: 'available' | 'partially_unavailable' | string;
  readonly score?: number;
  readonly rooms?: readonly ExpediaRoomAvailability[];
  readonly links?: Readonly<Record<string, ExpediaLink>>;
}

export interface ExpediaRoomPriceCheck {
  readonly status: 'available' | 'price_changed' | 'sold_out' | string;
  readonly holdable?: boolean;
  readonly occupancy_pricing?: Readonly<Record<string, ExpediaPricingInformation>>;
  readonly links?: Readonly<Record<string, ExpediaLink>>;
}

export interface ExpediaPhoneRequest {
  readonly country_code: string;
  readonly area_code?: string;
  readonly number: string;
}

export interface ExpediaCreateItineraryRoomRequest {
  readonly given_name: string;
  readonly family_name: string;
  readonly smoking?: boolean;
  readonly special_request?: string;
  readonly loyalty_id?: string;
}

export interface ExpediaCreateItineraryRequest {
  readonly affiliate_reference_id?: string;
  readonly hold?: boolean;
  readonly email: string;
  readonly phone: ExpediaPhoneRequest;
  readonly rooms: readonly ExpediaCreateItineraryRoomRequest[];
}

export interface ExpediaItineraryCreation {
  readonly itinerary_id: string;
  readonly links?: Readonly<Record<string, ExpediaLink>>;
  readonly encoded_challenge_config?: string;
}

export interface ExpediaItineraryRoom {
  readonly id?: string;
  readonly confirmation_id?: {
    readonly expedia?: string;
    readonly property?: string;
  };
  readonly given_name?: string;
  readonly family_name?: string;
  readonly status?: 'pending' | 'booked' | 'canceled' | string;
  readonly rate?: {
    readonly pricing?: ExpediaPricingInformation;
  };
  readonly links?: Readonly<Record<string, ExpediaLink>>;
}

export interface ExpediaItinerary {
  readonly itinerary_id: string;
  readonly property_id?: string;
  readonly affiliate_reference_id?: string;
  readonly rooms?: readonly ExpediaItineraryRoom[];
  readonly links?: Readonly<Record<string, ExpediaLink>>;
}

export interface ExpediaErrorResponse {
  readonly type?: string;
  readonly message?: string;
  readonly fields?: readonly { readonly name?: string; readonly type?: string; readonly value?: string }[];
  readonly errors?: readonly { readonly type?: string; readonly message?: string }[];
}
