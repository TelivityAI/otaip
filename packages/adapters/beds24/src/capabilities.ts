import type { LodgingChannelCapability } from '@otaip/core';

export const beds24Capabilities: LodgingChannelCapability = {
  channelId: 'beds24',
  channelKind: 'channel_manager',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
