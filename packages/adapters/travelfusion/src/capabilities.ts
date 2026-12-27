/**
 * Travelfusion Direct Connect channel capability manifest.
 *
 * Conservative defaults — supplier behavior (cancel/change, ticketing, NDC vs
 * LCC direct-connect, ancillary support) varies widely across Travelfusion
 * suppliers and must not be assumed globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [NDC] Confirm per-carrier Travelfusion transport type (NDC vs LCC direct-connect) and servicing parity (cancel, change, refund, SSR, seat maps) before asserting carrier_restrictions.
export const travelfusionCapabilities: ChannelCapability = {
  channelId: 'travelfusion',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held'],
  reliabilityScore: 0.85,
  latencyScore: 0.68,
  costScore: 0.8,
  updatedAt: '2026-12-27',
};
