/**
 * Pure mappers and validators for Ticket Evolution v9 wire DTOs.
 *
 * Uses `decimal.js` for all monetary normalization (never floating-point math).
 */

import { Decimal } from 'decimal.js';
import {
  AgentInputValidationError,
  type EventOrderResponse,
  type EventOrderState,
  type EventSummary,
  type MoneyAmount,
  type TicketGroupOffer,
} from '@otaip/core';
import type {
  TicketEvolutionDeliveryFormat,
  TicketEvolutionErrorResponse,
  TicketEvolutionEvent,
  TicketEvolutionOrder,
  TicketEvolutionOrderState,
  TicketEvolutionShipmentType,
  TicketEvolutionTicketGroup,
} from './types.js';

export const TICKET_EVOLUTION_SUPPLIER_ID = 'ticket-evolution';

/**
 * Format a numeric or string monetary value to a 2-decimal MoneyAmount using decimal.js.
 */
export function toMoneyAmount(value: number | string, currency = 'USD'): MoneyAmount {
  return {
    amount: new Decimal(value).toFixed(2),
    currency: currency.toUpperCase(),
  };
}

/**
 * Validate that a requested ticket quantity is strictly allowed by `splits[]`.
 * Official docs: only quantities explicitly listed in `splits` may be ordered.
 */
export function validateSplitQuantity(
  splits: readonly number[],
  quantity: number,
  ticketGroupId?: string | number,
): void {
  const target = ticketGroupId !== undefined ? ` for ticket group ${ticketGroupId}` : '';
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new AgentInputValidationError(
      TICKET_EVOLUTION_SUPPLIER_ID,
      'items.quantity',
      `Requested quantity ${quantity}${target} must be a positive integer`,
    );
  }
  if (!splits.includes(quantity)) {
    throw new AgentInputValidationError(
      TICKET_EVOLUTION_SUPPLIER_ID,
      'items.quantity',
      `Requested quantity ${quantity}${target} is not allowed by splits [${splits.join(', ')}]`,
    );
  }
}

/**
 * Map a Ticket Evolution `format` string to its canonical `shipment.type` when unambiguous.
 */
export function mapFormatToShipmentType(
  format: TicketEvolutionDeliveryFormat | undefined,
): TicketEvolutionShipmentType | undefined {
  switch (format) {
    case 'Eticket':
      return 'Eticket';
    case 'TM_mobile':
    case 'TMMobile':
      return 'TMMobile';
    case 'Flash_seats':
    case 'FlashSeats':
      return 'FlashSeats';
    case 'Physical':
    case 'FedEx':
      return 'FedEx';
    case 'LocalPickup':
      return 'LocalPickup';
    case 'Paperless':
      return 'Paperless';
    default:
      return undefined;
  }
}

/**
 * Parse `"Des Moines, IA"` style venue location string into a city segment.
 */
function extractCity(event: TicketEvolutionEvent): string | undefined {
  if (event.venue?.address?.locality) return event.venue.address.locality;
  if (!event.venue?.location) return undefined;
  const first = event.venue.location.split(',')[0]?.trim();
  return first && first.length > 0 ? first : undefined;
}

/**
 * Map a Ticket Evolution event record to canonical `EventSummary`.
 * Preserves `occurs_at` without timezone shifting (per official v9 docs quirk).
 */
export function mapTicketEvolutionEvent(event: TicketEvolutionEvent): EventSummary {
  const occursAt = event.occurs_at_local ?? event.occurs_at ?? '1970-01-01T00:00:00Z';
  const city = extractCity(event);
  const countryCode = event.venue?.address?.country_code ?? undefined;
  const lat = event.venue?.address?.latitude;
  const lon = event.venue?.address?.longitude;
  const hasCoords = typeof lat === 'number' && typeof lon === 'number';
  const availableCount =
    typeof event.available_count === 'number' ? event.available_count : undefined;

  return {
    eventId: String(event.id),
    supplierId: TICKET_EVOLUTION_SUPPLIER_ID,
    name: event.name,
    occursAt,
    ...(event.venue?.name ? { venueName: event.venue.name } : {}),
    ...(city ? { city } : {}),
    ...(countryCode ? { countryCode } : {}),
    ...(event.category?.name ? { category: event.category.name } : {}),
    ...(hasCoords ? { coordinates: { latitude: lat, longitude: lon } } : {}),
    ...(availableCount !== undefined ? { availableCount } : {}),
  };
}

