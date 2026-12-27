/**
 * Mystifly (MyFareBox) channel capability manifest.
 *
 * Conservative aggregator defaults — per-airline/fare-source servicing parity
 * (SSR, seat maps, refunds, exchanges) varies across MyFareBox content sources
 * and must not be assumed globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [GDS] Confirm per-carrier and per-fare-source Mystifly MyFareBox support for SSR, seat maps, refunds, and exchanges before expanding supportedFunctions.
export const mystiflyCapabilities: ChannelCapability = {
  channelId: 'mystifly',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ticket'],
  reliabilityScore: 0.84,
  latencyScore: 0.7,
  costScore: 0.76,
  updatedAt: '2026-12-27',
};
