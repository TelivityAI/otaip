/**
 * AirGateway NDC JSON API v1.2 header authentication builder.
 *
 * Security definitions from https://api.airgateway.net/v1.2/swagger.json:
 *   - `Authorization`: API token issued by AirGateway (`type: apiKey`, `in: header`)
 *   - `Ag-Agency`: agency name belonging to the consumer (`type: apiKey`, `in: header`)
 *   - `Ag-Providers`: required per-request header selecting target provider(s)
 */

import type { AirGatewayConfig } from './config.js';

export interface AirGatewayHeaderOptions {
  /** Override `Ag-Providers` for this request. */
  providers?: string;
  /** Optional `AG-Search-Mode` header for `/AirShopping`. */
  searchMode?: string;
  /** Optional `Ag-OrderRetrieve-Mode` header for `/OrderRetrieve`. */
  orderRetrieveMode?: string;
  /** Include `Ag-Providers` (true for all flight/order endpoints; false for `/status`). */
  includeProviders?: boolean;
}

export function buildAirGatewayHeaders(
  config: AirGatewayConfig,
  options: AirGatewayHeaderOptions = {},
): Record<string, string> {
  const headers: Record<string, string> = {
    Authorization: config.apiKey,
    'Ag-Agency': config.agency,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  if (options.includeProviders !== false) {
    headers['Ag-Providers'] = options.providers ?? config.providers;
  }

  const searchMode = options.searchMode ?? config.searchMode;
  if (searchMode) {
    headers['AG-Search-Mode'] = searchMode;
  }

  if (config.requestTimeoutHeader) {
    headers['Ag-Request-Timeout'] = config.requestTimeoutHeader;
  }

  if (options.orderRetrieveMode) {
    headers['Ag-OrderRetrieve-Mode'] = options.orderRetrieveMode;
  }

  return headers;
}
