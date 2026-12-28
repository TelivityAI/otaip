/**
 * Cloudbeds PMS API v1.3 adapter configuration.
 *
 * Verified live specifications:
 *   - Repo: https://github.com/cloudbeds/openapi-specs
 *   - PMS v1.3: `src/pms-v1.3-openapi.yaml` (OpenAPI 3.0.1, 117 paths)
 *   - PMS v2.0: `src/pms-v2.0-openapi.yaml` (OpenAPI 3.0.0, 52 paths — auxiliary rates/availability)
 *   - Auth: `x-api-key` header OR OAuth 2.0 `Bearer` access token
 */

export const CLOUDBEDS_SPEC_URL =
  'https://raw.githubusercontent.com/cloudbeds/openapi-specs/main/src/pms-v1.3-openapi.yaml';
export const CLOUDBEDS_V2_SPEC_URL =
  'https://raw.githubusercontent.com/cloudbeds/openapi-specs/main/src/pms-v2.0-openapi.yaml';
export const CLOUDBEDS_SPEC_VERSION = 'v1.3';

export const CLOUDBEDS_PROD_BASE_URL = 'https://api.cloudbeds.com/api/v1.3';
export const CLOUDBEDS_STAGE_BASE_URL = 'https://api.cloudbeds-stage.com/api/v1.3';

export interface CloudbedsConfig {
  readonly environment: 'sandbox' | 'prod';
  /** API key sent in `x-api-key` header (mutually exclusive with or takes precedence over oauthAccessToken). */
  readonly apiKey?: string;
  /** OAuth 2.0 Bearer access token. */
  readonly oauthAccessToken?: string;
  /** Optional default property ID for single-property integrations. */
  readonly defaultPropertyId?: string;
  /** Optional `sourceID` passed to `/postReservation`. */
  readonly sourceId?: string;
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

export function validateCloudbedsConfig(config: CloudbedsConfig): CloudbedsConfig {
  const apiKey = config.apiKey?.trim();
  const oauthAccessToken = config.oauthAccessToken?.trim();
  if (!apiKey && !oauthAccessToken) {
    throw new Error('Cloudbeds config requires either apiKey or oauthAccessToken');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Cloudbeds defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    ...(apiKey ? { apiKey } : {}),
    ...(oauthAccessToken ? { oauthAccessToken } : {}),
    defaultCurrency: currency,
  };
}

export function getCloudbedsBaseUrl(config: CloudbedsConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? CLOUDBEDS_PROD_BASE_URL
    : CLOUDBEDS_STAGE_BASE_URL;
}
