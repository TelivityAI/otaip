/**
 * StripePaymentProvider — unit tests & OTAIP PaymentProvider TCK conformance suite.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MoneyPathError } from '@otaip/core';
import { ConnectError } from '../../../base-adapter.js';
import { runPaymentProviderTck } from '../../../tck/index.js';
import type { VcrFixture } from '../../../tck/index.js';
import { fromMinorUnits, stripTrailingSlashes, toMinorUnits } from '../../shared.js';
import {
  StripePaymentProvider,
  signStripeWebhook,
  verifyStripeWebhookSignature,
} from '../index.js';
import rawFixture from './fixtures/vcr.json' with { type: 'json' };

const fixture = rawFixture as unknown as VcrFixture;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('StripePaymentProvider — TCK', () => {
  it('passes runPaymentProviderTck with sanitized VCR fixture', async () => {
    const webhookSecret = 'whsec_test_tck_secret';
    const webhookPayload = JSON.stringify({
      id: 'evt_tck_0001',
      object: 'event',
      type: 'payment_intent.succeeded',
      created: 1766793600,
      data: {
        object: {
          id: 'pi_tck_0001',
          metadata: { booking_ref: 'BK-TCK-1' },
        },
      },
    });
    const report = await runPaymentProviderTck({
      providerId: 'stripe',
      createProvider: () =>
        new StripePaymentProvider({
          apiKey: 'sk_test_placeholder',
        }),
      fixture,
      mutationUrlPattern: /\/v1\/(payment_intents|refunds)/,
      currency: 'USD',
      webhookSecret,
      webhookFixture: {
        payload: webhookPayload,
        signature: signStripeWebhook(webhookPayload, webhookSecret, 1766793600),
        secret: webhookSecret,
        tamperedSignature: 't=1766793600,v1=deadbeef',
      },
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
  });
});

describe('StripePaymentProvider — wire & helper semantics', () => {
  it('converts zero-, two-, and three-decimal amounts via decimal.js', () => {
    expect(toMinorUnits({ amount: '125.50', currency: 'USD' })).toBe(12550);
    expect(toMinorUnits({ amount: '1500', currency: 'JPY' })).toBe(1500);
    expect(toMinorUnits({ amount: '12.345', currency: 'KWD' })).toBe(12345);
    expect(fromMinorUnits(12550, 'usd')).toEqual({ amount: '125.50', currency: 'USD' });
    expect(fromMinorUnits(1500, 'jpy')).toEqual({ amount: '1500', currency: 'JPY' });
    expect(fromMinorUnits(12345, 'kwd')).toEqual({ amount: '12.345', currency: 'KWD' });
    expect(() => toMinorUnits({ amount: '10.123', currency: 'USD' })).toThrow(MoneyPathError);
    expect(stripTrailingSlashes('https://api.stripe.com///')).toBe('https://api.stripe.com');
  });

  it('sends form-encoded body, Bearer auth, and Idempotency-Key header on authorize', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'pi_123',
          amount: 4999,
          currency: 'eur',
          status: 'requires_capture',
          created: 1766793600,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new StripePaymentProvider({
      apiKey: 'sk_test_key',
      apiVersion: '2026-09-30.endive',
    });
    const res = await psp.authorize({
      idempotencyKey: 'idemp-stripe-1',
      amount: { amount: '49.99', currency: 'EUR' },
      token: { tokenId: 'pm_card_visa', customerRef: 'cus_123' },
      bookingRef: 'BK-123',
      description: 'Hotel booking',
    });

    expect(res.status).toBe('authorized');
    expect(res.transactionId).toBe('pi_123');
    expect(res.amount).toEqual({ amount: '49.99', currency: 'EUR' });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.stripe.com/v1/payment_intents');
    expect(init.method).toBe('POST');
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer sk_test_key');
    expect(headers['Idempotency-Key']).toBe('idemp-stripe-1');
    expect(headers['Stripe-Version']).toBe('2026-09-30.endive');
    expect(headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const body = new URLSearchParams(String(init.body));
    expect(body.get('amount')).toBe('4999');
    expect(body.get('currency')).toBe('eur');
    expect(body.get('payment_method')).toBe('pm_card_visa');
    expect(body.get('capture_method')).toBe('manual');
    expect(body.get('confirm')).toBe('true');
    expect(body.get('customer')).toBe('cus_123');
    expect(body.get('metadata[booking_ref]')).toBe('BK-123');
  });

  it('creates payment links and polls payment status', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'plink_1',
            url: 'https://buy.stripe.com/test_1',
            active: true,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'pi_1',
            amount: 2000,
            currency: 'usd',
            status: 'succeeded',
            created: 1766793600,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new StripePaymentProvider({ apiKey: 'sk_test_key' });
    const link = await psp.createPaymentLink('BK-1', { amount: '20.00', currency: 'USD' }, 'lk-1');
    expect(link).toEqual({
      paymentId: 'plink_1',
      paymentLink: 'https://buy.stripe.com/test_1',
      status: 'pending',
    });

    const status = await psp.getPaymentStatus('pi_1');
    expect(status.status).toBe('captured');
    expect(status.completedAt).toBeDefined();
  });

  it('surfaces non-retryable ConnectError on 402 card decline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              type: 'card_error',
              code: 'card_declined',
              message: 'Your card was declined.',
            },
          }),
          { status: 402 },
        ),
      ),
    );
    const psp = new StripePaymentProvider({ apiKey: 'sk_test_key' });
    await expect(
      psp.authorize({
        idempotencyKey: 'declined-1',
        amount: { amount: '10.00', currency: 'USD' },
        token: { tokenId: 'pm_card_decline' },
      }),
    ).rejects.toMatchObject({
      name: 'ConnectError',
      retryable: false,
    });
    expect(ConnectError).toBeDefined();
  });

  it('verifies webhook timestamp tolerance and rejects stale events', () => {
    const secret = 'whsec_test';
    const payload = JSON.stringify({
      id: 'evt_1',
      type: 'payment_intent.payment_failed',
      created: 1000,
      data: { object: { id: 'pi_fail' } },
    });
    const sig = signStripeWebhook(payload, secret, 1000);
    const ok = verifyStripeWebhookSignature(
      { payload, signature: sig, secret },
      { toleranceSeconds: 300, nowMs: 1200 * 1000 },
    );
    expect(ok.valid).toBe(true);
    expect(ok.event?.type).toBe('payment.failed');

    const stale = verifyStripeWebhookSignature(
      { payload, signature: sig, secret },
      { toleranceSeconds: 300, nowMs: 2000 * 1000 },
    );
    expect(stale.valid).toBe(false);
  });
});
