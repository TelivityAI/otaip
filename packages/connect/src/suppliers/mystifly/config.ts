/**
 * Mystifly (MyFareBox) REST/JSON adapter configuration with Zod validation.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const MYSTIFLY_SANDBOX_BASE_URL = 'https://restapidemo.myfarebox.com/api';
export const MYSTIFLY_PROD_BASE_URL = 'https://restapi.myfarebox.com/api';

export interface MystiflyConfig {
  environment: 'sandbox' | 'prod';
  accountNumber: string;
  userName: string;
  password: string;
  defaultCurrency: string;
  target?: 'Test' | 'Production';
}

export const mystiflyConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  accountNumber: z.string().min(1),
  userName: z.string().min(1),
  password: z.string().min(1),
  defaultCurrency: z.string().length(3).default('USD'),
  target: z.enum(['Test', 'Production']).optional(),
});

export function validateMystiflyConfig(config: unknown): MystiflyConfig {
  return validateConfig(mystiflyConfigSchema, config, 'Mystifly');
}

export function getBaseUrl(environment: MystiflyConfig['environment']): string {
  return environment === 'prod' ? MYSTIFLY_PROD_BASE_URL : MYSTIFLY_SANDBOX_BASE_URL;
}
