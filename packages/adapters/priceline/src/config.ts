/**
 * Priceline Partner Network (PPS) multi-vertical adapter configuration.
 *
 * Verified live OpenAPI 3.1.0 specifications:
 *   - Hotel: https://api.rezserver.com/api/hotel/downloads/openapi.json
 *   - Air: https://api.rezserver.com/api/air/downloads/openapi.json
 *   - Car: https://api.rezserver.com/api/car/downloads/openapi.json
 *   - Insurance: https://api.rezserver.com/api/insurance/downloads/openapi.json
 *   - Content (`vp` -> `/api/shared`): https://api.rezserver.com/api/vp/downloads/openapi.json
 *
 * Auth: query parameters `api_key` and `refid` on every request.
 * Security invariant: never include `api_key`, `refid`, or full query strings in error messages.
 */

export const PRICELINE_HOTEL_SPEC_URL = 'https://api.rezserver.com/api/hotel/downloads/openapi.json';
export const PRICELINE_AIR_SPEC_URL = 'https://api.rezserver.com/api/air/downloads/openapi.json';
export const PRICELINE_CAR_SPEC_URL = 'https://api.rezserver.com/api/car/downloads/openapi.json';
export const PRICELINE_INSURANCE_SPEC_URL = 'https://api.rezserver.com/api/insurance/downloads/openapi.json';
export const PRICELINE_CONTENT_SPEC_URL = 'https://api.rezserver.com/api/vp/downloads/openapi.json';
export const PRICELINE_SPEC_VERSION = '1.0.0';

export const PRICELINE_SANDBOX_HOST = 'https://api-sandbox.rezserver.com';
export const PRICELINE_PROD_HOST = 'https://api.rezserver.com';

export interface PricelineConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Partner API key sent in `api_key` query parameter. */
  readonly apiKey: string;
  /** Partner reference identifier sent in `refid` query parameter. */
  readonly refId: string;
  /** Default ISO 4217 currency code. */
  readonly defaultCurrency?: string;
  /** Optional host override (e.g. `https://api-sandbox.rezserver.com`). */
  readonly baseHost?: string;
  /** Disable live mode for offline/sandbox guard enforcement. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validatePricelineConfig(config: PricelineConfig): PricelineConfig {
  if (!config.apiKey.trim()) {
    throw new Error('Priceline config requires a non-empty apiKey');
  }
  if (!config.refId.trim()) {
    throw new Error('Priceline config requires a non-empty refId');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Priceline defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey: config.apiKey.trim(),
    refId: config.refId.trim(),
    defaultCurrency: currency,
    ...(config.baseHost ? { baseHost: stripTrailingSlashes(config.baseHost.trim()) } : {}),
  };
}

export function getPricelineBaseHost(config: PricelineConfig): string {
  if (config.baseHost) return stripTrailingSlashes(config.baseHost);
  return config.environment === 'prod' ? PRICELINE_PROD_HOST : PRICELINE_SANDBOX_HOST;
}
