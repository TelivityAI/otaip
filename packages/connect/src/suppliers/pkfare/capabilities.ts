/**
 * PKFARE channel capability manifest.
 *
 * Conservative aggregator defaults — per-carrier servicing parity (SSR, seat
 * maps, refunds, exchanges) varies by content source and must not be assumed
 * globally.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [GDS] Confirm per-carrier PKFARE support for SSR, seat maps, refunds, and exchanges before expanding supportedFunctions.
export const pkfareCapabilities: ChannelCapability = {
  channelId: 'pkfare',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ticket'],
  reliabilityScore: 0.83,
  latencyScore: 0.72,
  costScore: 0.78,
  updatedAt: '2026-12-27',
};
