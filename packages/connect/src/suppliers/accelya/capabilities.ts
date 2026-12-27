/**
 * Accelya (FLX) NDC channel capability manifest.
 *
 * Intentionally omits `supportsNdcLevel` and NDC schema version defaults —
 * per-carrier FLX profiles differ across legacy carriers and must be declared
 * in the capability matrix (`docs/knowledge-base/gds-ndc-capability-matrix.md`).
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm carrier-specific Accelya FLX NDC profiles (e.g. schema version, corporate/private fare support, mixed-content PNR limits, and servicing parity) before adding carrier_restrictions.
export const accelyaCapabilities: ChannelCapability = {
  channelId: 'accelya',
  channelType: 'ndc',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ssr', 'seat_map'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.87,
  latencyScore: 0.76,
  costScore: 0.68,
  updatedAt: '2026-12-27',
};
