/**
 * PKFARE Flight Buyer API adapter configuration with Zod validation.
 *
 * Verified live specifications (Apifox OpenAPI 3.0.1 YAML docs):
 *   - Site index: https://apifox.pkfare.com/apidoc/docs-site/345083/llms.txt
 *   - Signature V2 (PK2-HMAC-SHA256): .../doc-338259.md
 *   - Shopping V10: .../api-3470827.md (`POST /json/shoppingV10`)
 *   - PrecisePricing V12: .../api-3470820.md (`POST /json/precisePricing_V12`)
 *   - PreciseBooking V8: .../api-3470821.md (`POST /json/preciseBooking_V8`)
 *   - OrderDetail V14: .../api-3470824.md (`POST /json/orderDetail/V14`)
 *   - Ticketing: .../api-3469929.md (`POST /json/ticketing`)
 *   - CancelOrder: .../api-3469930.md (`POST /json/cancel`)
 *   - WalletBalance: .../api-3470854.md (`POST /json/walletBalance`)
 */

import { z } from 'zod';
import { validateConfig } from '../../config.js';

export const PKFARE_DOCS_INDEX_URL =
  'https://apifox.pkfare.com/apidoc/docs-site/345083/llms.txt';
export const PKFARE_SIGNATURE_V2_DOC_URL =
  'https://apifox.pkfare.com/apidoc/docs-site/345083/doc-338259.md';

export const PKFARE_DEFAULT_BASE_URL = 'https://api.pkfare.com';

export interface PkfareConfig {
  /** Base URL (scheme + host only, no path — per Signature V2 spec). */
  baseUrl: string;
  /** PKFARE Partner ID (`X-PK-Partner-Id`). */
  partnerId: string;
  /** PKFARE Signature V2 Key ID (`X-PK-Key-Id`, e.g. `k_20261113_ab12cd34`). */
  keyId: string;
  /**
   * PKFARE Signature V2 secret (Base64 string). Decoded to raw bytes and used
   * as the HMAC-SHA256 key. Never log or commit real secrets.
   */
  secret: string;
  defaultCurrency: string;
  /** Default country dialing code for booking contact (e.g. "1"). */
  defaultTelCode: string;
}

export const pkfareConfigSchema = z.object({
  baseUrl: z.string().url().default(PKFARE_DEFAULT_BASE_URL),
  partnerId: z.string().min(1),
  keyId: z.string().min(1),
  secret: z.string().min(1),
  defaultCurrency: z.string().length(3).default('USD'),
  defaultTelCode: z.string().min(1).default('1'),
});

export function validatePkfareConfig(config: unknown): PkfareConfig {
  return validateConfig(pkfareConfigSchema, config, 'PKFARE');
}

function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function getPkfareBaseUrl(config: PkfareConfig): string {
  return stripTrailingSlashes(config.baseUrl);
}
