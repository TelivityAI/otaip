import type { ActivitiesChannelCapability } from '@otaip/core';

export const getYourGuideCapabilities: ActivitiesChannelCapability = {
  channelId: 'getyourguide',
  channelKind: 'activities-ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'hold', 'book', 'cancel', 'get_booking'],
  setsRetailPrice: true,
  supportsOnRequest: false,
  updatedAt: '2026-12-28',
};
