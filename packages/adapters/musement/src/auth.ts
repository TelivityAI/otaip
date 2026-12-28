/**
 * Musement API v3.5.0 header builder (`X-Musement-Application` + optional Bearer token).
 */

import { MUSEMENT_SPEC_VERSION, type MusementConfig } from './config.js';

export function buildMusementHeaders(
  config: MusementConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Musement-Application': config.applicationKey,
    'X-Musement-Version': config.apiVersion ?? MUSEMENT_SPEC_VERSION,
    'X-Musement-Market': config.market ?? 'en',
    'X-Musement-Currency': config.defaultCurrency ?? 'EUR',
    'Accept-Language': config.acceptLanguage ?? 'en-US',
    Accept: 'application/json',
  };
  if (config.accessToken) {
    headers['Authorization'] = `Bearer ${config.accessToken}`;
  }
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
