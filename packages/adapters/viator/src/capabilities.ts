import type { ActivitiesChannelCapability } from '@otaip/core';

export const viatorCapabilities: ActivitiesChannelCapability = {
  channelId: 'viator',
  channelKind: 'activities-ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'hold', 'book', 'cancel', 'get_booking'],
  setsRetailPrice: true,
  supportsOnRequest: true,
  updatedAt: '2026-12-28',
};
