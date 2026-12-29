/**
 * Bókun (Tripadvisor) REST API v1 configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://api-docs.bokun.dev/rest-v1.yaml (OpenAPI 3.0.1, v1.0)
 *   - Hosts: https://api.bokun.io (prod), https://api.bokuntest.com (test)
 *   - Auth: HMAC-SHA1 request signing (`X-Bokun-Date`, `X-Bokun-AccessKey`, `X-Bokun-Signature`).
 *   - Note: For Bókun's OCTO v1 surface, use `@otaip/adapter-octo` with the Bókun OCTO endpoint and Bearer token.
 */

export const BOKUN_SPEC_URL = 'https://api-docs.bokun.dev/rest-v1.yaml';
export const BOKUN_SPEC_VERSION = '1.0';

export const BOKUN_TEST_BASE_URL = 'https://api.bokuntest.com';
export const BOKUN_PROD_BASE_URL = 'https://api.bokun.io';

export interface BokunConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Bókun API access key (`X-Bokun-AccessKey`). */
  readonly accessKey: string;
  /** Bókun API secret key used to compute `X-Bokun-Signature`. */
  readonly secretKey: string;
  /** Default ISO 4217 currency code (default `'USD'`). */
  readonly defaultCurrency?: string;
  /** Default language code (`lang`, default `'EN'`). */
  readonly language?: string;
  /** Default email for customer record when omitted by caller. */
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

export function validateBokunConfig(config: BokunConfig): BokunConfig {
  const accessKey = config.accessKey.trim();
  const secretKey = config.secretKey.trim();
  if (!accessKey || !secretKey) {
    throw new Error('Bokun config requires non-empty accessKey and secretKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Bokun defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    accessKey,
    secretKey,
    defaultCurrency: currency,
    language: config.language?.trim().toUpperCase() || 'EN',
  };
}

export function getBokunBaseUrl(config: BokunConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod' ? BOKUN_PROD_BASE_URL : BOKUN_TEST_BASE_URL;
}
