/**
 * Checkout.com PaymentProviderAdapter configuration.
 *
 * Verified live specification:
 *   - OpenAPI 3.0.1 (`v1.0.0`): https://api-reference.checkout.com/v1/swagger.json
 *   - Sandbox base URL: https://{subdomain}.api.sandbox.checkout.com
 *   - Production base URL: https://{subdomain}.api.checkout.com
 *   - Auth: `Authorization: Bearer {secretKey}` (or OAuth2 Bearer access token)
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';
import { stripTrailingSlashes } from '../shared.js';

export const CHECKOUT_SPEC_VERSION = 'v1.0.0';

export interface CheckoutComConfig {
  environment: 'sandbox' | 'prod';
  /** Secret API key (`sk_sbox_...` / `sk_...`) or OAuth2 Bearer access token. */
  secretKey: string;
  /**
   * Unique 8-character tenant subdomain prefix from Checkout.com Dashboard.
   * Required unless `baseUrl` is explicitly provided.
   */
  subdomain?: string;
  /** Optional full base URL override. */
  baseUrl?: string;
  /** Optional `processing_channel_id` required for some multi-channel merchants. */
  processingChannelId?: string;
  /** Default ISO 3166-1 alpha-2 billing country used on `POST /payment-links` (OAS required `billing`). */
  defaultBillingCountry?: string;
  /** Optional request timeout in milliseconds (defaults to 30000). */
  timeoutMs?: number;
}

export const checkoutComConfigSchema = z
  .object({
    environment: z.enum(['sandbox', 'prod']).default('sandbox'),
    secretKey: z.string().min(1),
    subdomain: z.string().min(1).optional(),
    baseUrl: z.string().url().optional(),
    processingChannelId: z.string().min(1).optional(),
    defaultBillingCountry: z.string().length(2).default('US'),
    timeoutMs: z.number().int().positive().default(30_000),
  })
  .refine((cfg) => Boolean(cfg.baseUrl || cfg.subdomain), {
    message: 'Either subdomain or baseUrl is required for Checkout.com',
    path: ['subdomain'],
  });

export function validateCheckoutComConfig(config: unknown): CheckoutComConfig {
  return validateConfig(checkoutComConfigSchema, config, 'Checkout.com');
}

export function getCheckoutComBaseUrl(config: CheckoutComConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  const host = config.environment === 'prod' ? 'api.checkout.com' : 'api.sandbox.checkout.com';
  return `https://${config.subdomain}.${host}`;
}
