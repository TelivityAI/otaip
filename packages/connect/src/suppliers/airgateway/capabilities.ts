/**
 * AirGateway NDC aggregator channel capability manifest.
 *
 * Intentionally omits `supportsNdcLevel` and NDC schema version defaults —
 * per-provider NDC version and post-booking servicing support vary by carrier
 * and must be verified against AirGateway's provider matrix.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm per-carrier AirGateway provider NDC versions, servicing parity (exchange/refund/void), and corporate/tour fare support before setting supportsNdcLevel or carrier_restrictions.
export const airGatewayCapabilities: ChannelCapability = {
  channelId: 'airgateway',
  channelType: 'ndc',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ticket', 'ssr', 'seat_map'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.87,
  latencyScore: 0.8,
  costScore: 0.72,
  updatedAt: '2026-12-27',
};
