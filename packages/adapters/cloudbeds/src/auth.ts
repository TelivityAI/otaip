/**
 * Cloudbeds PMS API v1.3 authentication header builder (`x-api-key` or OAuth2 `Bearer`).
 */

import type { CloudbedsConfig } from './config.js';

export function buildCloudbedsHeaders(
  config: CloudbedsConfig,
  formEncoded = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (config.apiKey) {
    headers['x-api-key'] = config.apiKey;
  } else if (config.oauthAccessToken) {
    headers['Authorization'] = `Bearer ${config.oauthAccessToken}`;
  }
  if (formEncoded) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  return headers;
}
