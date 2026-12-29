import type { LodgingChannelCapability } from '@otaip/core';

export const pricelineCapabilities: LodgingChannelCapability = {
  channelId: 'priceline',
  channelKind: 'ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
