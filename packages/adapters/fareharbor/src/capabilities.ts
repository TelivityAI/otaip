import type { ActivitiesChannelCapability } from '@otaip/core';

export const fareHarborCapabilities: ActivitiesChannelCapability = {
  channelId: 'fareharbor',
  channelKind: 'activities-ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'cancel', 'get_booking'],
  setsRetailPrice: true,
  supportsOnRequest: false,
  updatedAt: '2026-12-28',
};
