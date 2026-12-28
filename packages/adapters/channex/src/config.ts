/**
 * Channex.io Public API v1 adapter configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://openapi.channex.io/public/openapi.json
 *   - Format / Version: OpenAPI 3.1.0
 *   - Auth: `user-api-key` header (`UserApiKeyAuth`)
 *   - Free self-service staging: https://staging.channex.io/api/v1
 */

export const CHANNEX_SPEC_URL = 'https://openapi.channex.io/public/openapi.json';
export const CHANNEX_SPEC_VERSION = 'v1';

export const CHANNEX_STAGING_BASE_URL = 'https://staging.channex.io/api/v1';
export const CHANNEX_PROD_BASE_URL = 'https://app.channex.io/api/v1';

export interface ChannexConfig {
  readonly environment: 'sandbox' | 'prod';
  /** API key sent in `user-api-key` header. */
  readonly apiKey: string;
  /** Required `ota_name` identifier sent on booking creation/update. */
  readonly otaName?: string;
  /** Default property UUID used when caller omits destination UUID. */
  readonly defaultPropertyId?: string;
  /** Default ISO 4217 currency code. */
  readonly defaultCurrency?: string;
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

export function validateChannexConfig(config: ChannexConfig): ChannexConfig {
  if (!config.apiKey.trim()) {
    throw new Error('Channex config requires a non-empty apiKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Channex defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey: config.apiKey.trim(),
    otaName: config.otaName?.trim() || 'OTAIP',
    defaultCurrency: currency,
  };
}

export function getChannexBaseUrl(config: ChannexConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? CHANNEX_PROD_BASE_URL
    : CHANNEX_STAGING_BASE_URL;
}
