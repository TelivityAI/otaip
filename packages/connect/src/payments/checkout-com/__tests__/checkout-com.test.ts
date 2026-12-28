/**
 * CheckoutComPaymentProvider — unit tests & OTAIP PaymentProvider TCK conformance suite.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { runPaymentProviderTck } from '../../../tck/index.js';
import type { VcrFixture } from '../../../tck/index.js';
import { CheckoutComPaymentProvider, signCheckoutWebhook } from '../index.js';
import rawFixture from './fixtures/vcr.json' with { type: 'json' };

const fixture = rawFixture as unknown as VcrFixture;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CheckoutComPaymentProvider — TCK', () => {
  it('passes runPaymentProviderTck with sanitized VCR fixture', async () => {
    const webhookSecret = 'cko_wh_test_secret';
    const webhookPayload = JSON.stringify({
      id: 'evt_cko_tck_1',
      type: 'payment_captured',
      created_on: '2026-12-27T00:00:00Z',
      data: {
        id: 'pay_tck_0001',
        reference: 'BK-TCK-1',
      },
    });
    const report = await runPaymentProviderTck({
      providerId: 'checkout-com',
      createProvider: () =>
        new CheckoutComPaymentProvider({
          environment: 'sandbox',
          subdomain: 'tck12345',
          secretKey: 'sk_sbox_placeholder',
          processingChannelId: 'pc_test_1',
        }),
      fixture,
      mutationUrlPattern: /\/payments(\/[^/]+\/(captures|voids|refunds))?$/,
      currency: 'USD',
      webhookSecret,
      webhookFixture: {
        payload: webhookPayload,
        signature: signCheckoutWebhook(webhookPayload, webhookSecret),
        secret: webhookSecret,
        tamperedSignature: 'deadbeef',
      },
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
  });
});

describe('CheckoutComPaymentProvider — wire semantics', () => {
  it('uses id source for src_ tokens and token source otherwise', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            id: 'pay_1',
            amount: 1000,
            currency: 'GBP',
            approved: true,
            status: 'Authorized',
          }),
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new CheckoutComPaymentProvider({
      environment: 'prod',
      subdomain: 'abc12345',
      secretKey: 'sk_prod_placeholder',
    });

    await psp.authorize({
      idempotencyKey: 'k1',
      amount: { amount: '10.00', currency: 'GBP' },
      token: { tokenId: 'src_stored_1' },
    });
    const [url1, init1] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url1).toBe('https://abc12345.api.checkout.com/payments');
    expect((init1.headers as Record<string, string>)['Cko-Idempotency-Key']).toBe('k1');
    expect(JSON.parse(String(init1.body)).source).toEqual({ type: 'id', id: 'src_stored_1' });

    await psp.authorize({
      idempotencyKey: 'k2',
      amount: { amount: '10.00', currency: 'GBP' },
      token: { tokenId: 'tok_frames_1' },
    });
    const [, init2] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init2.body)).source).toEqual({ type: 'token', token: 'tok_frames_1' });
  });

  it('requires subdomain or baseUrl', () => {
    expect(
      () =>
        new CheckoutComPaymentProvider({
          environment: 'sandbox',
          secretKey: 'sk_sbox_x',
        }),
    ).toThrow(/subdomain/);
  });

  it('creates payment links with OAS-required billing country', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'pl_1',
          _links: { redirect: { href: 'https://pay.sandbox.checkout.com/link/pl_1' } },
        }),
        { status: 201 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new CheckoutComPaymentProvider({
      subdomain: 'tck12345',
      secretKey: 'sk_sbox_x',
      defaultBillingCountry: 'gb',
    });
    const link = await psp.createPaymentLink('BK-9', { amount: '55.00', currency: 'GBP' }, 'lk-9');
    expect(link.paymentId).toBe('pl_1');
    expect(link.paymentLink).toBe('https://pay.sandbox.checkout.com/link/pl_1');
    const body = JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
    expect(body.billing).toEqual({ address: { country: 'GB' } });
  });
});
