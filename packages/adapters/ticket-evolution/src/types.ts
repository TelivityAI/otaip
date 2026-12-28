/**
 * Ticket Evolution v9 wire DTOs derived from the official REST docs:
 *   https://victorylive.atlassian.net/wiki/spaces/API
 */

export type TicketEvolutionEventState = 'shown' | 'postponed' | 'canceled' | (string & {});

export type TicketEvolutionDeliveryFormat =
  | 'Physical'
  | 'Eticket'
  | 'TM_mobile'
  | 'Flash_seats'
  | 'Paperless'
  | (string & {});

export type TicketEvolutionShipmentType =
  | 'FedEx'
  | 'LocalPickup'
  | 'Eticket'
  | 'TMMobile'
  | 'FlashSeats'
  | 'Paperless'
  | (string & {});

export type TicketEvolutionOrderState =
  | 'pending'
  | 'open'
  | 'pending_substitution'
  | 'pending_consignment'
  | 'accepted'
  | 'rejected'
  | 'completed'
  | 'canceled'
  | 'canceled_open'
  | 'cancel_proposed'
  | 'canceled_post_acceptance'
  | (string & {});

export interface TicketEvolutionCategoryRef {
  readonly id?: string | number;
  readonly name?: string;
  readonly slug?: string;
  readonly parent?: TicketEvolutionCategoryRef | null;
}

export interface TicketEvolutionVenueRef {
  readonly id?: number | string;
  readonly name?: string;
  readonly slug?: string;
  readonly location?: string;
  readonly time_zone?: string;
  readonly address?: {
    readonly locality?: string;
    readonly region?: string;
    readonly country_code?: string | null;
    readonly latitude?: number | null;
    readonly longitude?: number | null;
  };
}

export interface TicketEvolutionEvent {
  readonly id: number | string;
  readonly name: string;
  readonly state?: TicketEvolutionEventState;
  /** Note: carries trailing `Z` even though value is venue-local wall time. */
  readonly occurs_at?: string | null;
  readonly occurs_at_local?: string | null;
  readonly available_count?: number;
  readonly category?: TicketEvolutionCategoryRef | null;
  readonly venue?: TicketEvolutionVenueRef | null;
}

export interface TicketEvolutionEventsResponse {
  readonly current_page?: number;
  readonly per_page?: number;
  readonly total_entries?: number;
  readonly events?: readonly TicketEvolutionEvent[];
}

export interface TicketEvolutionSearchResultItem extends TicketEvolutionEvent {
  readonly _type?: string;
  readonly products_count?: number;
}

export interface TicketEvolutionSearchResponse {
  readonly total_entries?: number;
  readonly results?: readonly TicketEvolutionSearchResultItem[];
}

export interface TicketEvolutionTicketGroup {
  readonly id: number | string;
  readonly event_id?: number | string;
  readonly type?: 'event' | 'parking' | (string & {});
  readonly section: string;
  readonly row: string;
  readonly quantity?: number;
  readonly available_quantity: number;
  readonly splits: readonly number[];
  readonly wholesale_price: number | string;
  readonly retail_price?: number | string | null;
  readonly retail_price_inclusive?: number | string | null;
  readonly service_fee?: number | string | null;
  readonly face_value?: number | string | null;
  readonly format?: TicketEvolutionDeliveryFormat;
  readonly eticket?: boolean;
  readonly instant_delivery?: boolean;
  readonly in_hand?: boolean | string;
  readonly in_hand_on?: string | null;
  readonly wheelchair?: boolean;
  readonly public_notes?: string | null;
  readonly owned?: boolean;
  readonly automated?: boolean;
}

export interface TicketEvolutionListingsResponse {
  readonly total_entries?: number;
  readonly ticket_groups?: readonly TicketEvolutionTicketGroup[];
}

export interface TicketEvolutionCreateOrderItem {
  readonly ticket_group_id: number | string;
  readonly quantity: number;
  readonly price: number;
  readonly wholesale_price?: number;
}

export interface TicketEvolutionCreateOrderShipment {
  readonly type?: TicketEvolutionShipmentType;
  readonly items: readonly TicketEvolutionCreateOrderItem[];
  readonly ship_to_name?: string;
}

export interface TicketEvolutionCreateOrderEntry {
  readonly buyer_id?: number | string;
  readonly seller_id?: number | string;
  readonly client_id?: number | string;
  readonly seller_reference_number?: string;
  readonly shipped_items: readonly TicketEvolutionCreateOrderShipment[];
  readonly tax: number;
  readonly shipping?: number;
  readonly service_fee?: number;
  readonly payments?: readonly Readonly<Record<string, unknown>>[];
}

export interface TicketEvolutionCreateOrderRequest {
  readonly orders: readonly TicketEvolutionCreateOrderEntry[];
}

export interface TicketEvolutionOrderShipment {
  readonly id?: number | string;
  readonly type?: TicketEvolutionShipmentType;
  readonly state?: string;
}

export interface TicketEvolutionOrder {
  readonly id: number | string;
  readonly oid?: string;
  readonly state?: TicketEvolutionOrderState;
  readonly buyer_state?: TicketEvolutionOrderState;
  readonly seller_state?: TicketEvolutionOrderState;
  readonly reference?: string | null;
  readonly subtotal?: number | string | null;
  readonly tax?: number | string | null;
  readonly shipping?: number | string | null;
  readonly service_fee?: number | string | null;
  readonly total?: number | string | null;
  readonly currency?: string;
  readonly created_at?: string;
  readonly updated_at?: string;
  readonly shipments?: readonly TicketEvolutionOrderShipment[];
  readonly substitute_order_link_id?: string | null;
}

export interface TicketEvolutionOrdersCreateResponse extends Partial<TicketEvolutionOrder> {
  readonly orders?: readonly TicketEvolutionOrder[];
}

export interface TicketEvolutionCategoriesResponse {
  readonly categories?: readonly TicketEvolutionCategoryRef[];
}

export interface TicketEvolutionErrorResponse {
  readonly error?: string;
  readonly message?: string;
  readonly errors?: Readonly<Record<string, unknown>> | readonly string[];
}
