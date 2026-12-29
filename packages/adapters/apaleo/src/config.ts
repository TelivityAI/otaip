/**
 * Apaleo PMS API v1 adapter configuration.
 *
 * Verified live specifications:
 *   - Booking API v1 (Swagger 2.0): https://api.apaleo.com/swagger/booking-v1/swagger.json
 *   - Inventory API v1 (Swagger 2.0): https://api.apaleo.com/swagger/inventory-v1/swagger.json
 *   - OpenID Connect / OAuth 2.0 discovery: https://identity.apaleo.com/.well-known/openid-configuration
 *   - Token endpoint: https://identity.apaleo.com/connect/token
 */

export const APALEO_BOOKING_SPEC_URL = 'https://api.apaleo.com/swagger/booking-v1/swagger.json';
export const APALEO_INVENTORY_SPEC_URL = 'https://api.apaleo.com/swagger/inventory-v1/swagger.json';
export const APALEO_SPEC_VERSION = 'v1';

export const APALEO_API_BASE_URL = 'https://api.apaleo.com';
export const APALEO_TOKEN_URL = 'https://identity.apaleo.com/connect/token';

export type ApaleoChannelCode =
  | 'Direct'
  | 'BookingCom'
  | 'Ibe'
  | 'ChannelManager'
  | 'Expedia'
  | 'Homelike'
  | 'Hrs'
  | 'AltoVita'
  | 'DesVu'
  | 'Gimsi';

export interface ApaleoConfig {
  readonly environment: 'sandbox' | 'prod';
  /** OAuth 2.0 client ID for `client_credentials` grant. */
  readonly clientId?: string;
  /** OAuth 2.0 client secret for `client_credentials` grant. */
  readonly clientSecret?: string;
  /** Optional OAuth 2.0 scope string. */
  readonly scope?: string;
  /** Optional pre-issued Bearer access token (used when OAuth credentials are managed externally). */
  readonly accessToken?: string;
  /** Optional Apaleo OAuth 2.0 token endpoint override. */
  readonly tokenUrl?: string;
  /** Default Apaleo property ID used when caller omits destination. */
  readonly defaultPropertyId?: string;
  /** Default `channelCode` enum sent on `CreateReservationModel`. */
  readonly channelCode?: ApaleoChannelCode;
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

export function validateApaleoConfig(config: ApaleoConfig): ApaleoConfig {
  const hasStaticToken = Boolean(config.accessToken?.trim());
  const hasClientCreds = Boolean(config.clientId?.trim() && config.clientSecret?.trim());
  if (!hasStaticToken && !hasClientCreds) {
    throw new Error(
      'Apaleo config requires either accessToken or both clientId and clientSecret',
    );
  }
  return {
    ...config,
    ...(config.clientId ? { clientId: config.clientId.trim() } : {}),
    ...(config.clientSecret ? { clientSecret: config.clientSecret.trim() } : {}),
    ...(config.accessToken ? { accessToken: config.accessToken.trim() } : {}),
    ...(config.scope ? { scope: config.scope.trim() } : {}),
    tokenUrl: config.tokenUrl ? stripTrailingSlashes(config.tokenUrl.trim()) : APALEO_TOKEN_URL,
    channelCode: config.channelCode ?? 'Ibe',
  };
}

export function getApaleoBaseUrl(config: ApaleoConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return APALEO_API_BASE_URL;
}
