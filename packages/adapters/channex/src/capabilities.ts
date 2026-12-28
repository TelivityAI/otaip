import type { LodgingChannelCapability } from '@otaip/core';

export const channexCapabilities: LodgingChannelCapability = {
  channelId: 'channex',
  channelKind: 'channel_manager',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
