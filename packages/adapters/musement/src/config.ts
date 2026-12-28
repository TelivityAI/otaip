/**
 * Musement (TUI) Partner API v3.5.0 configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://partner-api.musement.com/_bundle/reference/@v3.5.0/openapi.json?download
 *   - Format / Version: OpenAPI 3.1.0 (API v3.5.0)
 *   - Auth: `X-Musement-Application` + OAuth2 Bearer token (partner flows)
 */

export const MUSEMENT_SPEC_URL =
  'https://partner-api.musement.com/reference/openapi';
export const MUSEMENT_SPEC_VERSION = '3.5.0';

export const MUSEMENT_SANDBOX_BASE_URL = 'https://sandbox.musement.com/api/v3';
export const MUSEMENT_PROD_BASE_URL = 'https://api.musement.com/api/v3';

export interface MusementConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Partner application key sent in `X-Musement-Application`. */
  readonly applicationKey: string;
  /** Optional OAuth2 Bearer token for booking/cancellation endpoints. */
  readonly accessToken?: string;
  /** `X-Musement-Version` header value (default `'3.5.0'`). */
  readonly apiVersion?: string;
  /** `X-Musement-Market` header value (default `'en'`). */
  readonly market?: string;
  /** `Accept-Language` header value (default `'en-US'`). */
  readonly acceptLanguage?: string;
  /** Default ISO 4217 currency code (`X-Musement-Currency`, default `'EUR'`). */
  readonly defaultCurrency?: string;
  /** Default email used on cart creation when caller omits customer email. */
  readonly defaultEmail?: string;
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

export function validateMusementConfig(config: MusementConfig): MusementConfig {
  const applicationKey = config.applicationKey.trim();
  if (!applicationKey) {
    throw new Error('Musement config requires a non-empty applicationKey');
  }
  const currency = (config.defaultCurrency ?? 'EUR').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Musement defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    applicationKey,
    ...(config.accessToken ? { accessToken: config.accessToken.trim() } : {}),
    apiVersion: config.apiVersion?.trim() || MUSEMENT_SPEC_VERSION,
    market: config.market?.trim() || 'en',
    acceptLanguage: config.acceptLanguage?.trim() || 'en-US',
    defaultCurrency: currency,
  };
}

export function getMusementBaseUrl(config: MusementConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? MUSEMENT_PROD_BASE_URL
    : MUSEMENT_SANDBOX_BASE_URL;
}
