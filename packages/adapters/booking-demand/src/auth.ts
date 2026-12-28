/**
 * Booking.com Demand API v3.3 authentication headers.
 *
 * Per OpenAPI 3.1.0 spec:
 *   - `Authorization: Bearer <token>` (`BearerAuth`)
 *   - `X-Affiliate-Id: <int>` (required header on every endpoint)
 */

import type { BookingDemandConfig } from './config.js';

export function buildBookingDemandHeaders(config: BookingDemandConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${config.bearerToken}`,
    'X-Affiliate-Id': String(config.affiliateId),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}
