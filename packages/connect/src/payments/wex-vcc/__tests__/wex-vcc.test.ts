/**
 * WexVccPaymentProvider — unit tests & OTAIP PaymentProvider TCK conformance suite.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { runPaymentProviderTck } from '../../../tck/index.js';
import type { VcrFixture } from '../../../tck/index.js';
import { WexVccPaymentProvider } from '../index.js';
import rawFixture from './fixtures/vcr.json' with { type: 'json' };

const fixture = rawFixture as unknown as VcrFixture;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('WexVccPaymentProvider — TCK', () => {
  it('passes runPaymentProviderTck with Okta OAuth2 and sanitized VCR fixture', async () => {
    const report = await runPaymentProviderTck({
      providerId: 'wex-vcc',
      createProvider: () =>
        new WexVccPaymentProvider({
          clientId: 'okta-test-client',
          clientSecret: 'okta-test-secret',
          cardAccountId: 'acct_test_1',
        }),
      fixture,
      mutationUrlPattern: /\/purchase-logs\/v1(\/[^/]+)?$/,
      authUrlPattern: /\/v1\/token$/,
      currency: 'USD',
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
  });
});

describe('WexVccPaymentProvider — wire & auth semantics', () => {
  it('exchanges Okta OAuth2 token once and caches it across calls', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'jwt_cached', expires_in: 3600 }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'plog_1',
            payment_status: 'open',
            amount: 320.5,
            currency: 'USD',
            created_date: '2026-12-27T00:00:00Z',
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'plog_1',
            payment_status: 'reconciled',
            amount: 320.5,
            currency: 'USD',
            modified_date: '2026-12-27T00:05:00Z',
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new WexVccPaymentProvider({
      clientId: 'cid',
      clientSecret: 'csec',
      poolName: 'travel-pool',
    });

    const auth = await psp.authorize({
      idempotencyKey: 'wex-k1',
      amount: { amount: '320.50', currency: 'USD' },
      token: { tokenId: 'vcc_ref_1' },
      bookingRef: 'BK-WEX-1',
    });
    expect(auth.status).toBe('authorized');
    expect(auth.amount).toEqual({ amount: '320.50', currency: 'USD' });

    const st = await psp.getPaymentStatus('plog_1');
    expect(st.status).toBe('captured');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe(
      'https://cp-wex.okta.com/oauth2/ausc718h9qVT8xzSS357/v1/token',
    );
    const createBody = JSON.parse(
      String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body),
    );
    expect(createBody.pool_name).toBe('travel-pool');
    expect(createBody.idempotency_key).toBe('wex-k1');
  });

  it('rejects config missing both bearerToken and Okta client credentials', () => {
    expect(() => new WexVccPaymentProvider({})).toThrow(/bearerToken/);
  });

  it('void sends payment_status closed via PATCH', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'plog_9',
          payment_status: 'closed',
          amount: 100,
          currency: 'USD',
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const psp = new WexVccPaymentProvider({ bearerToken: 'preissued-jwt' });
    const voided = await psp.void({
      idempotencyKey: 'void-k9',
      authorizationId: 'plog_9',
      reason: 'cancelled_booking',
    });
    expect(voided.status).toBe('voided');
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://services.encompass-suite.com/api/purchase-logs/v1/plog_9');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body)).payment_status).toBe('closed');
  });
});
