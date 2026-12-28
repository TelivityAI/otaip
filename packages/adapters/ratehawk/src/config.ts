/**
 * RateHawk / Emerging Travel Group (ETG) B2B API v3 adapter configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://api.ratehawk.com/openapi.json
 *   - Format / Version: Swagger 2.0, info.version 3.0.0 (48 paths; 33 typed core ops)
 *   - Auth: HTTP Basic (`KEY_ID:API_KEY`)
 *   - Scope note: Only typed core search/prebook/book/order/cancel/overview ops are
 *     bound; the 15 untyped `proxy.JSONBody` paths are intentionally excluded.
 *   - Safety note: Do NOT target test hotel `hid: 8473727` against production —
 *     it creates real financial bookings on prod.
 */

export const RATEHAWK_SPEC_URL = 'https://api.ratehawk.com/openapi.json';
export const RATEHAWK_SPEC_VERSION = '3.0.0';

export const RATEHAWK_SANDBOX_BASE_URL = 'https://api-sandbox.ratehawk.com';
export const RATEHAWK_PROD_BASE_URL = 'https://api.ratehawk.com';

export interface RateHawkConfig {
  readonly environment: 'sandbox' | 'prod';
  /** ETG API key ID (HTTP Basic username). */
  readonly keyId: string;
  /** ETG API key secret (HTTP Basic password). */
  readonly apiKey: string;
  /** ISO 3166-1 alpha-2 guest residency code (e.g. `us`). */
  readonly residency: string;
  /** Response language (e.g. `en`). */
  readonly language?: string;
  /** Default ISO 4217 currency code. */
  readonly defaultCurrency?: string;
  /** Default user IP passed to `/hotel/order/booking/form`. */
  readonly defaultUserIp?: string;
  /** Optional default hotel IDs (`hids`) when destination is non-numeric. */
  readonly defaultHids?: readonly number[];
  /** Optional base URL override. */
  readonly baseUrl?: string;
  /** Disable live mode for offline/sandbox guard enforcement. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateRateHawkConfig(config: RateHawkConfig): RateHawkConfig {
  if (!config.keyId.trim()) {
    throw new Error('RateHawk config requires a non-empty keyId');
  }
  if (!config.apiKey.trim()) {
    throw new Error('RateHawk config requires a non-empty apiKey');
  }
  const residency = config.residency.trim().toLowerCase();
  if (residency.length !== 2) {
    throw new Error('RateHawk config requires a 2-letter ISO residency code');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('RateHawk defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    keyId: config.keyId.trim(),
    apiKey: config.apiKey.trim(),
    residency,
    language: config.language?.trim() || 'en',
    defaultCurrency: currency,
    defaultUserIp: config.defaultUserIp?.trim() || '127.0.0.1',
  };
}

export function getRateHawkBaseUrl(config: RateHawkConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? RATEHAWK_PROD_BASE_URL
    : RATEHAWK_SANDBOX_BASE_URL;
}
