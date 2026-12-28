/**
 * AirGateway NDC JSON API v1.2 adapter configuration with Zod validation.
 *
 * Verified live specification:
 *   - Spec URL: https://api.airgateway.net/v1.2/swagger.json
 *   - Format / Version: Swagger 2.0, API v1.2 (34 paths, AirGateway NDC JSON API)
 *   - Note: AirGateway Platform API v2 (OAS 3.0.1) also exists at
 *     https://docs.airgateway.net/; this adapter targets the self-contained
 *     v1.2 Swagger 2.0 contract.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const AIRGATEWAY_SPEC_URL = 'https://api.airgateway.net/v1.2/swagger.json';
export const AIRGATEWAY_SPEC_VERSION = '1.2';

export const AIRGATEWAY_SANDBOX_BASE_URL = 'https://api.airgateway.net/v1.2';
export const AIRGATEWAY_PROD_BASE_URL = 'https://api.airgateway.com/v1.2';

export interface AirGatewayConfig {
  environment: 'sandbox' | 'prod';
  /** Authorization header API token issued by AirGateway. */
  apiKey: string;
  /** Value for the `Ag-Agency` session header. */
  agency: string;
  /**
   * Required `Ag-Providers` header value (e.g. `'*'` or comma-separated
   * 2-letter provider codes such as `'IB,BA'`).
   */
  providers: string;
  /** Optional base URL override (e.g. regional proxy host). */
  baseUrl?: string;
  defaultCurrency: string;
  /** Optional `AG-Search-Mode` header value for `/AirShopping`. */
  searchMode?: string;
  /** Optional `Ag-Request-Timeout` header value in seconds/duration string. */
  requestTimeoutHeader?: string;
  /** Default payment method for `AirDocIssue` (e.g. `agencyCash`). */
  defaultPaymentMethod?: string;
}

export const airGatewayConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  apiKey: z.string().min(1),
  agency: z.string().min(1),
  providers: z.string().min(1).default('*'),
  baseUrl: z.string().url().optional(),
  defaultCurrency: z.string().length(3).default('USD'),
  searchMode: z.string().min(1).optional(),
  requestTimeoutHeader: z.string().min(1).optional(),
  defaultPaymentMethod: z.string().min(1).optional(),
});

export function validateAirGatewayConfig(config: unknown): AirGatewayConfig {
  return validateConfig(airGatewayConfigSchema, config, 'AirGateway');
}

function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function getAirGatewayBaseUrl(config: AirGatewayConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod'
    ? AIRGATEWAY_PROD_BASE_URL
    : AIRGATEWAY_SANDBOX_BASE_URL;
}
