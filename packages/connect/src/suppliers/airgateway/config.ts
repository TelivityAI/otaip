/**
 * AirGateway pure NDC REST/JSON adapter configuration with Zod validation.
 *
 * Intentionally omits any default `ndcVersion` — per-carrier NDC schema versions
 * vary by carrier and must be configured explicitly when evidenced.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const AIRGATEWAY_SANDBOX_BASE_URL = 'https://api.airgateway.net/v1.2';
export const AIRGATEWAY_PROD_BASE_URL = 'https://api.airgateway.com/v1.2';

export interface AirGatewayConfig {
  environment: 'sandbox' | 'prod';
  apiToken: string;
  /** Optional AG-Providers header (e.g. carrier IATA codes to query). */
  providers?: string[];
  defaultCurrency: string;
  /** Carrier-specific NDC schema version when evidenced; omit when unknown. */
  ndcVersion?: string;
}

export const airGatewayConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  apiToken: z.string().min(1),
  providers: z.array(z.string().min(2).max(3)).optional(),
  defaultCurrency: z.string().length(3).default('EUR'),
  ndcVersion: z.string().min(1).optional(),
});

export function validateAirGatewayConfig(config: unknown): AirGatewayConfig {
  return validateConfig(airGatewayConfigSchema, config, 'AirGateway');
}

export function getBaseUrl(environment: AirGatewayConfig['environment']): string {
  return environment === 'prod' ? AIRGATEWAY_PROD_BASE_URL : AIRGATEWAY_SANDBOX_BASE_URL;
}
