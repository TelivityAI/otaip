/**
 * Hostaway REST API v1 adapter configuration.
 *
 * Verified live public documentation:
 *   - Docs URL: https://api.hostaway.com/documentation
 *   - Base URL: https://api.hostaway.com/v1
 *   - Auth: OAuth 2.0 `client_credentials` via `POST /v1/accessTokens`
 *     (`grant_type=client_credentials&client_id=...&client_secret=...&scope=general`)
 *   - Wire quirks:
 *     - Booleans are encoded as integers `0` / `1` across reservation and listing payloads.
 *     - `POST /v1/reservations` supports only `channelId` 2000 (direct), 2002 (homeaway),
 *       or 2020 (partner); deprecated 2017 (wordpress) is rejected.
 */

export const HOSTAWAY_DOCS_URL = 'https://api.hostaway.com/documentation';
export const HOSTAWAY_SPEC_VERSION = 'v1';
export const HOSTAWAY_API_BASE_URL = 'https://api.hostaway.com/v1';

/** Supported `channelId` values for `POST /v1/reservations` (2017 is deprecated and rejected). */
export type HostawayCreateChannelId = 2000 | 2002 | 2020;

export interface HostawayConfig {
  readonly environment: 'sandbox' | 'prod';
  /** Hostaway Account ID sent as `client_id` to `POST /v1/accessTokens`. */
  readonly clientId?: string;
  /** Hostaway API key sent as `client_secret` to `POST /v1/accessTokens`. */
  readonly clientSecret?: string;
  /** Optional pre-issued Bearer JWT access token. */
  readonly accessToken?: string;
  /** OAuth 2.0 scope (defaults to `general`). */
  readonly scope?: string;
  /** Channel ID used on reservation creation (2000 direct, 2002 homeaway, 2020 partner). */
  readonly channelId?: HostawayCreateChannelId;
  /** Default ISO 4217 currency code when listing omits currencyCode. */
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

export function validateHostawayConfig(config: HostawayConfig): HostawayConfig {
  const hasToken = Boolean(config.accessToken?.trim());
  const hasCreds = Boolean(config.clientId?.trim() && config.clientSecret?.trim());
  if (!hasToken && !hasCreds) {
    throw new Error(
      'Hostaway config requires either accessToken or both clientId and clientSecret',
    );
  }
  const channelId = config.channelId ?? 2000;
  if (channelId !== 2000 && channelId !== 2002 && channelId !== 2020) {
    throw new Error(
      'Hostaway channelId must be 2000 (direct), 2002 (homeaway), or 2020 (partner)',
    );
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Hostaway defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    ...(config.clientId ? { clientId: config.clientId.trim() } : {}),
    ...(config.clientSecret ? { clientSecret: config.clientSecret.trim() } : {}),
    ...(config.accessToken ? { accessToken: config.accessToken.trim() } : {}),
    scope: config.scope?.trim() || 'general',
    channelId,
    defaultCurrency: currency,
  };
}

export function getHostawayBaseUrl(config: HostawayConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return HOSTAWAY_API_BASE_URL;
}
