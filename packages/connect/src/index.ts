/**
 * @otaip/connect — Universal supplier adapter framework for travel booking APIs.
 *
 * Re-exports the ConnectAdapter interface, base utilities, supplier registry,
 * TripPro adapter, and stub channel/pipeline modules.
 */

// Standard interface types
export type {
  SearchFlightsInput,
  PassengerCount,
  CabinClass,
  CreateBookingInput,
  PassengerDetail,
  ContactInfo,
  FlightOffer,
  FlightSegment,
  FareBreakdown,
  MoneyAmount,
  PricedItinerary,
  FareRules,
  BookingResult,
  BookingStatus,
  BookingStatusResult,
  ConnectAdapter,
} from './types.js';

// Base adapter utilities
export { BaseAdapter, ConnectError } from './base-adapter.js';
export type { RetryConfig, BaseAdapterResilienceConfig } from './base-adapter.js';

// Operation classification + ledger-backed mutations (DoD 1/2)
export { classifyAdapterOperation, isUnsafeAdapterOperation } from './operation-class.js';
export type { AdapterOperationClass, AdapterOperationName } from './operation-class.js';
export { MutationExecutor } from './mutation-executor.js';
export type { MutationExecutorConfig, MutationOutcome } from './mutation-executor.js';
export { GuardedConnectAdapter, guardAdapter } from './guarded-adapter.js';
export type { GuardedConnectAdapterOptions } from './guarded-adapter.js';
export {
  BaseVerticalGuard,
  guardVerticalMutation,
  requireIdempotencyKey,
  unwrapMutationOutcome,
} from './vertical-guard.js';
export type { BaseVerticalGuardOptions, GuardVerticalMutationParams } from './vertical-guard.js';
export {
  VERTICAL_APPROVAL_OPERATION_KEY,
  VerticalApprovalError,
  createApprovedVerticalOperations,
  executeApprovedVerticalMutation,
  verticalMutationApprovalInput,
} from './vertical-approval.js';
export type {
  ApprovedVerticalAdapters,
  ApprovedVerticalOperations,
  VerticalApprovalGateConfig,
  VerticalApprovalOperation,
} from './vertical-approval.js';
export { executeReversal, UnsupportedReversalError } from './reversal-saga.js';
export type {
  ReversalKind,
  ReversalRequest,
  ReversalResult,
  ReversalCapabilities,
} from './reversal-saga.js';

// Config utilities
export { validateConfig, baseAdapterConfigSchema } from './config.js';
export type { BaseAdapterConfig } from './config.js';

// Supplier registry (createAdapter returns GuardedConnectAdapter by default)
export { registerSupplier, createAdapter, listSuppliers } from './suppliers/index.js';
export type { CreateAdapterOptions } from './suppliers/index.js';

/**
 * @deprecated Prefer `createAdapter('trippro', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { TripProAdapter } from './suppliers/trippro/index.js';
export type { TripProConfig } from './suppliers/trippro/config.js';

/**
 * @deprecated Prefer `createAdapter('sabre', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { SabreAdapter } from './suppliers/sabre/index.js';
export type { SabreConfig } from './suppliers/sabre/config.js';

/**
 * @deprecated Prefer `createAdapter('navitaire', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { NavitaireAdapter } from './suppliers/navitaire/index.js';
export { NavitaireOrderOperations } from './suppliers/navitaire/order-operations.js';
export type { NavitaireConfig } from './suppliers/navitaire/config.js';

/**
 * @deprecated Prefer `createAdapter('amadeus', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { AmadeusAdapter } from './suppliers/amadeus/index.js';
export type { AmadeusConfig } from './suppliers/amadeus/config.js';

/**
 * @deprecated Prefer `createAdapter('travelport', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { TravelportAdapter } from './suppliers/travelport/index.js';
export type { TravelportConfig } from './suppliers/travelport/config.js';

/**
 * @deprecated Prefer `createAdapter('verteil', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { VerteilAdapter } from './suppliers/verteil/index.js';
export { VerteilOrderOperations } from './suppliers/verteil/order-operations.js';
export type { VerteilConfig } from './suppliers/verteil/config.js';

/**
 * @deprecated Prefer `createAdapter('accelya', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { AccelyaAdapter } from './suppliers/accelya/index.js';
export { AccelyaOrderOperations } from './suppliers/accelya/order-operations.js';
export type { AccelyaConfig } from './suppliers/accelya/config.js';

/**
 * @deprecated Prefer `createAdapter('airgateway', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { AirGatewayAdapter } from './suppliers/airgateway/index.js';
export { AirGatewayOrderOperations } from './suppliers/airgateway/order-operations.js';
export type { AirGatewayConfig } from './suppliers/airgateway/config.js';

/**
 * @deprecated Prefer `createAdapter('mystifly', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { MystiflyAdapter } from './suppliers/mystifly/index.js';
export type { MystiflyConfig } from './suppliers/mystifly/config.js';

/**
 * @deprecated Prefer `createAdapter('pkfare', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { PkfareAdapter, signPkfareRequest } from './suppliers/pkfare/index.js';
export type { PkfareConfig } from './suppliers/pkfare/config.js';

/**
 * @deprecated Prefer `createAdapter('kyte', config)` for application code.
 * Raw class is for unit tests; live unsafe mutations require createAdapter/guardAdapter.
 */
export { KyteAdapter } from './suppliers/kyte/index.js';
export { KyteOrderOperations } from './suppliers/kyte/order-operations.js';
export type { KyteConfig } from './suppliers/kyte/config.js';

