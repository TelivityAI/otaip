/**
 * Booking.com Demand API v3.3 adapter configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://developers.booking.com/_bundle/demand/docs/open-api/3.3/demand-api.yaml
 *   - Format / Version: OpenAPI 3.1.0, API v3.3 (69 paths)
 *   - Note: Targets v3.3 (v3.1 is maintenance-only; v3.2 is frozen).
 */

export const BOOKING_DEMAND_SPEC_URL =
  'https://developers.booking.com/_bundle/demand/docs/open-api/3.3/demand-api.yaml';
export const BOOKING_DEMAND_SPEC_VERSION = '3.3';

export const BOOKING_DEMAND_SANDBOX_BASE_URL = 'https://demandapi-sandbox.booking.com/3.3';
export const BOOKING_DEMAND_PROD_BASE_URL = 'https://demandapi.booking.com/3.3';

export type BookingDemandPlatform = 'android' | 'desktop' | 'ios' | 'mobile' | 'tablet';

export interface BookingDemandConfig {
  readonly environment: 'sandbox' | 'prod';
  /** OAuth / Demand API Bearer token. */
  readonly bearerToken: string;
  /** Required integer `X-Affiliate-Id` header value. */
  readonly affiliateId: number | string;
  /** ISO 3166-1 alpha-2 booker country code (required by `/accommodations/search`). */
  readonly bookerCountry: string;
  /** Platform indicator (required in `booker.platform`). */
  readonly platform?: BookingDemandPlatform;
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

export function validateBookingDemandConfig(config: BookingDemandConfig): BookingDemandConfig {
  if (!config.bearerToken.trim()) {
    throw new Error('Booking.com Demand config requires a non-empty bearerToken');
  }
  const affiliateStr = String(config.affiliateId).trim();
  if (!affiliateStr || !/^\d+$/.test(affiliateStr)) {
    throw new Error('Booking.com Demand config requires a numeric affiliateId');
  }
  const country = config.bookerCountry.trim().toLowerCase();
  if (country.length !== 2) {
    throw new Error('Booking.com Demand config requires a 2-letter ISO bookerCountry');
  }
  const currency = (config.defaultCurrency ?? 'EUR').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Booking.com Demand defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    bearerToken: config.bearerToken.trim(),
    affiliateId: affiliateStr,
    bookerCountry: country,
    platform: config.platform ?? 'desktop',
    defaultCurrency: currency,
  };
}

export function getBookingDemandBaseUrl(config: BookingDemandConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? BOOKING_DEMAND_PROD_BASE_URL
    : BOOKING_DEMAND_SANDBOX_BASE_URL;
}
