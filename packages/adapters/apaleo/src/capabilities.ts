import type { LodgingChannelCapability } from '@otaip/core';

export const apaleoCapabilities: LodgingChannelCapability = {
  channelId: 'apaleo',
  channelKind: 'pms',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
