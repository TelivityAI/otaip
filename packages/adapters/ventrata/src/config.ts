/**
 * Ventrata OCTO API configuration.
 *
 * Verified live documentation:
 *   - Docs: https://docs.ventrata.com/
 *   - Headers: `Authorization: Bearer <apiKey>`, required `Octo-Capabilities`
 *     (must be sent even when empty or Ventrata returns HTTP 400), recommended
 *     `Octo-Env: test|live`, optional `Accept-Language` and `Ventrata-Partner-Key`.
 *   - Base URL: https://api.ventrata.com/octo
 */

import { stripTrailingSlashes } from '@otaip/adapter-octo';

export const VENTRATA_SPEC_URL = 'https://docs.ventrata.com/getting-started/request-capabilities';
export const VENTRATA_PROD_BASE_URL = 'https://api.ventrata.com/octo';
export const VENTRATA_DEFAULT_CAPABILITIES: readonly string[] = ['octo/pricing', 'octo/content'];

export interface VentrataConfig {
  /** Bearer token issued for the Ventrata reseller connection. */
  readonly apiKey: string;
  /** `Octo-Env` header (`'test'` | `'live'`). Defaults to `'test'`. */
  readonly octoEnv?: 'test' | 'live';
  /** Requested `Octo-Capabilities` list (header is always sent, even if empty). */
  readonly capabilities?: readonly string[];
  /** Optional `Accept-Language` header value. */
  readonly acceptLanguage?: string;
  /** Optional `Ventrata-Partner-Key` header for `ventrata/partners` connection listing. */
  readonly partnerKey?: string;
  /** Optional default ISO 4217 currency code (default `'USD'`). */
  readonly defaultCurrency?: string;
  /** Optional base URL override (defaults to `https://api.ventrata.com/octo`). */
  readonly baseUrl?: string;
  /** Optional override for live safety guard mode. */
  readonly liveMode?: boolean;
  /** Optional booking reservation hold expiration in minutes. */
  readonly expirationMinutes?: number;
}

export function validateVentrataConfig(config: VentrataConfig): VentrataConfig {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('Ventrata config requires a non-empty apiKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('Ventrata defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    apiKey,
    baseUrl: config.baseUrl
      ? stripTrailingSlashes(config.baseUrl.trim())
      : VENTRATA_PROD_BASE_URL,
    octoEnv: config.octoEnv ?? 'test',
    capabilities: config.capabilities ?? VENTRATA_DEFAULT_CAPABILITIES,
    defaultCurrency: currency,
    ...(config.partnerKey ? { partnerKey: config.partnerKey.trim() } : {}),
  };
}
