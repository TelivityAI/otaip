/**
 * Rezdy Agent API v1 configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://developers.rezdy.com/rezdyapi/index-agent.html (OpenAPI 3.0.1, v1.0.0)
 *   - Companion supplier API: https://developers.rezdy.com/rezdyapi/index-supplier.html
 *   - Auth: `apiKey` query parameter (Agent API v1)
 */

export const REZDY_AGENT_SPEC_URL =
  'https://developers.rezdy.com/rezdyapi/index-agent.html';
export const REZDY_SUPPLIER_SPEC_URL =
  'https://developers.rezdy.com/rezdyapi/index-supplier.html';

export const REZDY_PROD_BASE_URL = 'https://api.rezdy.com/v1';
export const REZDY_STAGING_BASE_URL = 'https://api.rezdy-staging.com/v1';

export interface RezdyConfig {
  readonly environment: 'staging' | 'prod';
  /** Rezdy Agent API key (passed via `apiKey` query parameter). */
  readonly apiKey: string;
  /** Default ISO 4217 currency code when supplier omits `currency` (default `'USD'`). */
  readonly defaultCurrency?: string;
  /** Default customer email used when caller omits email on booking. */
  readonly defaultEmail?: string;
  /** Optional base URL override (should include `/v1`). */
  readonly baseUrl?: string;
  /** Optional override for live safety guard mode. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateRezdyConfig(config: RezdyConfig): RezdyConfig {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('Rezdy config requires a non-empty apiKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Rezdy defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey,
    defaultCurrency: currency,
  };
}

export function getRezdyBaseUrl(config: RezdyConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? REZDY_PROD_BASE_URL
    : REZDY_STAGING_BASE_URL;
}
