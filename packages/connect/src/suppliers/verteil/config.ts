/**
 * Verteil NDC REST adapter configuration with Zod validation.
 *
 * Intentionally does NOT default `ndcVersion` to `21.3` — per CLAUDE.md and
 * `docs/knowledge-base/gds-ndc-capability-matrix.md`, NDC schema versions vary
 * per carrier × vendor and must be configured explicitly when known.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const VERTEIL_SANDBOX_BASE_URL = 'https://sandbox.api.verteil.com/entrygate/rest/request:';
export const VERTEIL_PROD_BASE_URL = 'https://api.verteil.com/entrygate/rest/request:';
export const VERTEIL_SANDBOX_AUTH_URL = 'https://sandbox.api.verteil.com/oauth2/token';
export const VERTEIL_PROD_AUTH_URL = 'https://api.verteil.com/oauth2/token';

export interface VerteilConfig {
  environment: 'sandbox' | 'prod';
  clientId: string;
  clientSecret: string;
  officeId: string;
  defaultCurrency: string;
  /** Carrier-specific NDC schema version when evidenced; omit when unknown. */
  ndcVersion?: string;
}

export const verteilConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  officeId: z.string().min(1),
  defaultCurrency: z.string().length(3).default('USD'),
  ndcVersion: z.string().min(1).optional(),
});

export function validateVerteilConfig(config: unknown): VerteilConfig {
  return validateConfig(verteilConfigSchema, config, 'Verteil');
}

export function getBaseUrl(environment: VerteilConfig['environment']): string {
  return environment === 'prod' ? VERTEIL_PROD_BASE_URL : VERTEIL_SANDBOX_BASE_URL;
}

export function getAuthUrl(environment: VerteilConfig['environment']): string {
  return environment === 'prod' ? VERTEIL_PROD_AUTH_URL : VERTEIL_SANDBOX_AUTH_URL;
}
