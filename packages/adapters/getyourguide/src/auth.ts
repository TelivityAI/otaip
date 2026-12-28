/**
 * GetYourGuide Partner API `X-ACCESS-TOKEN` header builder.
 */

import type { GetYourGuideConfig } from './config.js';

export function buildGetYourGuideHeaders(
  config: GetYourGuideConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-ACCESS-TOKEN': config.accessToken,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
