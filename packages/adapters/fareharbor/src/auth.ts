/**
 * FareHarbor External API v1 auth header builder.
 */

import type { FareHarborConfig } from './config.js';

export function buildFareHarborHeaders(
  config: FareHarborConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-FareHarbor-API-App': config.apiAppKey,
    'X-FareHarbor-API-User': config.apiUserKey,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
