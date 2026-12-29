import type { ActivitiesChannelCapability } from '@otaip/core';

export const octoCapabilities: ActivitiesChannelCapability = {
  channelId: 'octo',
  channelKind: 'direct',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'hold', 'book', 'cancel', 'get_booking'],
  setsRetailPrice: false,
  supportsOnRequest: false,
  updatedAt: '2026-12-28',
};
