/**
 * Adyen Checkout API v72 PaymentProviderAdapter configuration.
 *
 * Verified live specification:
 *   - OpenAPI 3.1.0 (`Adyen/adyen-openapi`): yaml/CheckoutService-v72.yaml
 *   - Test base URL: https://checkout-test.adyen.com/v72
 *   - Live base URL: https://{prefix}-checkout-live.adyenpayments.com/checkout/v72
 *   - Auth: `X-API-Key` header
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';
import { stripTrailingSlashes } from '../shared.js';

export const ADYEN_TEST_BASE_URL = 'https://checkout-test.adyen.com/v72';
export const ADYEN_CHECKOUT_VERSION = 'v72';

export interface AdyenConfig {
  environment: 'test' | 'live';
  /** Adyen API key sent in the `X-API-Key` header. */
  apiKey: string;
  /** Adyen merchant account identifier (required on Checkout v72 requests). */
  merchantAccount: string;
  /**
   * Required when `environment === 'live'` (unless `baseUrl` is specified).
   * Unique prefix from Adyen Customer Area (Developers -> API URLs -> Prefix).
   */
  liveEndpointUrlPrefix?: string;
  /** Optional full base URL override. */
  baseUrl?: string;
  /** Required return URL passed to `POST /payments` (Checkout v72 `PaymentRequest.returnUrl`). */
  returnUrl: string;
  /** Optional request timeout in milliseconds (defaults to 30000). */
  timeoutMs?: number;
  /** Optional `captureDelayHours` override for `POST /payments`. */
  captureDelayHours?: number;
}

export const adyenConfigSchema = z
  .object({
    environment: z.enum(['test', 'live']).default('test'),
    apiKey: z.string().min(1),
    merchantAccount: z.string().min(1),
    liveEndpointUrlPrefix: z.string().min(1).optional(),
    baseUrl: z.string().url().optional(),
    returnUrl: z.string().url().default('https://return.example.invalid/adyen'),
    timeoutMs: z.number().int().positive().default(30_000),
    captureDelayHours: z.number().int().nonnegative().optional(),
  })
  .refine(
    (cfg) => cfg.environment !== 'live' || Boolean(cfg.liveEndpointUrlPrefix || cfg.baseUrl),
    {
      message: 'liveEndpointUrlPrefix or baseUrl is required when environment is live',
      path: ['liveEndpointUrlPrefix'],
    },
  );

export function validateAdyenConfig(config: unknown): AdyenConfig {
  return validateConfig(adyenConfigSchema, config, 'Adyen');
}

export function getAdyenBaseUrl(config: AdyenConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  if (config.environment === 'live' && config.liveEndpointUrlPrefix) {
    return `https://${config.liveEndpointUrlPrefix}-checkout-live.adyenpayments.com/checkout/${ADYEN_CHECKOUT_VERSION}`;
  }
  return ADYEN_TEST_BASE_URL;
}
