/**
 * PKFARE REST/JSON air aggregator configuration with Zod validation.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const PKFARE_SANDBOX_BASE_URL = 'https://open-api-sandbox.pkfare.com/json';
export const PKFARE_PROD_BASE_URL = 'https://open-api.pkfare.com/json';

export interface PkfareConfig {
  environment: 'sandbox' | 'prod';
  partnerId: string;
  partnerKey: string;
  defaultCurrency: string;
}

export const pkfareConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  partnerId: z.string().min(1),
  partnerKey: z.string().min(1),
  defaultCurrency: z.string().length(3).default('USD'),
});

export function validatePkfareConfig(config: unknown): PkfareConfig {
  return validateConfig(pkfareConfigSchema, config, 'PKFARE');
}

export function getBaseUrl(environment: PkfareConfig['environment']): string {
  return environment === 'prod' ? PKFARE_PROD_BASE_URL : PKFARE_SANDBOX_BASE_URL;
}
