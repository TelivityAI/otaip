/**
 * TicketEvolutionAdapter — unit tests, MockTicketEvolutionAdapter checks,
 * and OTAIP `runEventTicketingAdapterTck` conformance suite.
 *
 * Uses ONLY synthetic placeholder tokens/secrets (`test-token`, `test-secret`).
 */

import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AgentInputValidationError,
  MoneyPathError,
  OutcomeUnknownError,
} from '@otaip/core';
import {
  createVcrFetch,
  runEventTicketingAdapterTck,
  type VcrFixture,
} from '../../../../connect/src/tck/index.js';
import {
  buildCanonicalSignatureString,
  buildSortedQueryString,
  buildTicketEvolutionAuthHeaders,
  computeTicketEvolutionSignature,
  extractSigningHost,
  loadTicketEvolutionConfigFromEnv,
  mapTicketEvolutionListing,
  mapTicketEvolutionOrder,
  MockTicketEvolutionAdapter,
  normalizeOrderIdForUrl,
  TicketEvolutionAdapter,
  ticketEvolutionCapabilities,
  validateSplitQuantity,
  validateTicketEvolutionConfig,
} from '../index.js';
import rawFixture from './fixtures/vcr.json' with { type: 'json' };

const fixture = rawFixture as unknown as VcrFixture;

