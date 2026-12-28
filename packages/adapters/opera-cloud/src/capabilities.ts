import type { LodgingChannelCapability } from '@otaip/core';

export const operaCloudCapabilities: LodgingChannelCapability = {
  channelId: 'opera-cloud',
  channelKind: 'pms',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