// Channel generators
export { generateOpenAPISpec } from './channels/chatgpt/openapi-generator.js';
export type { OpenAPIGeneratorConfig } from './channels/chatgpt/openapi-generator.js';
export { generateGptInstructions } from './channels/chatgpt/gpt-instructions.js';
export type { GptInstructionsConfig } from './channels/chatgpt/gpt-instructions.js';
export {
  generateMcpServer,
  mcpMutationApprovalInput,
  MCP_APPROVAL_TOOL_KEY,
} from './channels/claude/mcp-server.js';
export type { McpServerConfig } from './channels/claude/mcp-server.js';
export { generateMcpTools } from './channels/claude/tool-generator.js';
export type { McpToolDefinition } from './channels/claude/tool-generator.js';

// White-label config
export type { WhiteLabelConfig } from './types.js';

// HAIP PMS adapter
export { HaipAdapter } from './suppliers/haip/index.js';
export type { HaipConfig } from './suppliers/haip/config.js';
export type {
  HaipSearchParams,
  HaipBookingParams,
  HaipModifyParams,
  HaipHotelResult,
  HaipBookingResult,
  HaipVerificationResult,
  HaipModificationResult,
  HaipCancellationResult,
} from './suppliers/haip/index.js';

// Booking pipeline saga + PCI-safe PSP bridge
export { BookingPipeline } from './pipeline/booking-flow.js';
export type {
  BookingPipelineConfig,
  BookingPipelineExecutionOptions,
  BookingPipelineSagaResult,
  BookingPipelineStep,
  CompensationActionRecord,
} from './pipeline/booking-flow.js';
export { PaymentHandoff } from './pipeline/payment-handoff.js';
export type { PaymentHandoffConfig, PaymentHandoffResult } from './pipeline/payment-handoff.js';
export {
  MockPaymentProviderAdapter,
  PciPayloadViolationError,
  assertTokenOnlyPayload,
  signPaymentWebhook,
} from './pipeline/payment-provider.js';
export type {
  MockPaymentProviderOptions,
  PaymentAuthorizeRequest,
  PaymentCaptureRequest,
  PaymentLinkResult,
  PaymentProviderAdapter,
  PaymentRefundRequest,
  PaymentToken,
  PaymentTransactionResult,
  PaymentTransactionStatus,
  PaymentVoidRequest,
  PaymentWebhookEvent,
  PaymentWebhookVerificationInput,
  PaymentWebhookVerificationResult,
} from './pipeline/payment-provider.js';
export {
  ADYEN_CHECKOUT_VERSION,
  ADYEN_TEST_BASE_URL,
  AdyenPaymentProvider,
  CHECKOUT_SPEC_VERSION,
  CheckoutComPaymentProvider,
  STRIPE_API_BASE_URL,
  STRIPE_SPEC_VERSION,
  StripePaymentProvider,
  WEX_DEFAULT_BASE_URL,
  WEX_DEFAULT_OKTA_TOKEN_URL,
  WEX_SPEC_VERSION,
  WexTokenManager,
  WexVccPaymentProvider,
  buildAdyenSigningString,
  computeAdyenHmacSignature,
  fromMinorUnits,
  getCurrencyExponent,
  signCheckoutWebhook,
  signStripeWebhook,
  stripTrailingSlashes,
  toMinorUnits,
  verifyAdyenWebhookSignature,
  verifyCheckoutWebhookSignature,
  verifyStripeWebhookSignature,
  verifyWexWebhookSignature,
} from './payments/index.js';
export type {
  AdyenConfig,
  CheckoutComConfig,
  StripeConfig,
  WexVccConfig,
} from './payments/index.js';

// Channel capability registry (Step 3a).
// Type definitions live in @otaip/core — re-export for convenience.
export { CapabilityRegistry } from './capability-registry.js';
export type {
  ChannelCapability,
  ChannelFunction,
  ChannelType,
  ResolvedCapability,
} from '@otaip/core';
export { amadeusCapabilities } from './suppliers/amadeus/capabilities.js';
export { sabreCapabilities } from './suppliers/sabre/capabilities.js';
export { travelportCapabilities } from './suppliers/travelport/capabilities.js';
export { verteilCapabilities } from './suppliers/verteil/capabilities.js';
export { accelyaCapabilities } from './suppliers/accelya/capabilities.js';
export { airGatewayCapabilities } from './suppliers/airgateway/capabilities.js';
export { mystiflyCapabilities } from './suppliers/mystifly/capabilities.js';
export { pkfareCapabilities } from './suppliers/pkfare/capabilities.js';
export { kyteCapabilities } from './suppliers/kyte/capabilities.js';
export { navitaireCapabilities } from './suppliers/navitaire/capabilities.js';
export { tripproCapabilities } from './suppliers/trippro/capabilities.js';
export { haipCapabilities } from './suppliers/haip/capabilities.js';

// OTAIP TCK (Technology Compatibility Kit) for supplier adapter conformance
export {
  VCR_REDACTED,
  createVcrFetch,
  runActivityAdapterTck,
  runAdapterTck,
  runCarAdapterTck,
  runCruiseAdapterTck,
  runEventTicketingAdapterTck,
  runInsuranceAdapterTck,
  runLodgingAdapterTck,
  runPaymentProviderTck,
  runRailAdapterTck,
  runTransferAdapterTck,
  sanitizeBody,
  sanitizeHeaders,
  sanitizeVcrFixture,
  sanitizeXml,
} from './tck/index.js';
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
  VcrFetchController,
  VcrFetchOptions,
  VcrFixture,
  VcrHttpMethod,
  VcrInteraction,
  VcrRecordedCall,
  VcrRequestMatcher,
  VcrResponse,
  VerticalTckBaseConfig,
} from './tck/index.js';
