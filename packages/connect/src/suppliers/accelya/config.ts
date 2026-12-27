/**
 * Accelya (FLX) NDC REST adapter configuration with Zod validation.
 *
 * Intentionally does NOT default `ndcVersion` to `21.3` — per CLAUDE.md and
 * `docs/knowledge-base/gds-ndc-capability-matrix.md`, NDC schema versions and
 * FLX extension profiles vary per carrier and must be configured explicitly.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const ACCELYA_SANDBOX_BASE_URL = 'https://sandbox.flx.accelya.io/ndc';
export const ACCELYA_PROD_BASE_URL = 'https://flx.accelya.io/ndc';

export interface AccelyaConfig {
  environment: 'sandbox' | 'prod';
  subscriptionKey: string;
  apiKey: string;
  sellerId: string;
  /** Optional target airline code when routing to a carrier-specific FLX tenant. */
  airlineCode?: string;
  defaultCurrency: string;
  /** Carrier-specific NDC schema version when evidenced; omit when unknown. */
  ndcVersion?: string;
}

export const accelyaConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  subscriptionKey: z.string().min(1),
  apiKey: z.string().min(1),
  sellerId: z.string().min(1),
  airlineCode: z.string().min(2).max(3).optional(),
  defaultCurrency: z.string().length(3).default('USD'),
  ndcVersion: z.string().min(1).optional(),
});

export function validateAccelyaConfig(config: unknown): AccelyaConfig {
  return validateConfig(accelyaConfigSchema, config, 'Accelya');
}

export function getBaseUrl(environment: AccelyaConfig['environment']): string {
  return environment === 'prod' ? ACCELYA_PROD_BASE_URL : ACCELYA_SANDBOX_BASE_URL;
}
