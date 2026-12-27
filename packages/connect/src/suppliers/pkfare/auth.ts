/**
 * PKFARE request authentication helper.
 *
 * Uses HMAC-SHA256 signing headers over timestamp + canonical request payload
 * with partnerId/partnerKey injected via config.
 */

import { createHmac } from 'node:crypto';
import type { PkfareConfig } from './config.js';

// TODO: DOMAIN_QUESTION: [Other] Confirm exact PKFARE production authentication/signing scheme (partnerId/partnerKey signature algorithm and canonical payload format) before live deployment.
export function buildPkfareAuthHeaders(
  config: PkfareConfig,
  payload: string,
  timestamp: string = new Date().toISOString(),
): Record<string, string> {
  const signature = createHmac('sha256', config.partnerKey)
    .update(`${config.partnerId}:${timestamp}:${payload}`)
    .digest('hex');

  return {
    'X-Partner-Id': config.partnerId,
    'X-Timestamp': timestamp,
    'X-Signature': signature,
  };
}
