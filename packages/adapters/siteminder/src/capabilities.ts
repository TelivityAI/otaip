import type { LodgingChannelCapability } from '@otaip/core';

export const siteminderCapabilities: LodgingChannelCapability = {
  channelId: 'siteminder',
  channelKind: 'channel_manager',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'book', 'get_booking', 'modify', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
