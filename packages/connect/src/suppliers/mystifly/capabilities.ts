/**
 * Mystifly OnePoint aggregator channel capability manifest.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [AGGREGATOR] Confirm per-carrier Mystifly OnePoint void window, refund/reissue PTR SLA, and LCC hold-booking eligibility before expanding carrier_restrictions.
export const mystiflyCapabilities: ChannelCapability = {
  channelId: 'mystifly',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ticket', 'ssr', 'seat_map'],
  supportsOrders: false,
  reliabilityScore: 0.82,
  latencyScore: 0.74,
  costScore: 0.76,
  updatedAt: '2026-12-27',
};
