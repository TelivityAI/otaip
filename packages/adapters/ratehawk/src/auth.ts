/**
 * RateHawk / ETG API v3 HTTP Basic authentication headers.
 */

import type { RateHawkConfig } from './config.js';

export function buildRateHawkHeaders(
  config: RateHawkConfig,
  includeContentType = true,
): Record<string, string> {
  const token = Buffer.from(`${config.keyId}:${config.apiKey}`, 'utf8').toString('base64');
  const headers: Record<string, string> = {
    Authorization: `Basic ${token}`,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
