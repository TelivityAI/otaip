/**
 * Nuitee Connect / LiteAPI v3.0 adapter configuration.
 *
 * Verified live specifications (OpenAPI 3.0.0):
 *   - Index: https://docs.nuitee.com/reference/openapi-specifications
 *   - Search: https://docs.liteapi.travel/openapi/api-search.json
 *   - Booking: https://docs.liteapi.travel/openapi/api-booking.json
 *   - Hotel Data: https://docs.liteapi.travel/openapi/api-hotel-data.json
 *   - Auth: `X-API-Key` header (sandbox keys start with `sand_`, 5 req/s)
 */

export const NUITEE_SEARCH_SPEC_URL = 'https://docs.liteapi.travel/openapi/api-search.json';
export const NUITEE_BOOKING_SPEC_URL = 'https://docs.liteapi.travel/openapi/api-booking.json';
export const NUITEE_HOTEL_DATA_SPEC_URL = 'https://docs.liteapi.travel/openapi/api-hotel-data.json';
export const NUITEE_SPEC_VERSION = '3.0.0';

export const NUITEE_API_BASE_URL = 'https://api.liteapi.travel/v3.0';
export const NUITEE_BOOK_BASE_URL = 'https://book.liteapi.travel/v3.0';

export type NuiteePaymentMethod = 'ACC_CREDIT_CARD' | 'WALLET' | 'CREDIT';

export interface NuiteeLiteApiConfig {
  /** LiteAPI key (`sand_...` for sandbox, live key for production). */
  readonly apiKey: string;
  /** ISO 3166-1 alpha-2 guest nationality code (e.g. `US`). */
  readonly guestNationality: string;
  /** Default ISO 4217 currency code. */
  readonly defaultCurrency?: string;
  /** Non-PAN payment method for `/rates/book` (raw card PANs are intentionally excluded). */
  readonly paymentMethod?: NuiteePaymentMethod;
  /** Optional override for search/data host (`https://api.liteapi.travel/v3.0`). */
  readonly apiBaseUrl?: string;
  /** Optional override for booking host (`https://book.liteapi.travel/v3.0`). */
  readonly bookBaseUrl?: string;
  /** Disable live mode for offline/sandbox guard enforcement. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateNuiteeConfig(config: NuiteeLiteApiConfig): NuiteeLiteApiConfig {
  if (!config.apiKey.trim()) {
    throw new Error('Nuitee LiteAPI config requires a non-empty apiKey');
  }
  const nat = config.guestNationality.trim().toUpperCase();
  if (nat.length !== 2) {
    throw new Error('Nuitee LiteAPI config requires a 2-letter ISO guestNationality');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Nuitee LiteAPI defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey: config.apiKey.trim(),
    guestNationality: nat,
    defaultCurrency: currency,
    paymentMethod: config.paymentMethod ?? 'ACC_CREDIT_CARD',
    apiBaseUrl: config.apiBaseUrl ? stripTrailingSlashes(config.apiBaseUrl) : NUITEE_API_BASE_URL,
    bookBaseUrl: config.bookBaseUrl
      ? stripTrailingSlashes(config.bookBaseUrl)
      : NUITEE_BOOK_BASE_URL,
  };
}
