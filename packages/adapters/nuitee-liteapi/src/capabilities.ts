import type { LodgingChannelCapability } from '@otaip/core';

export const nuiteeLiteApiCapabilities: LodgingChannelCapability = {
  channelId: 'nuitee-liteapi',
  channelKind: 'bedbank',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
