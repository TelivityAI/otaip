/**
 * GetYourGuide Partner API configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://github.com/getyourguide/partner-api-spec (spec/api.yaml)
 *   - Format / Version: OpenAPI 3.0.0 (API v1.0.0)
 *   - Auth: `X-ACCESS-TOKEN` header
 */

export const GYG_SPEC_URL =
  'https://raw.githubusercontent.com/getyourguide/partner-api-spec/main/spec/api.yaml';
export const GYG_SPEC_VERSION = '1.0.0';

export const GYG_TEST_BASE_URL = 'https://api.gygtest.net';
export const GYG_PROD_BASE_URL = 'https://api.getyourguide.com';

export interface GetYourGuideConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Access token sent in the `X-ACCESS-TOKEN` header. */
  readonly accessToken: string;
  /** API path version segment (default `'1'`). */
  readonly apiVersion?: string;
  /** Content language (`cnt_language`, default `'en'`). */
  readonly language?: string;
  /** Default ISO 4217 currency code (default `'EUR'`). */
  readonly defaultCurrency?: string;
  /** Default email used on cart confirmation when caller omits traveler email. */
  readonly defaultEmail?: string;
  /** Default country code used on billing address for Masterbill cart confirm. */
  readonly defaultCountryCode?: string;
  /** Optional base URL override. */
  readonly baseUrl?: string;
  /** Optional override for live safety guard mode. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateGetYourGuideConfig(
  config: GetYourGuideConfig,
): GetYourGuideConfig {
  const accessToken = config.accessToken.trim();
  if (!accessToken) {
    throw new Error('GetYourGuide config requires a non-empty accessToken');
  }
  const currency = (config.defaultCurrency ?? 'EUR').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('GetYourGuide defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    accessToken,
    apiVersion: config.apiVersion?.trim() || '1',
    language: config.language?.trim() || 'en',
    defaultCurrency: currency,
    defaultCountryCode: config.defaultCountryCode?.trim().toUpperCase() || 'US',
  };
}

export function getGetYourGuideBaseUrl(config: GetYourGuideConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod' ? GYG_PROD_BASE_URL : GYG_TEST_BASE_URL;
}
