/**
 * Kyte API v3 adapter configuration with Zod validation.
 *
 * Verified live specification:
 *   - Docs portal (embedded OAS 3.0.3): https://docs.gokyte.com/v3/index.html
 *   - API version: 3.1.28 (25 paths under `/api/v3/*`)
 *   - AI reference guides: https://docs.gokyte.com/v3/samples/ai-reference.zip
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const KYTE_DOCS_URL = 'https://docs.gokyte.com/v3/index.html';
export const KYTE_SPEC_VERSION = '3.1.28';

export const KYTE_SANDBOX_BASE_URL = 'https://api.sandbox.gokyte.com';

export interface KyteConfig {
  environment: 'sandbox' | 'prod';
  /** Kyte API key sent via the `x-api-key` header. */
  apiKey: string;
  /**
   * Base URL override. Required when `environment === 'prod'` because Kyte
   * provides tenant-specific live endpoints alongside live API keys.
   */
  baseUrl?: string;
  /** Optional `x-transaction-id` UUID shared across calls in a flow. */
  transactionId?: string;
  defaultCurrency: string;
  /** Default country dialing code for passenger contact info (e.g. "+1"). */
  defaultCountryCode: string;
}

export const kyteConfigSchema = z
  .object({
    environment: z.enum(['sandbox', 'prod']).default('sandbox'),
    apiKey: z.string().min(1),
    baseUrl: z.string().url().optional(),
    transactionId: z.string().min(1).optional(),
    defaultCurrency: z.string().length(3).default('GBP'),
    defaultCountryCode: z.string().min(1).default('+44'),
  })
  .refine((cfg) => cfg.environment !== 'prod' || Boolean(cfg.baseUrl), {
    message: 'baseUrl is required when environment is prod (Kyte provisions tenant live URLs)',
    path: ['baseUrl'],
  });

export function validateKyteConfig(config: unknown): KyteConfig {
  return validateConfig(kyteConfigSchema, config, 'Kyte');
}

function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function getKyteBaseUrl(config: KyteConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return KYTE_SANDBOX_BASE_URL;
}
