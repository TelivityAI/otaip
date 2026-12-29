import type { ActivitiesChannelCapability } from '@otaip/core';

export const bokunCapabilities: ActivitiesChannelCapability = {
  channelId: 'bokun',
  channelKind: 'activities-bedbank',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'cancel', 'get_booking'],
  setsRetailPrice: false,
  supportsOnRequest: false,
  updatedAt: '2026-12-28',
};
