/**
 * Bókun REST API v1 HMAC-SHA1 request signing helper.
 */

import { createHmac } from 'node:crypto';
import type { BokunConfig } from './config.js';

export function formatBokunUtcDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

export function signBokunRequest(
  secretKey: string,
  dateUtc: string,
  accessKey: string,
  method: string,
  pathWithQuery: string,
): string {
  const payload = `${dateUtc}${accessKey}${method.toUpperCase()}${pathWithQuery}`;
  return createHmac('sha1', secretKey).update(payload, 'utf8').digest('base64');
}

export function buildBokunHeaders(
  config: BokunConfig,
  method: string,
  pathWithQuery: string,
  includeContentType = false,
  now: Date = new Date(),
): Record<string, string> {
  const dateUtc = formatBokunUtcDate(now);
  const signature = signBokunRequest(
    config.secretKey,
    dateUtc,
    config.accessKey,
    method,
    pathWithQuery,
  );
  const headers: Record<string, string> = {
    'X-Bokun-Date': dateUtc,
    'X-Bokun-AccessKey': config.accessKey,
    'X-Bokun-Signature': signature,
    Accept: 'application/json',
  };
  if (includeContentType) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}
