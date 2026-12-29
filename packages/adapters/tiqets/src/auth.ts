/**
 * Tiqets Distributor API v2 `Authorization: Token <apiKey>` header builder.
 */

import type { TiqetsConfig } from './config.js';

export function buildTiqetsHeaders(
  config: TiqetsConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Token ${config.apiKey}`,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
