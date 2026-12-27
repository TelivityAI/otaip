/**
 * OTAIP TCK (Technology Compatibility Kit) — public barrel.
 */

export { runAdapterTck } from './conformance-suite.js';
export {
  VCR_REDACTED,
  createVcrFetch,
  sanitizeBody,
  sanitizeHeaders,
  sanitizeVcrFixture,
} from './vcr.js';
export type { VcrFetchController, VcrFetchOptions } from './vcr.js';
export type {
  AdapterTckConfig,
  TckCheckName,
  TckCheckResult,
  TckReport,
  VcrFixture,
  VcrHttpMethod,
  VcrInteraction,
  VcrRecordedCall,
  VcrRequestMatcher,
  VcrResponse,
} from './types.js';
