/**
 * Zero-key in-memory MockTicketEvolutionAdapter implementing `EventTicketingAdapter`
 * for offline CLI/Playground demos and unit tests.
 */

import { Decimal } from 'decimal.js';
import {
  AgentInputValidationError,
  type EventOrderRequest,
  type EventOrderResponse,
  type EventSearchRequest,
  type EventSummary,
  type EventTicketingAdapter,
  type TicketGroupOffer,
  type TicketListingQuery,
  type VerticalHealthStatus,
} from '@otaip/core';
import { TICKET_EVOLUTION_SUPPLIER_ID, validateSplitQuantity } from './mapper.js';

const MOCK_EVENTS: readonly EventSummary[] = [
  {
    eventId: 'te-evt-1001',
    supplierId: TICKET_EVOLUTION_SUPPLIER_ID,
    name: 'Chicago Symphony Evening',
    occursAt: '2026-09-18T19:30:00Z',
    venueName: 'Symphony Center',
    city: 'Chicago',
    countryCode: 'US',
    category: 'Concerts',
    availableCount: 18,
  },
  {
    eventId: 'te-evt-1002',
    supplierId: TICKET_EVOLUTION_SUPPLIER_ID,
    name: 'Midwest Baseball Classic',
    occursAt: '2026-09-22T18:10:00Z',
    venueName: 'Lakefront Park',
    city: 'Chicago',
    countryCode: 'US',
    category: 'Sports',
    availableCount: 42,
  },
];

const MOCK_LISTINGS: readonly TicketGroupOffer[] = [
  {
    ticketGroupId: 'te-tg-2001',
    eventId: 'te-evt-1001',
    type: 'event',
    section: 'MAIN FLOOR',
    row: 'D',
    availableQuantity: 4,
    splits: [1, 2, 4],
    wholesalePrice: { amount: '110.00', currency: 'USD' },
    retailPrice: { amount: '125.00', currency: 'USD' },
    deliveryFormat: 'TM_mobile',
    eticket: true,
    instantDelivery: true,
    inHand: true,
    wheelchair: false,
    publicNotes: 'Mobile transfer delivered after acceptance.',
  },
  {
    ticketGroupId: 'te-tg-2002',
    eventId: 'te-evt-1001',
    type: 'parking',
    section: 'LOT A',
    row: 'GA',
    availableQuantity: 2,
    splits: [1, 2],
    wholesalePrice: { amount: '25.00', currency: 'USD' },
    retailPrice: { amount: '30.00', currency: 'USD' },
    deliveryFormat: 'Eticket',
    eticket: true,
    instantDelivery: false,
    inHand: true,
    wheelchair: false,
  },
  {
    ticketGroupId: 'te-tg-2003',
    eventId: 'te-evt-1002',
    type: 'event',
    section: '114',
    row: '12',
    availableQuantity: 6,
    splits: [2, 4, 6],
    wholesalePrice: { amount: '68.50', currency: 'USD' },
    retailPrice: { amount: '79.00', currency: 'USD' },
    deliveryFormat: 'Flash_seats',
    eticket: true,
    instantDelivery: true,
    inHand: true,
    wheelchair: false,
  },
];

function includesIgnoreCase(haystack: string | undefined, needle: string | undefined): boolean {
  if (!needle) return true;
  if (!haystack) return false;
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

export class MockTicketEvolutionAdapter implements EventTicketingAdapter {
  readonly supplierId = TICKET_EVOLUTION_SUPPLIER_ID;
  readonly supplierName = 'Ticket Evolution v9 (Mock)';

  private orderCounter = 1;
  private readonly orders = new Map<string, EventOrderResponse>();

  async searchEvents(request: EventSearchRequest): Promise<EventSummary[]> {
    const filtered = MOCK_EVENTS.filter((event) => {
      if (request.query && !includesIgnoreCase(event.name, request.query)) return false;
      if (!includesIgnoreCase(event.city, request.city)) return false;
      if (!includesIgnoreCase(event.countryCode, request.countryCode)) return false;
      if (!includesIgnoreCase(event.category, request.category)) return false;
      if (request.dateFrom && event.occursAt.slice(0, 10) < request.dateFrom.slice(0, 10)) {
        return false;
      }
      if (request.dateTo && event.occursAt.slice(0, 10) > request.dateTo.slice(0, 10)) {
        return false;
      }
      return true;
    });
    return request.limit !== undefined ? filtered.slice(0, request.limit) : filtered;
  }

  async listTicketGroups(query: TicketListingQuery): Promise<TicketGroupOffer[]> {
    return MOCK_LISTINGS.filter((listing) => {
      if (listing.eventId !== query.eventId) return false;
      if (query.quantity !== undefined && listing.availableQuantity < query.quantity) return false;
      if (query.section && listing.section.toLowerCase() !== query.section.toLowerCase()) {
        return false;
      }
      if (query.type && listing.type !== query.type) return false;
      if (query.instantDeliveryOnly && !listing.instantDelivery) return false;
      return true;
    });
  }

  async createOrder(request: EventOrderRequest): Promise<EventOrderResponse> {
    if (request.items.length === 0) {
      throw new AgentInputValidationError(
        this.supplierId,
        'items',
        'At least one ticket group item is required',
      );
    }

    let total = new Decimal(0);
    let deliveryFormat: string | undefined;
    const currency = request.items[0]?.price.currency ?? 'USD';

    for (const item of request.items) {
      const listing = MOCK_LISTINGS.find((l) => l.ticketGroupId === item.ticketGroupId);
      if (!listing) {
        throw new AgentInputValidationError(
          this.supplierId,
          'items.ticketGroupId',
          `Unknown mock ticket group ${item.ticketGroupId}`,
        );
      }
      validateSplitQuantity(listing.splits, item.quantity, item.ticketGroupId);
      total = total.plus(new Decimal(item.price.amount).times(item.quantity));
      deliveryFormat = deliveryFormat ?? item.deliveryFormat ?? listing.deliveryFormat;
    }

    const orderId = `mock-te-${String(this.orderCounter++).padStart(4, '0')}`;
    const response: EventOrderResponse = {
      orderId,
      supplierId: this.supplierId,
      state: 'accepted',
      clientReference: request.clientReference,
      totalPrice: { amount: total.toFixed(2), currency: currency.toUpperCase() },
      ...(deliveryFormat ? { deliveryFormat } : {}),
      createdAt: '2026-12-28T00:00:00Z',
    };
    this.orders.set(orderId, response);
    return response;
  }

  async getOrder(orderId: string): Promise<EventOrderResponse> {
    const existing = this.orders.get(orderId);
    if (!existing) {
      throw new AgentInputValidationError(
        this.supplierId,
        'orderId',
        `Mock order ${orderId} not found`,
      );
    }
    return existing;
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    return { healthy: true, latencyMs: 1 };
  }
}