/**
 * Normalize Ticket Evolution `in_hand` flag (observed as boolean or string `"true"`).
 */
function normalizeBoolean(value: boolean | string | undefined): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

/**
 * Map a Ticket Evolution listing (`ticket_groups[]` item) to canonical `TicketGroupOffer`.
 */
export function mapTicketEvolutionListing(
  group: TicketEvolutionTicketGroup,
  fallbackEventId: string,
  currency = 'USD',
): TicketGroupOffer {
  const inHand = normalizeBoolean(group.in_hand);
  const retailSource = group.retail_price ?? group.retail_price_inclusive;

  return {
    ticketGroupId: String(group.id),
    eventId: group.event_id !== undefined ? String(group.event_id) : fallbackEventId,
    type: group.type ?? 'event',
    section: group.section,
    row: group.row,
    availableQuantity: group.available_quantity,
    splits: [...group.splits],
    wholesalePrice: toMoneyAmount(group.wholesale_price, currency),
    ...(retailSource !== undefined && retailSource !== null
      ? { retailPrice: toMoneyAmount(retailSource, currency) }
      : {}),
    ...(group.format ? { deliveryFormat: group.format } : {}),
    ...(typeof group.eticket === 'boolean' ? { eticket: group.eticket } : {}),
    ...(typeof group.instant_delivery === 'boolean'
      ? { instantDelivery: group.instant_delivery }
      : {}),
    ...(inHand !== undefined ? { inHand } : {}),
    ...(group.public_notes ? { publicNotes: group.public_notes } : {}),
    ...(typeof group.wheelchair === 'boolean' ? { wheelchair: group.wheelchair } : {}),
  };
}

/**
 * Map Ticket Evolution order state to canonical `EventOrderState`.
 * Passes supplier-specific sub-states through verbatim.
 */
export function mapTicketEvolutionOrderState(
  state: TicketEvolutionOrderState | undefined,
): EventOrderState {
  switch (state) {
    case 'pending':
    case 'accepted':
    case 'completed':
    case 'rejected':
    case 'pending_substitution':
      return state;
    case undefined:
      return 'pending';
    default:
      return state;
  }
}

/**
 * Normalize compound Ticket Evolution order numbers (`order_group-order_id`)
 * to the right-side `order_id` required by `GET /v9/orders/:order_id`.
 */
export function normalizeOrderIdForUrl(orderId: string): string {
  const trimmed = orderId.trim();
  const dashIdx = trimmed.lastIndexOf('-');
  if (dashIdx > 0 && dashIdx < trimmed.length - 1) {
    return trimmed.slice(dashIdx + 1);
  }
  return trimmed;
}

/**
 * Map a Ticket Evolution Order response to canonical `EventOrderResponse`.
 */
export function mapTicketEvolutionOrder(
  order: TicketEvolutionOrder,
  fallbackClientReference: string,
  currency = 'USD',
): EventOrderResponse {
  const orderId = order.oid ?? String(order.id);
  const rawState = order.state ?? order.buyer_state ?? order.seller_state;
  const effectiveCurrency = order.currency ?? currency;
  const deliveryFormat = order.shipments?.[0]?.type;

  return {
    orderId,
    supplierId: TICKET_EVOLUTION_SUPPLIER_ID,
    state: mapTicketEvolutionOrderState(rawState),
    clientReference: order.reference ?? fallbackClientReference,
    ...(order.total !== undefined && order.total !== null
      ? { totalPrice: toMoneyAmount(order.total, effectiveCurrency) }
      : {}),
    ...(deliveryFormat ? { deliveryFormat } : {}),
    ...(order.created_at ? { createdAt: order.created_at } : {}),
  };
}

/**
 * Extract a concise error message without leaking auth headers or secrets.
 */
export function extractTicketEvolutionErrorMessage(status: number, body: unknown): string {
  const err = body as TicketEvolutionErrorResponse | undefined;
  if (err?.message) return `Ticket Evolution HTTP ${status}: ${err.message}`;
  if (err?.error) return `Ticket Evolution HTTP ${status}: ${err.error}`;
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return `Ticket Evolution HTTP ${status}: ${String(err.errors[0])}`;
  }
  return `Ticket Evolution HTTP ${status}`;
}
