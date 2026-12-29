/**
 * Wire types derived from Hostaway public REST/JSON API v1 documentation:
 * https://api.hostaway.com/documentation
 *
 * Note: Hostaway encodes booleans as `0` | `1` integers on many resources.
 */

import type { HostawayCreateChannelId } from './config.js';

export type HostawayBool = 0 | 1;

export interface HostawayTokenResponse {
  readonly token_type?: string;
  readonly expires_in?: number;
  readonly access_token?: string;
}

export interface HostawayEnvelope<T> {
  readonly status: 'success' | 'fail' | string;
  readonly result?: T;
  readonly message?: string;
}

export interface HostawayListing {
  readonly id: number;
  readonly name?: string;
  readonly externalListingName?: string;
  readonly price?: number;
  readonly currencyCode?: string;
  readonly personCapacity?: number;
  readonly lat?: number;
  readonly lng?: number;
  readonly cancellationPolicy?: string;
  readonly isBookingEngineActive?: HostawayBool | boolean;
}

export interface HostawayPriceComponent {
  readonly listingFeeSettingId?: number;
  readonly type: 'price' | 'tax' | 'fee' | 'discount' | string;
  readonly name?: string;
  readonly total?: number;
}

export interface HostawayPriceDetailsResponse {
  readonly totalPrice: number;
  readonly components?: readonly HostawayPriceComponent[];
}

export interface HostawayReservationWrite {
  readonly channelId: HostawayCreateChannelId;
  readonly listingMapId: number;
  readonly isManuallyChecked: HostawayBool;
  readonly isInitial: HostawayBool;
  readonly guestName: string;
  readonly guestFirstName: string;
  readonly guestLastName: string;
  readonly guestEmail?: string;
  readonly phone?: string;
  readonly numberOfGuests: number;
  readonly adults: number;
  readonly children?: number;
  readonly arrivalDate: string;
  readonly departureDate: string;
  readonly totalPrice: number;
  readonly currency: string;
  readonly externalReservationId?: string;
}

export interface HostawayReservation {
  readonly id: number;
  readonly listingMapId?: number;
  readonly channelId?: number;
  readonly status?: string;
  readonly arrivalDate?: string;
  readonly departureDate?: string;
  readonly totalPrice?: number;
  readonly currency?: string;
  readonly guestName?: string;
  readonly guestFirstName?: string;
  readonly guestLastName?: string;
  readonly guestEmail?: string;
  readonly numberOfGuests?: number;
  readonly externalReservationId?: string;
  readonly channelReservationId?: string;
  readonly isProcessed?: HostawayBool | boolean;
  readonly isManuallyChecked?: HostawayBool | boolean;
  readonly isInitial?: HostawayBool | boolean;
  readonly isInstantBooked?: HostawayBool | boolean;
}
