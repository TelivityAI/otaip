/**
 * Priceline Partner Network query-parameter authentication (`api_key` + `refid`).
 *
 * Security: callers must never log or interpolate the returned query string into error messages.
 */

import type { PricelineConfig } from './config.js';

export function appendPricelineAuthParams(
  params: URLSearchParams,
  config: PricelineConfig,
): URLSearchParams {
  params.set('api_key', config.apiKey);
  params.set('refid', config.refId);
  if (!params.has('format')) {
    params.set('format', 'json2');
  }
  return params;
}
