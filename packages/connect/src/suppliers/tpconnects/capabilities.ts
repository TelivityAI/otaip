/**
 * TPConnects (Iris) NDC aggregator channel capability manifest.
 *
 * Intentionally omits `supportsNdcLevel` and NDC schema version defaults —
 * per-carrier schema/profile and servicing parity must be configured via the
 * capability matrix rather than assumed globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm per-carrier TPConnects Iris NDC schema version, servicing parity (exchange/refund/void/seat/SSR), and supportsNdcLevel before asserting carrier_restrictions.
export const tpconnectsCapabilities: ChannelCapability = {
  channelId: 'tpconnects',
  channelType: 'ndc',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.84,
  latencyScore: 0.77,
  costScore: 0.73,
  updatedAt: '2026-12-27',
};
