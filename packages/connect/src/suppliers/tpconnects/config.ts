/**
 * TPConnects (Iris) NDC REST/JSON adapter configuration with Zod validation.
 *
 * Intentionally omits any default `ndcVersion` — per-carrier NDC schema versions
 * vary by carrier and must be configured explicitly when evidenced.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const TPCONNECTS_SANDBOX_BASE_URL = 'https://sandbox.api.tpconnects.com';
export const TPCONNECTS_PROD_BASE_URL = 'https://api.tpconnects.com';

export interface TpconnectsConfig {
  environment: 'sandbox' | 'prod';
  clientId: string;
  clientSecret: string;
  agencyId: string;
  defaultCurrency: string;
  /** Carrier-specific NDC schema version when evidenced; omit when unknown. */
  ndcVersion?: string;
}

export const tpconnectsConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  agencyId: z.string().min(1),
  defaultCurrency: z.string().length(3).default('USD'),
  ndcVersion: z.string().min(1).optional(),
});

export function validateTpconnectsConfig(config: unknown): TpconnectsConfig {
  return validateConfig(tpconnectsConfigSchema, config, 'TPConnects');
}

export function getBaseUrl(environment: TpconnectsConfig['environment']): string {
  return environment === 'prod' ? TPCONNECTS_PROD_BASE_URL : TPCONNECTS_SANDBOX_BASE_URL;
}