function makeAdapter(overrides?: { maxRetries?: number }): TicketEvolutionAdapter {
  return new TicketEvolutionAdapter({
    apiToken: 'test-token',
    apiSecret: 'test-secret',
    environment: 'sandbox',
    officeId: '1001',
    ...overrides,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TicketEvolution auth — X-Signature HMAC-SHA256 signer', () => {
  it('strips protocol and port cleanly when extracting signing host', () => {
    expect(extractSigningHost('https://api.sandbox.ticketevolution.com:443/v9')).toBe(
      'api.sandbox.ticketevolution.com',
    );
    expect(extractSigningHost('api.ticketevolution.com:8443')).toBe('api.ticketevolution.com');
  });

  it('always includes ? even when query string is empty', () => {
    expect(
      buildCanonicalSignatureString({
        method: 'GET',
        host: 'https://api.ticketevolution.com/v9',
        path: '/v9/categories',
      }),
    ).toBe('GET api.ticketevolution.com/v9/categories?');
  });

  it('sorts query parameters alphabetically by key', () => {
    expect(
      buildSortedQueryString({
        per_page: 1,
        event_id: 9001001,
        ignored: undefined,
        page: 1,
      }),
    ).toBe('event_id=9001001&page=1&per_page=1');

    expect(
      buildCanonicalSignatureString({
        method: 'GET',
        host: 'api.ticketevolution.com',
        path: '/v9/brokerages',
        query: { per_page: 1, page: 1 },
      }),
    ).toBe('GET api.ticketevolution.com/v9/brokerages?page=1&per_page=1');
  });

  it('places raw JSON body after ? for POST/PUT/DELETE requests', () => {
    const body = '{"orders":[{"tax":0}]}';
    expect(
      buildCanonicalSignatureString({
        method: 'POST',
        host: 'https://api.sandbox.ticketevolution.com/v9',
        path: '/v9/orders',
        query: { ignored: 'param' },
        body,
      }),
    ).toBe(`POST api.sandbox.ticketevolution.com/v9/orders?${body}`);
  });

  it('computes expected Base64 HMAC-SHA256 digest with synthetic test secret', () => {
    const canonical = 'GET api.ticketevolution.com/v9/brokerages?page=1&per_page=1';
    const expected = createHmac('sha256', 'test-secret')
      .update(canonical, 'utf8')
      .digest('base64');

    expect(computeTicketEvolutionSignature(canonical, 'test-secret')).toBe(expected);

    const headers = buildTicketEvolutionAuthHeaders({
      method: 'GET',
      host: 'https://api.ticketevolution.com/v9',
      path: '/v9/brokerages',
      query: { per_page: 1, page: 1 },
      apiToken: 'test-token',
      apiSecret: 'test-secret',
    });
    expect(headers).toEqual({
      Accept: 'application/json',
      'X-Token': 'test-token',
      'X-Signature': expected,
    });
  });
});

describe('TicketEvolution config', () => {
  it('validates config and defaults to sandbox', () => {
    const cfg = validateTicketEvolutionConfig({
      apiToken: 'test-token',
      apiSecret: 'test-secret',
    });
    expect(cfg.environment).toBe('sandbox');
    expect(cfg.timeoutMs).toBe(30_000);
    expect(cfg.maxRetries).toBe(2);
  });

  it('loads from env vars without leaking values on failure', () => {
    expect(() => loadTicketEvolutionConfigFromEnv({})).toThrow(AgentInputValidationError);

    const loaded = loadTicketEvolutionConfigFromEnv({
      TICKET_EVOLUTION_API_TOKEN: 'test-token',
      TICKET_EVOLUTION_API_SECRET: 'test-secret',
      TICKET_EVOLUTION_ENV: 'production',
      TICKET_EVOLUTION_OFFICE_ID: '2002',
    });
    expect(loaded.environment).toBe('production');
    expect(loaded.officeId).toBe('2002');
  });
});

describe('TicketEvolution mappers and splits validation', () => {
  it('enforces exact membership in splits[]', () => {
    expect(() => validateSplitQuantity([1, 2, 4], 1, 8002001)).not.toThrow();
    expect(() => validateSplitQuantity([1, 2, 4], 2, 8002001)).not.toThrow();
    expect(() => validateSplitQuantity([1, 2, 4], 4, 8002001)).not.toThrow();
    expect(() => validateSplitQuantity([1, 2, 4], 3, 8002001)).toThrow(AgentInputValidationError);
    expect(() => validateSplitQuantity([1, 2, 4], 0, 8002001)).toThrow(AgentInputValidationError);
    expect(() => validateSplitQuantity([1, 2, 4], 1.5, 8002001)).toThrow(
      AgentInputValidationError,
    );
  });

  it('maps wholesale_price and retail_price safely with decimal.js', () => {
    const offer = mapTicketEvolutionListing(
      {
        id: 8002001,
        section: '101',
        row: 'A',
        available_quantity: 4,
        splits: [1, 2, 4],
        wholesale_price: 115.2,
        retail_price: '125',
        format: 'TM_mobile',
        eticket: true,
        instant_delivery: true,
        in_hand: 'true',
        wheelchair: false,
        public_notes: 'Mobile delivery',
      },
      '9001001',
    );
    expect(offer.wholesalePrice).toEqual({ amount: '115.20', currency: 'USD' });
    expect(offer.retailPrice).toEqual({ amount: '125.00', currency: 'USD' });
    expect(offer.inHand).toBe(true);
    expect(offer.instantDelivery).toBe(true);
    expect(offer.deliveryFormat).toBe('TM_mobile');
  });

  it('normalizes compound order IDs and preserves pending_substitution state', () => {
    expect(normalizeOrderIdForUrl('199401-473339')).toBe('473339');
    expect(normalizeOrderIdForUrl('473339')).toBe('473339');

    const mapped = mapTicketEvolutionOrder(
      {
        id: 473339,
        oid: '199401-473339',
        state: 'pending_substitution',
        total: '210.5',
      },
      'REF-1',
    );
    expect(mapped.orderId).toBe('199401-473339');
    expect(mapped.state).toBe('pending_substitution');
    expect(mapped.totalPrice).toEqual({ amount: '210.50', currency: 'USD' });
  });
});

describe('TicketEvolutionAdapter — TCK', () => {
  it('passes runEventTicketingAdapterTck with sanitized VCR fixture', async () => {
    const report = await runEventTicketingAdapterTck({
      supplierId: 'ticket-evolution',
      createAdapter: () => makeAdapter(),
      fixture,
      capabilities: ticketEvolutionCapabilities,
      mutationUrlPattern: /\/v9\/orders(\?.*)?$/,
      searchInput: {
        city: 'Chicago',
        dateFrom: '2026-09-15',
        dateTo: '2026-09-30',
      },
      listingQuery: {
        eventId: '9001001',
        quantity: 2,
      },
      orderInput: {
        items: [
          {
            ticketGroupId: '8002001',
            quantity: 2,
            price: { amount: '115.25', currency: 'USD' },
            deliveryFormat: 'TM_mobile',
          },
        ],
        clientReference: 'TCK-TE-1',
        idempotencyKey: 'tck-idemp-te-1',
      },
      orderId: '100100-7003001',
    });

    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
  });
});

describe('TicketEvolutionAdapter — safety and wire guarantees', () => {
  it('rejects createOrder without idempotencyKey before any wire call', async () => {
    const vcr = createVcrFetch(fixture);
    vi.stubGlobal('fetch', vcr.fetch);

    const adapter = makeAdapter();
    await expect(
      adapter.createOrder({
        items: [
          {
            ticketGroupId: '8002001',
            quantity: 2,
            price: { amount: '115.25', currency: 'USD' },
          },
        ],
        clientReference: 'NO-KEY',
      }),
    ).rejects.toThrow(MoneyPathError);
    expect(vcr.getCalls()).toHaveLength(0);
  });

  it('rejects invalid split quantity before posting to /v9/orders', async () => {
    const vcr = createVcrFetch(fixture);
    vi.stubGlobal('fetch', vcr.fetch);

    const adapter = makeAdapter();
    await expect(
      adapter.createOrder({
        items: [
          {
            ticketGroupId: '8002001',
            quantity: 3, // splits is [1, 2, 4]
            price: { amount: '115.25', currency: 'USD' },
          },
        ],
        clientReference: 'BAD-SPLIT',
        idempotencyKey: 'bad-split-key',
      }),
    ).rejects.toThrow(AgentInputValidationError);

    expect(vcr.countCalls(/\/v9\/orders/, 'POST')).toBe(0);
  });

  it('retries safe GET on 503 but never retries POST /v9/orders', async () => {
    let getAttempts = 0;
    const vcr = createVcrFetch(fixture, {
      override: (method, url) => {
        if (method === 'GET' && url.includes('/v9/categories')) {
          getAttempts += 1;
          if (getAttempts === 1) {
            return { status: 503, body: { error: 'transient' } };
          }
        }
        if (method === 'POST' && url.includes('/v9/orders')) {
          return { status: 503, body: { error: 'outage' } };
        }
        return undefined;
      },
    });
    vi.stubGlobal('fetch', vcr.fetch);

    const adapter = makeAdapter({ maxRetries: 1 });
    const health = await adapter.healthCheck();
    expect(health.healthy).toBe(true);
    expect(getAttempts).toBe(2);

    await expect(
      adapter.createOrder({
        items: [
          {
            ticketGroupId: '8002001',
            quantity: 2,
            price: { amount: '115.25', currency: 'USD' },
          },
        ],
        clientReference: 'POST-503',
        idempotencyKey: 'post-503-key',
      }),
    ).rejects.toThrow(OutcomeUnknownError);
    expect(vcr.countCalls(/\/v9\/orders/, 'POST')).toBe(1);
  });

  it('uses /v9/search for text queries and /v9/listings (not /v9/ticket_groups)', async () => {
    const vcr = createVcrFetch(fixture);
    vi.stubGlobal('fetch', vcr.fetch);

    const adapter = makeAdapter();
    const events = await adapter.searchEvents({ query: 'Showcase' });
    expect(events).toHaveLength(1);
    expect(vcr.countCalls(/\/v9\/search\?/, 'GET')).toBe(1);

    const listings = await adapter.listTicketGroups({
      eventId: '9001001',
      instantDeliveryOnly: true,
    });
    expect(listings).toHaveLength(1);
    expect(vcr.countCalls(/\/v9\/listings\?/, 'GET')).toBe(1);
    expect(vcr.countCalls(/\/v9\/ticket_groups/)).toBe(0);
  });
});

describe('MockTicketEvolutionAdapter', () => {
  it('supports offline search, listing filters, split validation, order create and retrieve', async () => {
    const mock = new MockTicketEvolutionAdapter();

    const health = await mock.healthCheck();
    expect(health.healthy).toBe(true);

    const events = await mock.searchEvents({ city: 'Chicago', category: 'Concerts' });
    expect(events).toHaveLength(1);

    const listings = await mock.listTicketGroups({
      eventId: events[0]!.eventId,
      type: 'event',
      instantDeliveryOnly: true,
    });
    expect(listings).toHaveLength(1);

    await expect(
      mock.createOrder({
        items: [
          {
            ticketGroupId: listings[0]!.ticketGroupId,
            quantity: 3, // splits is [1, 2, 4]
            price: listings[0]!.retailPrice!,
          },
        ],
        clientReference: 'MOCK-BAD',
      }),
    ).rejects.toThrow(AgentInputValidationError);

    const created = await mock.createOrder({
      items: [
        {
          ticketGroupId: listings[0]!.ticketGroupId,
          quantity: 2,
          price: { amount: '125.00', currency: 'USD' },
        },
      ],
      clientReference: 'MOCK-OK',
    });
    expect(created.totalPrice).toEqual({ amount: '250.00', currency: 'USD' });
    expect(created.state).toBe('accepted');

    const fetched = await mock.getOrder(created.orderId);
    expect(fetched).toEqual(created);
  });
});
