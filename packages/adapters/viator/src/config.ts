/**
 * Viator Partner API v2.0 configuration.
 *
 * Verified live specification:
 *   - Docs & OAS 3.0.2 source: https://docs.viator.com/partner-api/technical/
 *   - Version: 2.0
 *   - Auth: `exp-api-key` header + `Accept: application/json;version=2.0`
 */

export const VIATOR_SPEC_URL = 'https://docs.viator.com/partner-api/technical/';
export const VIATOR_SPEC_VERSION = '2.0';
export const VIATOR_ACCEPT_HEADER = 'application/json;version=2.0';

export const VIATOR_SANDBOX_BASE_URL = 'https://api.sandbox.viator.com/partner';
export const VIATOR_PROD_BASE_URL = 'https://api.viator.com/partner';

export interface ViatorConfig {
  readonly environment: 'sandbox' | 'prod';
  /** API key sent in the `exp-api-key` header. */
  readonly apiKey: string;
  /** Default ISO 4217 currency code required on search/availability/booking calls. */
  readonly defaultCurrency?: string;
  /** Optional `Accept-Language` header (e.g. `'en-US'`). */
  readonly acceptLanguage?: string;
  /** Default contact email for `communication.email` when omitted by caller. */
  readonly defaultContactEmail?: string;
  /** Default contact phone for `communication.phone` when omitted by caller. */
  readonly defaultContactPhone?: string;
  /** Default cancellation reasonCode from `/bookings/cancel-reasons`. */
  readonly defaultCancelReasonCode?: string;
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

export function validateViatorConfig(config: ViatorConfig): ViatorConfig {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('Viator config requires a non-empty apiKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Viator defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey,
    defaultCurrency: currency,
    acceptLanguage: config.acceptLanguage?.trim() || 'en-US',
    defaultCancelReasonCode:
      config.defaultCancelReasonCode?.trim() || 'CUSTOMER_SERVICE.OTHER',
  };
}

export function getViatorBaseUrl(config: ViatorConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? VIATOR_PROD_BASE_URL
    : VIATOR_SANDBOX_BASE_URL;
}
