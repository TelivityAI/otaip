/**
 * OTAIP TCK (Technology Compatibility Kit) — public barrel.
 */

export { runAdapterTck } from './conformance-suite.js';
export {
  runActivityAdapterTck,
  runCarAdapterTck,
  runCruiseAdapterTck,
  runEventTicketingAdapterTck,
  runInsuranceAdapterTck,
  runLodgingAdapterTck,
  runPaymentProviderTck,
  runRailAdapterTck,
  runTransferAdapterTck,
} from './vertical-suites.js';
export {
  VCR_REDACTED,
  createVcrFetch,
  sanitizeBody,
  sanitizeHeaders,
  sanitizeVcrFixture,
  sanitizeXml,
} from './vcr.js';
export type { VcrFetchController, VcrFetchOptions } from './vcr.js';
export type {
  ActivityAdapterTckConfig,
  AdapterTckConfig,
  CarAdapterTckConfig,
  CruiseAdapterTckConfig,
  EventTicketingAdapterTckConfig,
  InsuranceAdapterTckConfig,
  LodgingAdapterTckConfig,
  PaymentProviderTckConfig,
  PaymentWebhookTckFixture,
  RailAdapterTckConfig,
  TckCheckName,
  TckCheckResult,
  TckReport,
  TransferAdapterTckConfig,
  VcrFixture,
  VcrHttpMethod,
  VcrInteraction,
  VcrRecordedCall,
  VcrRequestMatcher,
  VcrResponse,
  VerticalTckBaseConfig,
} from './types.js';
