/**
 * OCTO API Bearer authentication and required `Octo-Capabilities` header builder.
 */

import type { OctoConfig } from './config.js';

export function buildOctoHeaders(
  config: OctoConfig,
  includeContentType = false,
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${config.apiKey}`,
    Accept: 'application/json',
    // Ventrata and strict OCTO implementations require the header even when empty.
    'Octo-Capabilities': (config.capabilities ?? []).join(', '),
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  if (config.acceptLanguage) {
    headers['Accept-Language'] = config.acceptLanguage;
  }
  if (config.octoEnv) {
    headers['Octo-Env'] = config.octoEnv;
  }
  if (config.extraHeaders) {
    for (const [key, value] of Object.entries(config.extraHeaders)) {
      headers[key] = value;
    }
  }
  return headers;
}
