/**
 * Ventrata OCTO ActivityAdapter implementation.
 *
 * Composes `@otaip/adapter-octo` (`OctoAdapter`) with Ventrata's required
 * `Octo-Capabilities` header, `Octo-Env: test|live` toggle, optional
 * `Ventrata-Partner-Key`, and `https://api.ventrata.com/octo` default base URL.
 */

import { OctoAdapter, type OctoConfig } from '@otaip/adapter-octo';
import {
  VENTRATA_PROD_BASE_URL,
  validateVentrataConfig,
  type VentrataConfig,
} from './config.js';

export const VENTRATA_SUPPLIER_ID = 'ventrata';

function toOctoConfig(config: VentrataConfig): OctoConfig {
  const validated = validateVentrataConfig(config);
  const extraHeaders: Record<string, string> = {};
  if (validated.partnerKey) {
    extraHeaders['Ventrata-Partner-Key'] = validated.partnerKey;
  }
  return {
    baseUrl: validated.baseUrl ?? VENTRATA_PROD_BASE_URL,
    apiKey: validated.apiKey,
    ...(validated.capabilities !== undefined ? { capabilities: validated.capabilities } : {}),
    ...(validated.acceptLanguage !== undefined
      ? { acceptLanguage: validated.acceptLanguage }
      : {}),
    ...(validated.octoEnv !== undefined ? { octoEnv: validated.octoEnv } : {}),
    ...(validated.defaultCurrency !== undefined
      ? { defaultCurrency: validated.defaultCurrency }
      : {}),
    ...(Object.keys(extraHeaders).length > 0 ? { extraHeaders } : {}),
    ...(validated.liveMode !== undefined ? { liveMode: validated.liveMode } : {}),
    ...(validated.expirationMinutes !== undefined
      ? { expirationMinutes: validated.expirationMinutes }
      : {}),
    supplierId: VENTRATA_SUPPLIER_ID,
    supplierName: 'Ventrata',
  };
}

export class VentrataAdapter extends OctoAdapter {
  constructor(config: VentrataConfig) {
    super(toOctoConfig(config));
  }
}

export {
  VENTRATA_DEFAULT_CAPABILITIES,
  VENTRATA_PROD_BASE_URL,
  VENTRATA_SPEC_URL,
  validateVentrataConfig,
} from './config.js';
export type { VentrataConfig } from './config.js';
export { ventrataCapabilities } from './capabilities.js';
export {
  OctoApiError,
  buildOctoHeaders,
  decodeOctoModalityCode,
  encodeOctoModalityCode,
  stripTrailingSlashes,
} from '@otaip/adapter-octo';
export type * from '@otaip/adapter-octo';
