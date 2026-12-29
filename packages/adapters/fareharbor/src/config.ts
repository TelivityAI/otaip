/**
 * FareHarbor External API v1 configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://developer.fareharbor.com/api/external/v1/ (OpenAPI 3.1.0, v1.0)
 *   - Auth: `X-FareHarbor-API-App` + `X-FareHarbor-API-User` headers
 */

export const FAREHARBOR_SPEC_URL = 'https://developer.fareharbor.com/api/external/v1/';

export const FAREHARBOR_PROD_BASE_URL = 'https://fareharbor.com/api/external/v1';
export const FAREHARBOR_DEMO_BASE_URL = 'https://demo.fareharbor.com/api/external/v1';

export interface FareHarborConfig {
  readonly environment: 'demo' | 'prod';
  /** FareHarbor partner app key (`X-FareHarbor-API-App`). */
  readonly apiAppKey: string;
  /** FareHarbor partner user key (`X-FareHarbor-API-User`). */
  readonly apiUserKey: string;
  /** Default supplier company shortname used when searching/booking/cancelling. */
  readonly defaultCompanyShortname?: string;
  /** Default ISO 4217 currency code (default `'USD'`). */
  readonly defaultCurrency?: string;
  /** Default contact email used when caller omits contact email on booking. */
  readonly defaultEmail?: string;
  /** Default contact phone used when caller omits contact phone on booking. */
  readonly defaultPhone?: string;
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

export function validateFareHarborConfig(config: FareHarborConfig): FareHarborConfig {
  const apiAppKey = config.apiAppKey.trim();
  const apiUserKey = config.apiUserKey.trim();
  if (!apiAppKey || !apiUserKey) {
    throw new Error('FareHarbor config requires non-empty apiAppKey and apiUserKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('FareHarbor defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiAppKey,
    apiUserKey,
    defaultCurrency: currency,
    ...(config.defaultCompanyShortname
      ? { defaultCompanyShortname: config.defaultCompanyShortname.trim() }
      : {}),
  };
}

export function getFareHarborBaseUrl(config: FareHarborConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? FAREHARBOR_PROD_BASE_URL
    : FAREHARBOR_DEMO_BASE_URL;
}
