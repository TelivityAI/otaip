/**
 * Mews Connector API adapter configuration.
 *
 * Verified live specification:
 *   - OpenAPI 3.0.4 (`v1`): https://api.mews.com/swagger/connector/swagger.yaml
 *   - Demo base URL: https://api.mews-demo.com
 *   - Production base URL: https://api.mews.com
 *   - Auth: JSON body triple `{ ClientToken, AccessToken, Client }`
 */

import { z } from 'zod';
import { AgentInputValidationError } from '@otaip/core';

export const MEWS_DEMO_BASE_URL = 'https://api.mews-demo.com';
export const MEWS_PROD_BASE_URL = 'https://api.mews.com';
export const MEWS_SPEC_VERSION = 'v1';

export interface MewsConfig {
  environment: 'demo' | 'prod';
  /** Mews Connector API `ClientToken` sent in the JSON body. */
  clientToken: string;
  /** Mews Connector API `AccessToken` sent in the JSON body. */
  accessToken: string;
  /** Application identifier (`Client`) sent in the JSON body. */
  client: string;
  /** Default bookable stay `ServiceId` UUID for search/price/book operations. */
  serviceId: string;
  /** Optional `EnterpriseId` UUID for portfolio accounts. */
  enterpriseId?: string;
  /** Optional default adult `AgeCategoryId` UUID (used in `PersonCounts`). */
  adultAgeCategoryId?: string;
  /** Optional base URL override. */
  baseUrl?: string;
  /** Optional request timeout in milliseconds (defaults to 30000). */
  timeoutMs?: number;
}

export const mewsConfigSchema = z.object({
  environment: z.enum(['demo', 'prod']).default('demo'),
  clientToken: z.string().min(1),
  accessToken: z.string().min(1),
  client: z.string().min(1).default('OTAIP/0.7.4'),
  serviceId: z.string().min(1),
  enterpriseId: z.string().min(1).optional(),
  adultAgeCategoryId: z.string().min(1).optional(),
  baseUrl: z.string().url().optional(),
  timeoutMs: z.number().int().positive().default(30_000),
});

export function validateMewsConfig(config: unknown): MewsConfig {
  const parsed = mewsConfigSchema.safeParse(config);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.') || 'config';
    const reason = first?.message ?? 'Invalid Mews configuration';
    throw new AgentInputValidationError('mews', field, reason);
  }
  return parsed.data;
}

/** Strip trailing `/` characters in linear time (avoids regex backtracking). */
export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function getMewsBaseUrl(config: MewsConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'prod' ? MEWS_PROD_BASE_URL : MEWS_DEMO_BASE_URL;
}
