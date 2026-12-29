/**
 * OCTO Open Standard API adapter configuration.
 *
 * Verified live specification:
 *   - Spec URL: https://raw.githubusercontent.com/octotravel/openapi/main/OCTO-API.yaml
 *   - Format / Version: OpenAPI 3.1.0 (API v1.0)
 *   - Docs: https://docs.octo.travel/
 *   - Auth: `Authorization: Bearer <token>` + `Octo-Capabilities` header
 */

export const OCTO_SPEC_URL =
  'https://raw.githubusercontent.com/octotravel/openapi/main/OCTO-API.yaml';
export const OCTO_SPEC_VERSION = '1.0';
export const OCTO_DEFAULT_CAPABILITIES: readonly string[] = ['octo/pricing', 'octo/content'];

export interface OctoConfig {
  /** OCTO supplier endpoint base URL (e.g. `https://supplier.example.com/octo`). */
  readonly baseUrl: string;
  /** Bearer API key issued by the OCTO supplier connection. */
  readonly apiKey: string;
  /** Optional `Octo-Capabilities` header list (defaults to `['octo/pricing', 'octo/content']`). */
  readonly capabilities?: readonly string[];
  /** Optional `Accept-Language` header value. */
  readonly acceptLanguage?: string;
  /** Optional `Octo-Env` header (`'test'` | `'live'`). */
  readonly octoEnv?: 'test' | 'live';
  /** Optional default ISO 4217 currency code when pricing metadata omits currency. */
  readonly defaultCurrency?: string;
  /** Optional extra headers (e.g. vendor-specific OCTO headers). */
  readonly extraHeaders?: Readonly<Record<string, string>>;
  /** Optional override for live safety guard mode. */
  readonly liveMode?: boolean;
  /** Optional default booking hold expiration in minutes. */
  readonly expirationMinutes?: number;
  /** Optional supplier ID override when composing OCTO in another adapter. */
  readonly supplierId?: string;
  /** Optional supplier display name override when composing OCTO in another adapter. */
  readonly supplierName?: string;
}

export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function validateOctoConfig(config: OctoConfig): OctoConfig {
  const baseUrl = stripTrailingSlashes(config.baseUrl.trim());
  if (!baseUrl) {
    throw new Error('OCTO config requires a non-empty baseUrl');
  }
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error('OCTO config requires a non-empty apiKey');
  }
  const currency = (config.defaultCurrency ?? 'USD').toUpperCase();
  if (currency.length !== 3) {
    throw new Error('OCTO defaultCurrency must be a 3-letter ISO 4217 code');
  }
  return {
    ...config,
    baseUrl,
    apiKey,
    defaultCurrency: currency,
    capabilities: config.capabilities ?? OCTO_DEFAULT_CAPABILITIES,
  };
}

export function getOctoBaseUrl(config: OctoConfig): string {
  return stripTrailingSlashes(config.baseUrl);
}
