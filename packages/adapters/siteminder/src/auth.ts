/**
 * SiteMinder Channels Plus Channel API header auth (`x-sm-api-id`, `x-sm-api-key`).
 */

import type { SiteMinderConfig } from './config.js';

export function buildSiteMinderHeaders(
  config: SiteMinderConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'x-sm-api-id': config.apiId,
    'x-sm-api-key': config.apiKey,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
