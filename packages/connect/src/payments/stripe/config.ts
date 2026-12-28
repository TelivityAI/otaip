/**
 * Stripe PaymentProviderAdapter configuration.
 *
 * Verified live specification:
 *   - OpenAPI 3.0 (`stripe/openapi`): https://github.com/stripe/openapi (`spec3.json`, `2026-09-30.endive`)
 *   - Auth: HTTP Bearer (`sk_test_*`, `sk_live_*`, `rk_test_*`, `rk_live_*`)
 *   - Base URL: https://api.stripe.com
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';
import { stripTrailingSlashes } from '../shared.js';

export const STRIPE_API_BASE_URL = 'https://api.stripe.com';
export const STRIPE_SPEC_VERSION = '2026-09-30.endive';

export interface StripeConfig {
  /** Stripe secret or restricted API key (`sk_test_*`, `sk_live_*`, `rk_*`). */
  apiKey: string;
  /** Optional API base URL override (defaults to `https://api.stripe.com`). */
  baseUrl?: string;
  /** Optional `Stripe-Version` header override. */
  apiVersion?: string;
  /** Optional request timeout in milliseconds (defaults to 30000). */
  timeoutMs?: number;
  /** Optional return URL passed on PaymentIntent confirmation when redirects are enabled. */
  returnUrl?: string;
  /** Optional default webhook tolerance window in seconds (defaults to 300 when verifying timestamps). */
  webhookToleranceSeconds?: number;
}

export const stripeConfigSchema = z.object({
  apiKey: z.string().min(1),
  baseUrl: z.string().url().optional(),
  apiVersion: z.string().min(1).optional(),
  timeoutMs: z.number().int().positive().default(30_000),
  returnUrl: z.string().url().optional(),
  webhookToleranceSeconds: z.number().int().positive().default(300),
});

export function validateStripeConfig(config: unknown): StripeConfig {
  return validateConfig(stripeConfigSchema, config, 'Stripe');
}

export function getStripeBaseUrl(config: StripeConfig): string {
  return config.baseUrl ? stripTrailingSlashes(config.baseUrl) : STRIPE_API_BASE_URL;
}
