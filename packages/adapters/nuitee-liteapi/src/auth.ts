/**
 * Nuitee Connect / LiteAPI v3.0 header authentication (`X-API-Key`).
 */

import type { NuiteeLiteApiConfig } from './config.js';

export function buildNuiteeHeaders(
  config: NuiteeLiteApiConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-API-Key': config.apiKey,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
