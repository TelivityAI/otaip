/**
 * Token-only PaymentProviderAdapter implementations (Wave A1 PSPs & B2B VCC).
 */

export {
  STRIPE_API_BASE_URL,
  STRIPE_SPEC_VERSION,
  StripePaymentProvider,
  signStripeWebhook,
  verifyStripeWebhookSignature,
} from './stripe/index.js';
export type { StripeConfig } from './stripe/config.js';

export {
  ADYEN_CHECKOUT_VERSION,
  ADYEN_TEST_BASE_URL,
  AdyenPaymentProvider,
  buildAdyenSigningString,
  computeAdyenHmacSignature,
  verifyAdyenWebhookSignature,
} from './adyen/index.js';
export type { AdyenConfig } from './adyen/config.js';

export {
  CHECKOUT_SPEC_VERSION,
  CheckoutComPaymentProvider,
  signCheckoutWebhook,
  verifyCheckoutWebhookSignature,
} from './checkout-com/index.js';
export type { CheckoutComConfig } from './checkout-com/config.js';

export {
  WEX_DEFAULT_BASE_URL,
  WEX_DEFAULT_OKTA_TOKEN_URL,
  WEX_SPEC_VERSION,
  WexTokenManager,
  WexVccPaymentProvider,
  verifyWexWebhookSignature,
} from './wex-vcc/index.js';
export type { WexVccConfig } from './wex-vcc/config.js';

export {
  fromMinorUnits,
  getCurrencyExponent,
  stripTrailingSlashes,
  toMinorUnits,
} from './shared.js';
