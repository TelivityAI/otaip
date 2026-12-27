/**
 * Kyte NDC & LCC aggregator REST/JSON adapter configuration with Zod validation.
 *
 * Intentionally omits any default `ndcVersion` — per-carrier NDC schema versions
 * vary by carrier and must be configured explicitly when evidenced.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const KYTE_SANDBOX_BASE_URL = 'https://sandbox.api.gokyte.com';
export const KYTE_PROD_BASE_URL = 'https://api.gokyte.com';

export interface KyteConfig {
  environment: 'sandbox' | 'prod';
  clientId: string;
  clientSecret: string;
  apiKey?: string;
  defaultCurrency: string;
  /** Carrier-specific NDC schema version when evidenced; omit when unknown. */
  ndcVersion?: string;
}

export const kyteConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  apiKey: z.string().min(1).optional(),
  defaultCurrency: z.string().length(3).default('USD'),
  ndcVersion: z.string().min(1).optional(),
});

export function validateKyteConfig(config: unknown): KyteConfig {
  return validateConfig(kyteConfigSchema, config, 'Kyte');
}

export function getBaseUrl(environment: KyteConfig['environment']): string {
  return environment === 'prod' ? KYTE_PROD_BASE_URL : KYTE_SANDBOX_BASE_URL;
}
