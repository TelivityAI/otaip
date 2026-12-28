/**
 * Channex.io `user-api-key` header authentication (`UserApiKeyAuth`).
 */

import type { ChannexConfig } from './config.js';

export function buildChannexHeaders(
  config: ChannexConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'user-api-key': config.apiKey,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
