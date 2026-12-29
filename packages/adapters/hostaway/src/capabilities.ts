import type { LodgingChannelCapability } from '@otaip/core';

export const hostawayCapabilities: LodgingChannelCapability = {
  channelId: 'hostaway',
  channelKind: 'pms',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
