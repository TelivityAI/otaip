/**
 * Viator Partner API v2.0 `exp-api-key` + versioned Accept header builder.
 */

import { VIATOR_ACCEPT_HEADER, type ViatorConfig } from './config.js';

export function buildViatorHeaders(
  config: ViatorConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'exp-api-key': config.apiKey,
    Accept: VIATOR_ACCEPT_HEADER,
    'Accept-Language': config.acceptLanguage ?? 'en-US',
  };
  if (includeContentType) {
    headers['Content-Type'] = VIATOR_ACCEPT_HEADER;
  }
  return headers;
}
