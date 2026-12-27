/**
 * Travelport+ channel capability manifest.
 *
 * Conservative GDS defaults. Per-carrier NDC-on-Travelport enablement must be
 * supplied via the capability matrix (`docs/knowledge-base/gds-ndc-capability-matrix.md`),
 * never assumed globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [GDS] Confirm per-carrier Travelport+ NDC vs GDS enablement and servicing parity before asserting carrier_restrictions or supportsNdcLevel.
export const travelportCapabilities: ChannelCapability = {
  channelId: 'travelport',
  channelType: 'gds',
  supportedCarriers: ['*'],
  supportedFunctions: [
    'search',
    'price',
    'book_held',
    'ticket',
    'refund',
    'exchange',
    'ssr',
    'seat_map',
  ],
  reliabilityScore: 0.89,
  latencyScore: 0.72,
  costScore: 0.56,
  updatedAt: '2026-12-27',
};
