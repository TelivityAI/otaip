/**
 * Rezdy Agent API v1 auth helpers (`apiKey` query parameter).
 */

import type { RezdyConfig } from './config.js';

export function buildRezdyHeaders(includeContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export function buildRezdyUrl(
  baseUrl: string,
  path: string,
  config: RezdyConfig,
  extraParams?: Record<string, string>,
): string {
  const params = new URLSearchParams({ apiKey: config.apiKey });
  if (extraParams) {
    for (const [key, value] of Object.entries(extraParams)) {
      params.set(key, value);
    }
  }
  return `${baseUrl}${path}?${params.toString()}`;
}
