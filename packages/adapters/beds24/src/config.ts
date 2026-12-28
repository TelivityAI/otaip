/**
 * Beds24 API v2 adapter configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://beds24.com/api/v2/apiV2.yaml (OpenAPI 3.0.0, version 3.0.0)
 *   - Base URL: https://beds24.com/api/v2
 *   - Auth: `token` header (long-life token or exchanged via `GET /authentication/token`
 *     with `refreshToken` header); optional `organization` header for integration partners.
 */

export const BEDS24_SPEC_URL = 'https://beds24.com/api/v2/apiV2.yaml';
export const BEDS24_SPEC_VERSION = 'v2';
export const BEDS24_API_BASE_URL = 'https://beds24.com/api/v2';

export interface Beds24Config {
  readonly environment: 'sandbox' | 'prod';
  /** Refresh token exchanged via `GET /authentication/token` (`refreshToken` header). */
  readonly refreshToken?: string;
  /** Pre-issued or long-life API v2 token sent in `token` header. */
  readonly token?: string;
  /** Optional `organization` header required for Beds24 integration partners. */
  readonly organization?: string;
  /** Default numeric property ID for searches when caller omits a numeric property destination. */
  readonly defaultPropertyId?: number;
  /** Default ISO 4217 currency code (Beds24 `/inventory/rooms/offers` omits currency). */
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

export function validateBeds24Config(config: Beds24Config): Beds24Config {
  const hasToken = Boolean(config.token?.trim());
  const hasRefresh = Boolean(config.refreshToken?.trim());
  if (!hasToken && !hasRefresh) {
    throw new Error('Beds24 config requires either token or refreshToken');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Beds24 defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    ...(config.token ? { token: config.token.trim() } : {}),
    ...(config.refreshToken ? { refreshToken: config.refreshToken.trim() } : {}),
    ...(config.organization ? { organization: config.organization.trim() } : {}),
    defaultCurrency: currency,
  };
}

export function getBeds24BaseUrl(config: Beds24Config): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return BEDS24_API_BASE_URL;
}
