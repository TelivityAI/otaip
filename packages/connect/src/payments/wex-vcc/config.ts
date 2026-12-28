/**
 * WEX Virtual Payments (EnCompass REST API v1) configuration.
 *
 * Verified live specification:
 *   - Swagger 2.0: https://services.encompass-suite.com/api/swagger/docs/v1
 *   - Base URL: https://services.encompass-suite.com/api
 *   - OAuth 2.0 issuer (from Swagger securityDefinitions):
 *     https://cp-wex.okta.com/oauth2/ausc718h9qVT8xzSS357
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';
import { stripTrailingSlashes } from '../shared.js';

export const WEX_DEFAULT_BASE_URL = 'https://services.encompass-suite.com/api';
export const WEX_DEFAULT_OKTA_TOKEN_URL =
  'https://cp-wex.okta.com/oauth2/ausc718h9qVT8xzSS357/v1/token';
export const WEX_SPEC_VERSION = 'v1';

export interface WexVccConfig {
  /** Base URL override (defaults to `https://services.encompass-suite.com/api`). */
  baseUrl?: string;
  /** Okta OAuth 2.0 token endpoint URL. */
  tokenUrl?: string;
  /** Okta OAuth 2.0 client ID (`client_credentials` flow). */
  clientId?: string;
  /** Okta OAuth 2.0 client secret (`client_credentials` flow). */
  clientSecret?: string;
  /** Optional OAuth 2.0 scope string. */
  scope?: string;
  /** Optional pre-issued Bearer JWT (skips OAuth token exchange). */
  bearerToken?: string;
  /** Optional default WEX `card_account_id` for purchase logs. */
  cardAccountId?: string;
  /** Optional default WEX `pool_name` for purchase logs. */
  poolName?: string;
  /** Optional request timeout in milliseconds (defaults to 30000). */
  timeoutMs?: number;
}

export const wexVccConfigSchema = z
  .object({
    baseUrl: z.string().url().optional(),
    tokenUrl: z.string().url().optional(),
    clientId: z.string().min(1).optional(),
    clientSecret: z.string().min(1).optional(),
    scope: z.string().min(1).optional(),
    bearerToken: z.string().min(1).optional(),
    cardAccountId: z.string().min(1).optional(),
    poolName: z.string().min(1).optional(),
    timeoutMs: z.number().int().positive().default(30_000),
  })
  .refine((cfg) => Boolean(cfg.bearerToken || (cfg.clientId && cfg.clientSecret)), {
    message:
      'WEX VCC requires either bearerToken or both clientId and clientSecret for Okta OAuth2',
    path: ['clientId'],
  });

export function validateWexVccConfig(config: unknown): WexVccConfig {
  return validateConfig(wexVccConfigSchema, config, 'WEX VCC');
}

export function getWexBaseUrl(config: WexVccConfig): string {
  return config.baseUrl ? stripTrailingSlashes(config.baseUrl) : WEX_DEFAULT_BASE_URL;
}

export function getWexTokenUrl(config: WexVccConfig): string {
  return config.tokenUrl ?? WEX_DEFAULT_OKTA_TOKEN_URL;
}
