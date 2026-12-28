/**
 * Kyte NDC/LCC aggregator channel capability manifest.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [LCC] Confirm per-carrier Kyte v3 cancellation/reshop availability (6E, U2, LS, FR, HV, V7, W6) and refundTo options (`originalFoP` vs `voucher` vs `retainTicket`) via `possibleActions` before populating carrier_restrictions.
export const kyteCapabilities: ChannelCapability = {
  channelId: 'kyte',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ssr', 'seat_map'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.85,
  latencyScore: 0.79,
  costScore: 0.75,
  updatedAt: '2026-12-27',
};
