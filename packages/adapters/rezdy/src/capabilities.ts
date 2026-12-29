import type { ActivitiesChannelCapability } from '@otaip/core';

export const rezdyCapabilities: ActivitiesChannelCapability = {
  channelId: 'rezdy',
  channelKind: 'activities-ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'cancel', 'get_booking'],
  setsRetailPrice: true,
  supportsOnRequest: true,
  updatedAt: '2026-12-28',
};
