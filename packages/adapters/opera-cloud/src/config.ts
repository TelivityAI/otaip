/**
 * Oracle OPERA Cloud Hospitality Integration Platform (OHIP) adapter configuration.
 *
 * Verified live specifications (`v26.4`):
 *   - Repo: https://github.com/oracle/hospitality-api-docs
 *   - Shop: `rest-api-specs/distribution/v1/shop.json` (Swagger 2.0, 26.4.0.0)
 *   - Book: `rest-api-specs/distribution/v1/book.json` (Swagger 2.0, 26.4.0.0)
 *   - Auth: `rest-api-specs/security/v1/publishedoauth.json` (Swagger 2.0, 26.2.0.0)
 */

export const OPERA_CLOUD_SPEC_URL =
  'https://github.com/oracle/hospitality-api-docs/tree/main/rest-api-specs/distribution/v1';
export const OPERA_CLOUD_SPEC_VERSION = '26.4.0.0';

export interface OperaCloudConfig {
  /** OHIP gateway host URL (tenant-specific, e.g. `https://<host>.oraclecloud.com`). */
  readonly baseUrl: string;
  /** OAuth 2.0 Client ID issued in OHIP Developer Portal. */
  readonly clientId: string;
  /** OAuth 2.0 Client Secret issued in OHIP Developer Portal. */
  readonly clientSecret: string;
  /** Required `x-app-key` header issued for the OHIP application. */
  readonly appKey: string;
  /** Required `enterpriseId` header for enterprise-scoped OHIP calls. */
  readonly enterpriseId?: string;
  /** Required `x-channelCode` header for OHIP Distribution v1 Shop & Book calls. */
  readonly channelCode: string;
  /** Optional `x-chainCode` header. */
  readonly chainCode?: string;
  /** Optional OAuth scope (e.g. `urn:opc:hgbu:ws:__myscopes__`). */
  readonly scope?: string;
  /** Default hotel code used when caller passes a non-code destination or for get/cancel. */
  readonly defaultHotelCode?: string;
  /** Default ISO 4217 currency code. */
  readonly defaultCurrency?: string;
  /** Disable live mode for offline/sandbox guard enforcement. */
  readonly liveMode?: boolean;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateOperaCloudConfig(config: OperaCloudConfig): OperaCloudConfig {
  if (!config.baseUrl.trim()) {
    throw new Error('Oracle OPERA Cloud config requires a non-empty baseUrl');
  }
  if (!config.clientId.trim()) {
    throw new Error('Oracle OPERA Cloud config requires a non-empty clientId');
  }
  if (!config.clientSecret.trim()) {
    throw new Error('Oracle OPERA Cloud config requires a non-empty clientSecret');
  }
  if (!config.appKey.trim()) {
    throw new Error('Oracle OPERA Cloud config requires a non-empty appKey');
  }
  if (!config.channelCode.trim()) {
    throw new Error('Oracle OPERA Cloud config requires a non-empty channelCode');
  }
  return {
    ...config,
    baseUrl: stripTrailingSlashes(config.baseUrl.trim()),
    clientId: config.clientId.trim(),
    clientSecret: config.clientSecret.trim(),
    appKey: config.appKey.trim(),
    channelCode: config.channelCode.trim(),
    defaultCurrency: (config.defaultCurrency ?? 'USD').toUpperCase(),
  };
}
