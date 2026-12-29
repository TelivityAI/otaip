/**
 * Tiqets Distributor API v2.10.0 configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://portals.tiqets.com/distributorapi/docs/specification
 *   - Format / Version: OpenAPI 3.1.0 (API v2.10.0)
 *   - Auth: `Authorization: Token <apiKey>`
 *   - Test host (from Feb 4, 2026): https://api.api-tiqt-test.steq.it/v2
 */

export const TIQETS_SPEC_URL =
  'https://portals.tiqets.com/distributorapi/docs/specification';
export const TIQETS_SPEC_VERSION = '2.10.0';

export const TIQETS_TEST_BASE_URL = 'https://api.api-tiqt-test.steq.it/v2';
export const TIQETS_PROD_BASE_URL = 'https://api.tiqets.com/v2';

export interface TiqetsConfig {
  readonly environment: 'sandbox' | 'prod';
  /** API key sent as `Authorization: Token <apiKey>`. */
  readonly apiKey: string;
  /** Default ISO 4217 currency code (default `'EUR'`). */
  readonly defaultCurrency?: string;
  /** Default language query parameter (`lang`, default `'en'`). */
  readonly language?: string;
  /** Default customer email sent when caller omits email. */
  readonly defaultEmail?: string;
  /** Default cancellation reason for `DELETE /orders/{orderReferenceId}`. */
  readonly defaultCancellationReason?:
    | 'COULD_NOT_MAKE_IT'
    | 'NEED_TO_RESCHEDULE'
    | 'FOUND_A_BETTER_PRICE_ELSEWHERE'
    | 'OTHER';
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

export function validateTiqetsConfig(config: TiqetsConfig): TiqetsConfig {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('Tiqets config requires a non-empty apiKey');
  }
  const currency = (config.defaultCurrency ?? 'EUR').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Tiqets defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey,
    defaultCurrency: currency,
    language: config.language?.trim() || 'en',
    defaultCancellationReason: config.defaultCancellationReason ?? 'OTHER',
  };
}

export function getTiqetsBaseUrl(config: TiqetsConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod' ? TIQETS_PROD_BASE_URL : TIQETS_TEST_BASE_URL;
}
