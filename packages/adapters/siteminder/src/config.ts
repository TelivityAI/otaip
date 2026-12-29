/**
 * SiteMinder Channels Plus Channel API adapter configuration.
 *
 * Verified live source:
 *   - Embedded OpenAPI 3.0.0 specs in https://developer.siteminder.com/llms-full.txt
 *     (`Channels Plus Channel API` v0.0.1)
 *   - Preprod host: https://tpi-channel-api.preprod.smchannelsplus.com
 *   - Auth headers: `x-sm-api-id` and `x-sm-api-key`
 *
 * Note on partner-gated gaps:
 *   - Production Channels Plus Channel API host is partner-provisioned (must pass `baseUrl`).
 *   - pmsXchange SOAP WSDLs and SiteConnect WSDLs require a partner `{RequestorID}` and are
 *     not bound here.
 */

export const SITEMINDER_SPEC_URL = 'https://developer.siteminder.com/llms-full.txt';
export const SITEMINDER_SPEC_VERSION = '0.0.1';
export const SITEMINDER_PREPROD_BASE_URL = 'https://tpi-channel-api.preprod.smchannelsplus.com';

export interface SiteMinderConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Channel API ID sent in `x-sm-api-id` header. */
  readonly apiId: string;
  /** Channel API key sent in `x-sm-api-key` header. */
  readonly apiKey: string;
  /** Explicit base URL (required when `environment === 'prod'`). */
  readonly baseUrl?: string;
  /** Default latitude for `GET /properties` when `request.destination` is not `lat,lng`. */
  readonly defaultLatitude?: number;
  /** Default longitude for `GET /properties` when `request.destination` is not `lat,lng`. */
  readonly defaultLongitude?: number;
  /** Default search radius (km) passed to `GET /properties`. */
  readonly defaultRadiusKm?: number;
  /** Disable live mode for offline/sandbox guard enforcement. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateSiteMinderConfig(config: SiteMinderConfig): SiteMinderConfig {
  if (!config.apiId.trim()) {
    throw new Error('SiteMinder config requires a non-empty apiId');
  }
  if (!config.apiKey.trim()) {
    throw new Error('SiteMinder config requires a non-empty apiKey');
  }
  if (config.environment === 'prod' && !config.baseUrl?.trim()) {
    throw new Error(
      'SiteMinder prod environment requires an explicit partner-assigned baseUrl',
    );
  }
  return {
    ...config,
    apiId: config.apiId.trim(),
    apiKey: config.apiKey.trim(),
    ...(config.baseUrl ? { baseUrl: stripTrailingSlashes(config.baseUrl.trim()) } : {}),
  };
}

export function getSiteMinderBaseUrl(config: SiteMinderConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return SITEMINDER_PREPROD_BASE_URL;
}
