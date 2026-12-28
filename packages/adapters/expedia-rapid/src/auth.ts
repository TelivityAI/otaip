/**
 * Expedia Group Rapid API v3 `EAN` SHA-512 signature authentication.
 *
 * Per OpenAPI security scheme `rapidAuth`:
 *   Authorization: EAN APIKey=<apiKey>,Signature=<sha512hex>,timestamp=<unixSeconds>
 * where `sha512hex = SHA-512(apiKey + sharedSecret + timestamp)` lowercase hex.
 */

import { createHash } from 'node:crypto';
import type { ExpediaRapidConfig } from './config.js';

export function computeExpediaRapidSignature(
  apiKey: string,
  sharedSecret: string,
  timestampSeconds: number,
): string {
  return createHash('sha512')
    .update(`${apiKey}${sharedSecret}${timestampSeconds}`)
    .digest('hex');
}

export function buildExpediaRapidAuthorization(
  apiKey: string,
  sharedSecret: string,
  timestampSeconds: number,
): string {
  const signature = computeExpediaRapidSignature(apiKey, sharedSecret, timestampSeconds);
  return `EAN APIKey=${apiKey},Signature=${signature},timestamp=${timestampSeconds}`;
}

export interface ExpediaRapidHeaderOptions {
  readonly customerIp?: string;
  readonly includeContentType?: boolean;
  readonly customerSessionId?: string;
}

export function buildExpediaRapidHeaders(
  config: ExpediaRapidConfig,
  options: ExpediaRapidHeaderOptions = {},
): Record<string, string> {
  const nowSeconds = config.nowSeconds
    ? Math.floor(config.nowSeconds())
    : Math.floor(Date.now() / 1000);
  const headers: Record<string, string> = {
    Authorization: buildExpediaRapidAuthorization(
      config.apiKey,
      config.sharedSecret,
      nowSeconds,
    ),
    Accept: 'application/json',
    'Accept-Encoding': 'gzip',
    'User-Agent': config.userAgent,
  };
  if (options.includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const customerIp = options.customerIp ?? config.defaultCustomerIp;
  if (customerIp) {
    headers['Customer-Ip'] = customerIp;
  }
  if (options.customerSessionId) {
    headers['Customer-Session-Id'] = options.customerSessionId;
  }
  return headers;
}
