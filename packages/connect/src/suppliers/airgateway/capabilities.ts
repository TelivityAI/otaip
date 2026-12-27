/**
 * AirGateway pure NDC aggregator channel capability manifest.
 *
 * Intentionally omits `supportsNdcLevel` and NDC schema version defaults —
 * per-carrier schema/profile and servicing parity must be configured via the
 * capability matrix rather than assumed globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm per-carrier AirGateway NDC schema version, servicing parity (exchange/refund/void/seat/SSR), and supportsNdcLevel before asserting carrier_restrictions.
export const airGatewayCapabilities: ChannelCapability = {
  channelId: 'airgateway',
  channelType: 'ndc',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.87,
  latencyScore: 0.8,
  costScore: 0.72,
  updatedAt: '2026-12-27',
};
