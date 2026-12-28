/**
 * Ticket Evolution v9 capability manifest (`EventTicketingChannelCapability`).
 */

import type { EventTicketingChannelCapability } from '@otaip/core';

export const ticketEvolutionCapabilities: EventTicketingChannelCapability = {
  channelId: 'ticket-evolution',
  channelKind: 'secondary-exchange',
  supportedMarkets: ['US', 'CA'],
  supportedFunctions: ['search_events', 'list_inventory', 'create_order', 'get_order'],
  isFinalSale: true,
  updatedAt: '2026-12-28',
};
