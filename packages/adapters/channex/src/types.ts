/**
 * Wire types derived from Channex.io Public API v1 OpenAPI 3.1.0 spec:
 * https://openapi.channex.io/public/openapi.json
 */

export type ChannexBookingStatus = 'new' | 'modified' | 'cancelled';

export interface ChannexRestrictionValues {
  readonly availability?: number;
  readonly rate?: string | number;
  readonly min_stay_arrival?: number;
  readonly min_stay_through?: number;
  readonly max_stay?: number;
  readonly closed_to_arrival?: boolean;
  readonly closed_to_departure?: boolean;
  readonly stop_sell?: boolean;
}

export interface ChannexRestrictionsResponse {
  readonly data: Readonly<Record<string, Readonly<Record<string, ChannexRestrictionValues>>>>;
}

export interface ChannexRatePlanResource {
  readonly type: 'rate_plan' | string;
  readonly id: string;
  readonly attributes: {
    readonly title?: string;
    readonly currency?: string;
    readonly property_id?: string;
  };
  readonly relationships?: {
    readonly room_type?: {
      readonly data?: {
        readonly id?: string;
        readonly type?: string;
      };
    };
  };
}

export interface ChannexRatePlansResponse {
  readonly data: readonly ChannexRatePlanResource[];
}

export interface ChannexBookingCustomer {
  readonly name?: string;
  readonly surname?: string;
  readonly mail?: string;
  readonly phone?: string;
  readonly country?: string;
  readonly city?: string;
  readonly address?: string;
  readonly zip?: string;
}

export interface ChannexBookingRoomWrite {
  readonly room_type_id: string;
  readonly rate_plan_id: string;
  readonly days: Readonly<Record<string, string>>;
  readonly occupancy: {
    readonly adults: number;
    readonly children?: number;
    readonly infants?: number;
  };
}

export interface ChannexBookingWrite {
  readonly status?: ChannexBookingStatus;
  readonly property_id: string;
  readonly arrival_date: string;
  readonly departure_date: string;
  readonly ota_name: string;
  readonly ota_reservation_code?: string;
  readonly currency: string;
  readonly customer: ChannexBookingCustomer;
  readonly rooms: readonly ChannexBookingRoomWrite[];
}

export interface ChannexBookingShortResource {
  readonly type: 'booking' | string;
  readonly id: string;
  readonly attributes: {
    readonly id: string;
    readonly status: ChannexBookingStatus | string;
    readonly booking_id: string;
    readonly unique_id: string;
    readonly revision_id: string;
  };
}

export interface ChannexBookingAttributes {
  readonly status?: ChannexBookingStatus | string;
  readonly property_id?: string;
  readonly arrival_date?: string;
  readonly departure_date?: string;
  readonly ota_name?: string;
  readonly ota_reservation_code?: string;
  readonly currency?: string;
  readonly amount?: string;
  readonly customer?: ChannexBookingCustomer;
  readonly rooms?: readonly {
    readonly room_type_id?: string;
    readonly rate_plan_id?: string;
    readonly days?: Readonly<Record<string, string>>;
    readonly occupancy?: {
      readonly adults?: number;
      readonly children?: number;
      readonly infants?: number;
    };
  }[];
}

export interface ChannexBookingResource {
  readonly type: 'booking' | string;
  readonly id: string;
  readonly attributes: ChannexBookingAttributes;
}

export interface ChannexEnvelope<T> {
  readonly data: T;
}

export interface ChannexErrorResponse {
  readonly errors?: {
    readonly code?: string;
    readonly title?: string;
    readonly detail?: string;
  };
}
