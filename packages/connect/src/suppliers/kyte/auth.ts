/**
 * Kyte API v3 header authentication builder.
 *
 * Security scheme from embedded OpenAPI 3.0.3 (`https://docs.gokyte.com/v3/index.html`):
 *   - `x-api-key`: required API key header
 *   - `x-request-id`: recommended UUID generated uniquely per request
 *   - `x-transaction-id`: optional UUID correlating a multi-step flow
 */

import { randomUUID } from 'node:crypto';
import type { KyteConfig } from './config.js';

export function buildKyteHeaders(
  config: KyteConfig,
  transactionId?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    'x-api-key': config.apiKey,
    'x-request-id': randomUUID(),
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const txId = transactionId ?? config.transactionId;
  if (txId) {
    headers['x-transaction-id'] = txId;
  }

  return headers;
}
