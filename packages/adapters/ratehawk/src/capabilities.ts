import type { LodgingChannelCapability } from '@otaip/core';

export const rateHawkCapabilities: LodgingChannelCapability = {
  channelId: 'ratehawk',
  channelKind: 'bedbank',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
