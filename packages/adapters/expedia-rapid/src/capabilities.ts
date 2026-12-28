import type { LodgingChannelCapability } from '@otaip/core';

export const expediaRapidCapabilities: LodgingChannelCapability = {
  channelId: 'expedia-rapid',
  channelKind: 'ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
