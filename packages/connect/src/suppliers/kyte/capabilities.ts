/**
 * Kyte NDC & LCC aggregator channel capability manifest.
 *
 * Intentionally omits `supportsNdcLevel` and NDC schema version defaults —
 * per-carrier LCC vs NDC servicing parity must be configured via the
 * capability matrix rather than assumed globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm per-carrier Kyte NDC schema version, LCC vs NDC servicing parity (exchange/refund/void/seat/SSR), and supportsNdcLevel before asserting carrier_restrictions.
export const kyteCapabilities: ChannelCapability = {
  channelId: 'kyte',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.85,
  latencyScore: 0.79,
  costScore: 0.75,
  updatedAt: '2026-12-27',
};
