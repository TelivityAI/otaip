/**
 * Expedia Group Rapid API v3 adapter configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://raw.githubusercontent.com/ExpediaGroup/rapid-java-sdk/main/specs.yaml
 *   - Format / Version: OpenAPI 3.0.1, API v3 (38 paths)
 *   - Auth: `EAN` SHA-512 signature in `Authorization` header (`rapidAuth`)
 */

export const EXPEDIA_RAPID_SPEC_URL =
  'https://raw.githubusercontent.com/ExpediaGroup/rapid-java-sdk/main/specs.yaml';
export const EXPEDIA_RAPID_SPEC_VERSION = 'v3';

export const EXPEDIA_RAPID_SANDBOX_BASE_URL = 'https://test.ean.com/v3';
export const EXPEDIA_RAPID_PROD_BASE_URL = 'https://api.ean.com/v3';

export type ExpediaRapidSalesChannel = 'website' | 'agent_tool' | 'mobile_app' | 'mobile_web' | 'cache' | 'meta';
export type ExpediaRapidSalesEnvironment = 'hotel_only' | 'hotel_package' | 'loyalty';

export interface ExpediaRapidConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Expedia Rapid API key (issued per partner profile). */
  readonly apiKey: string;
  /** Shared secret paired with `apiKey` for SHA-512 request signing. */
  readonly sharedSecret: string;
  /** Optional base URL override (e.g. regional proxy). */
  readonly baseUrl?: string;
  /** ISO 3166-1 alpha-2 point-of-sale country code (required by `/properties/availability`). */
  readonly countryCode: string;
  /** BCP-47 language code (required by `/properties/availability`, e.g. `en-US`). */
  readonly language: string;
  /** Required `User-Agent` header value identifying the integration. */
  readonly userAgent: string;
  /** Required `Customer-Ip` header value for booking/retrieval/cancellation. */
  readonly defaultCustomerIp?: string;
  /** Default ISO 4217 currency code. */
  readonly defaultCurrency?: string;
  /** Required `sales_channel` query parameter. */
  readonly salesChannel?: ExpediaRapidSalesChannel;
  /** Required `sales_environment` query parameter. */
  readonly salesEnvironment?: ExpediaRapidSalesEnvironment;
  /** Required `rate_plan_count` query parameter (1-250). */
  readonly ratePlanCount?: number;
  /** Default phone country code used when guest phone lacks a country prefix. */
  readonly defaultPhoneCountryCode?: string;
  /** Default property IDs when caller passes a destination key without resolving regions. */
  readonly defaultPropertyIds?: readonly string[];
  /** Disable live mode for offline/sandbox guard enforcement. */
  readonly liveMode?: boolean;
  /** Optional deterministic clock (seconds since Unix epoch) for tests. */
  readonly nowSeconds?: () => number;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateExpediaRapidConfig(config: ExpediaRapidConfig): ExpediaRapidConfig {
  if (!config.apiKey.trim()) {
    throw new Error('Expedia Rapid config requires a non-empty apiKey');
  }
  if (!config.sharedSecret.trim()) {
    throw new Error('Expedia Rapid config requires a non-empty sharedSecret');
  }
  if (!config.countryCode.trim() || config.countryCode.trim().length !== 2) {
    throw new Error('Expedia Rapid config requires a 2-letter ISO countryCode');
  }
  if (!config.language.trim()) {
    throw new Error('Expedia Rapid config requires a non-empty language (e.g. en-US)');
  }
  if (!config.userAgent.trim()) {
    throw new Error('Expedia Rapid config requires a non-empty userAgent');
  }
  const currency = config.defaultCurrency ?? 'USD';
  if (currency.length !== 3) {
    throw new Error('Expedia Rapid defaultCurrency must be a 3-letter ISO 4217 code');
  }
  const ratePlanCount = config.ratePlanCount ?? 4;
  if (!Number.isInteger(ratePlanCount) || ratePlanCount < 1 || ratePlanCount > 250) {
    throw new Error('Expedia Rapid ratePlanCount must be an integer between 1 and 250');
  }
  return {
    ...config,
    apiKey: config.apiKey.trim(),
    sharedSecret: config.sharedSecret.trim(),
    countryCode: config.countryCode.trim().toUpperCase(),
    language: config.language.trim(),
    userAgent: config.userAgent.trim(),
    defaultCurrency: currency.toUpperCase(),
    salesChannel: config.salesChannel ?? 'website',
    salesEnvironment: config.salesEnvironment ?? 'hotel_only',
    ratePlanCount,
  };
}

export function getExpediaRapidBaseUrl(config: ExpediaRapidConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? EXPEDIA_RAPID_PROD_BASE_URL
    : EXPEDIA_RAPID_SANDBOX_BASE_URL;
}
