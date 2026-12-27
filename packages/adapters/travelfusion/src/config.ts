/**
 * Travelfusion Direct Connect XML over HTTPS configuration with Zod validation.
 */

import { validateConfig } from '@otaip/connect';
import { z } from 'zod';

export const TRAVELFUSION_SANDBOX_BASE_URL = 'https://api-sandbox.travelfusion.com/Xml';
export const TRAVELFUSION_PROD_BASE_URL = 'https://api.travelfusion.com/Xml';

export interface TravelfusionConfig {
  environment: 'sandbox' | 'prod';
  /** Travelfusion XML LoginId (never commit or log). */
  loginId: string;
  /** Optional override for custom proxy/sandbox endpoints. */
  baseUrl?: string;
  defaultCurrency: string;
  /** Optional supplier filter list (e.g. carrier supplier codes). */
  suppliers?: string[];
}

export const travelfusionConfigSchema = z.object({
  environment: z.enum(['sandbox', 'prod']).default('sandbox'),
  loginId: z.string().min(1),
  baseUrl: z.string().url().optional(),
  defaultCurrency: z.string().length(3).default('GBP'),
  suppliers: z.array(z.string().min(1)).optional(),
});

export function validateTravelfusionConfig(config: unknown): TravelfusionConfig {
  return validateConfig(travelfusionConfigSchema, config, 'Travelfusion');
}

export function getBaseUrl(config: TravelfusionConfig): string {
  if (config.baseUrl) return config.baseUrl;
  return config.environment === 'prod' ? TRAVELFUSION_PROD_BASE_URL : TRAVELFUSION_SANDBOX_BASE_URL;
}
