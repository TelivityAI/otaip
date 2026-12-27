/**
 * Verteil NDC channel capability manifest.
 *
 * Intentionally omits `supportsNdcLevel` and NDC schema version defaults —
 * per-carrier schema/profile and post-booking servicing support must be
 * provided via the capability matrix (`docs/knowledge-base/gds-ndc-capability-matrix.md`).
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm per-carrier Verteil NDC schema version, servicing parity (exchange/refund/void), and NDC level before populating supportsNdcLevel or carrier_restrictions.
export const verteilCapabilities: ChannelCapability = {
  channelId: 'verteil',
  channelType: 'ndc',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ssr', 'seat_map'],
  supportsOrders: true,
  orderOperations: ['create', 'retrieve', 'change', 'cancel'],
  reliabilityScore: 0.86,
  latencyScore: 0.78,
  costScore: 0.7,
  updatedAt: '2026-12-27',
};
