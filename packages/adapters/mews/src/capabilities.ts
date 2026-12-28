/**
 * Mews Connector API capability manifest (`LodgingChannelCapability`).
 */

import type { LodgingChannelCapability } from '@otaip/core';

export const mewsCapabilities: LodgingChannelCapability = {
  channelId: 'mews',
  channelKind: 'pms',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'modify', 'cancel', 'get_booking'],
  setsRetailPrice: true,
  updatedAt: '2026-12-28',
};
