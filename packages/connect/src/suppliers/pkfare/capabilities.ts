/**
 * PKFARE air aggregator channel capability manifest.
 */

import type { ChannelCapability } from '@otaip/core';

// TODO: DOMAIN_QUESTION: [AGGREGATOR] Confirm PKFARE per-carrier ticketing time-limit (IssueTimeLimit), refund/change/void workflow eligibility, and private/negotiated fare restrictions before expanding carrier_restrictions.
export const pkfareCapabilities: ChannelCapability = {
  channelId: 'pkfare',
  channelType: 'aggregator',
  supportedCarriers: ['*'],
  supportedFunctions: ['search', 'price', 'book_held', 'ticket', 'ssr'],
  supportsOrders: false,
  reliabilityScore: 0.84,
  latencyScore: 0.77,
  costScore: 0.82,
  updatedAt: '2026-12-27',
};
