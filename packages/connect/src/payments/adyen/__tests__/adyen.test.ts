/**
 * AdyenPaymentProvider — unit tests & OTAIP PaymentProvider TCK conformance suite.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { runPaymentProviderTck } from '../../../tck/index.js';
import type { VcrFixture } from '../../../tck/index.js';
import {
  AdyenPaymentProvider,
  buildAdyenSigningString,
  computeAdyenHmacSignature,
  verifyAdyenWebhookSignature,
} from '../index.js';
import rawFixture from './fixtures/vcr.json' with { type: 'json' };

const fixture = rawFixture as unknown as VcrFixture;
const TEST_HMAC_KEY_HEX = '44782DEF547AAA06C910C43932B1EB0C71FC68D9D0C057550C48EC2ACF6BA056';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AdyenPaymentProvider — TCK', () => {
  it('passes runPaymentProviderTck with sanitized VCR fixture', async () => {
    const item = {
      pspReference: '9912345678901234',
      originalReference: '',
      merchantAccountCode: 'OTAIPTestMerchant',
      merchantReference: 'BK-TCK-1',
      amount: { currency: 'USD', value: 12500 },
      eventCode: 'CAPTURE',
      eventDate: '2026-12-27T00:00:00+00:00',
      success: 'true',
    };
    const sig = computeAdyenHmacSignature(item, TEST_HMAC_KEY_HEX)!;
    const payload = JSON.stringify({
      live: 'false',
      notificationItems: [
        {
          NotificationRequestItem: {
            ...item,
            additionalData: { hmacSignature: sig },
          },
        },
      ],
    });

    const report = await runPaymentProviderTck({
      providerId: 'adyen',
      createProvider: () =>
        new AdyenPaymentProvider({
          environment: 'test',
          apiKey: 'adyen-test-key',
          merchantAccount: 'OTAIPTestMerchant',
          returnUrl: 'https://return.example.invalid/adyen',
        }),
      fixture,
      mutationUrlPattern: /\/payments(\/[^/]+\/(captures|cancels|refunds))?$/,
      currency: 'USD',
      webhookSecret: TEST_HMAC_KEY_HEX,
      webhookFixture: {
        payload,
        signature: sig,
        secret: TEST_HMAC_KEY_HEX,
        tamperedSignature: 'aW52YWxpZC1zaWc=',
        tamperedPayload: JSON.stringify({
          live: 'false',
          notificationItems: [
            {
              NotificationRequestItem: {
                ...item,
                amount: { currency: 'USD', value: 12501 },
                additionalData: { hmacSignature: sig },
              },
            },
          ],
        }),
      },
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
  });
});

describe('AdyenPaymentProvider — wire & HMAC semantics', () => {
  it('escapes colons and backslashes in Adyen HMAC signing string', () => {
    const str = buildAdyenSigningString({
      pspReference: 'psp:1',
      originalReference: 'orig\\2',
      merchantAccountCode: 'MA',
      merchantReference: 'REF',
      amount: { value: 1000, currency: 'EUR' },
      eventCode: 'AUTHORISATION',
      success: 'true',
    });
    expect(str).toBe('psp\\:1:orig\\\\2:MA:REF:1000:EUR:AUTHORISATION:true');
  });

  it('rejects live environment without liveEndpointUrlPrefix or baseUrl', () => {
    expect(
      () =>
        new AdyenPaymentProvider({
          environment: 'live',
          apiKey: 'key',
          merchantAccount: 'MA',
        }),
    ).toThrow(/liveEndpointUrlPrefix/);
  });

  it('sends X-API-Key, Idempotency-Key, and Checkout v72 live prefix URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          pspReference: 'PSP_LIVE_1',
          resultCode: 'Authorised',
          amount: { currency: 'GBP', value: 25050 },
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new AdyenPaymentProvider({
      environment: 'live',
      apiKey: 'live-key',
      merchantAccount: 'OTAIP_LIVE',
      liveEndpointUrlPrefix: '12345abc',
      returnUrl: 'https://return.example.com/cb',
      captureDelayHours: 0,
    });
    const res = await psp.authorize({
      idempotencyKey: 'idemp-adyen-1',
      amount: { amount: '250.50', currency: 'GBP' },
      token: { tokenId: 'stored_tok_1' },
      bookingRef: 'BK-77',
    });

    expect(res.status).toBe('authorized');
    expect(res.amount).toEqual({ amount: '250.50', currency: 'GBP' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://12345abc-checkout-live.adyenpayments.com/checkout/v72/payments');
    const headers = init.headers as Record<string, string>;
    expect(headers['X-API-Key']).toBe('live-key');
    expect(headers['Idempotency-Key']).toBe('idemp-adyen-1');
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body['merchantAccount']).toBe('OTAIP_LIVE');
    expect(body['paymentMethod']).toEqual({
      type: 'scheme',
      storedPaymentMethodId: 'stored_tok_1',
    });
    expect(body['amount']).toEqual({ currency: 'GBP', value: 25050 });
  });

  it('rejects non-hex HMAC secrets cleanly', () => {
    const res = verifyAdyenWebhookSignature({
      payload: JSON.stringify({
        notificationItems: [
          {
            NotificationRequestItem: {
              pspReference: 'p1',
              merchantAccountCode: 'MA',
              eventCode: 'CAPTURE',
              success: 'true',
            },
          },
        ],
      }),
      signature: 'abc=',
      secret: 'not-hex',
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toContain('hex-encoded');
  });
});
