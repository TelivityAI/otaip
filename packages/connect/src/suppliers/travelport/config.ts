/**
 * Travelport+ REST adapter configuration with Zod validation.
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const TRAVELPORT_PREPROD_BASE_URL = 'https://api.pp.travelport.com/11';
export const TRAVELPORT_PROD_BASE_URL = 'https://api.travelport.com/11';
export const TRAVELPORT_PREPROD_AUTH_URL = 'https://oauth.pp.travelport.com/oauth/oauth20/token';
export const TRAVELPORT_PROD_AUTH_URL = 'https://oauth.travelport.com/oauth/oauth20/token';

export interface TravelportConfig {
  environment: 'preprod' | 'prod';
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
  accessGroup: string;
  defaultCurrency: string;
}

export const travelportConfigSchema = z.object({
  environment: z.enum(['preprod', 'prod']).default('preprod'),
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  username: z.string().min(1),
  password: z.string().min(1),
  accessGroup: z.string().min(1),
  defaultCurrency: z.string().length(3).default('USD'),
});

export function validateTravelportConfig(config: unknown): TravelportConfig {
  return validateConfig(travelportConfigSchema, config, 'Travelport');
}

export function getBaseUrl(environment: TravelportConfig['environment']): string {
  return environment === 'prod' ? TRAVELPORT_PROD_BASE_URL : TRAVELPORT_PREPROD_BASE_URL;
}

export function getAuthUrl(environment: TravelportConfig['environment']): string {
  return environment === 'prod' ? TRAVELPORT_PROD_AUTH_URL : TRAVELPORT_PREPROD_AUTH_URL;
}
