/**
 * Mystifly OnePoint REST API v1 adapter configuration with Zod validation.
 *
 * Verified live specifications:
 *   - REST OpenAPI 3.0.1: https://restapidemo.myfarebox.com/api/docs/v1/swagger.json
 *     (OnePointRestAPI v1, 62 paths)
 *   - Response complexType cross-reference (SOAP WSDL):
 *     https://onepointdemo.myfarebox.com/V2/OnePoint.svc?singleWsdl
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const MYSTIFLY_SPEC_URL = 'https://restapidemo.myfarebox.com/api/docs/v1/swagger.json';
export const MYSTIFLY_WSDL_URL = 'https://onepointdemo.myfarebox.com/V2/OnePoint.svc?singleWsdl';
export const MYSTIFLY_SPEC_VERSION = 'v1';

export const MYSTIFLY_DEMO_BASE_URL = 'https://restapidemo.myfarebox.com';
export const MYSTIFLY_PROD_BASE_URL = 'https://restapi.myfarebox.com';

export interface MystiflyConfig {
  environment: 'demo' | 'prod';
  /** Mystifly AccountNumber (MCN). */
  accountNumber: string;
  /** Mystifly API username. */
  userName: string;
  /** Mystifly API password. */
  password: string;
  /** WCF `Target` enum (`Development` | `Test` | `Production`). */
  target: 'Development' | 'Test' | 'Production';
  /** Optional base URL override (required if tenant uses a dedicated host). */
  baseUrl?: string;
  defaultCurrency: string;
  /** Default country dialing code for TravelerInfo (e.g. "1"). */
  defaultCountryCode: string;
  /** Default area code for TravelerInfo (e.g. "555"). */
  defaultAreaCode: string;
  /** Session cache TTL in ms (default 15 minutes; Mystifly sessions expire after inactivity). */
  sessionTtlMs: number;
}

export const mystiflyConfigSchema = z.object({
  environment: z.enum(['demo', 'prod']).default('demo'),
  accountNumber: z.string().min(1),
  userName: z.string().min(1),
  password: z.string().min(1),
  target: z.enum(['Development', 'Test', 'Production']).default('Test'),
  baseUrl: z.string().url().optional(),
  defaultCurrency: z.string().length(3).default('USD'),
  defaultCountryCode: z.string().min(1).default('1'),
  defaultAreaCode: z.string().min(1).default('000'),
  sessionTtlMs: z.number().int().positive().default(15 * 60 * 1_000),
});

export function validateMystiflyConfig(config: unknown): MystiflyConfig {
  return validateConfig(mystiflyConfigSchema, config, 'Mystifly');
}

function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function getMystiflyBaseUrl(config: MystiflyConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod' ? MYSTIFLY_PROD_BASE_URL : MYSTIFLY_DEMO_BASE_URL;
}
