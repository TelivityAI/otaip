import type { LodgingChannelCapability } from '@otaip/core';

export const bookingDemandCapabilities: LodgingChannelCapability = {
  channelId: 'booking-demand',
  channelKind: 'ota',
  supportedMarkets: ['*'],
  supportedFunctions: ['availability', 'check_rate', 'book', 'get_booking', 'cancel'],
  setsRetailPrice: false,
  updatedAt: '2026-12-28',
};
