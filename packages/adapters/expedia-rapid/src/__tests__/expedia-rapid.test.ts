import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVcrFetch, runLodgingAdapterTck, type VcrFixture } from '@otaip/connect/tck';
import { MoneyPathError } from '@otaip/core';
import {
  ExpediaRapidAdapter,
  EXPEDIA_RAPID_PROD_BASE_URL,
  EXPEDIA_RAPID_SANDBOX_BASE_URL,
  EXPEDIA_RAPID_SPEC_URL,
  buildExpediaRapidAuthorization,
  buildOccupancyParams,
  computeExpediaRapidSignature,
  decodeExpediaRateKey,
  encodeExpediaRateKey,
  expediaRapidCapabilities,
  getExpediaRapidBaseUrl,
  validateExpediaRapidConfig,
} from '../index.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiKey: 'test-api-key',
  sharedSecret: 'test-shared-secret',
  countryCode: 'us',
  language: 'en-US',
  userAgent: 'OTAIP/0.7.4',
  defaultCustomerIp: '203.0.113.10',
  nowSeconds: () => 1700000000,
};

describe('ExpediaRapidAdapter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('validates config and strips trailing slashes linearly', () => {
    const validated = validateExpediaRapidConfig(CONFIG);
    expect(validated.countryCode).toBe('US');
    expect(getExpediaRapidBaseUrl(validated)).toBe(EXPEDIA_RAPID_SANDBOX_BASE_URL);
    expect(
      getExpediaRapidBaseUrl(validateExpediaRapidConfig({ ...CONFIG, environment: 'prod' })),
    ).toBe(EXPEDIA_RAPID_PROD_BASE_URL);
    expect(
      getExpediaRapidBaseUrl(
        validateExpediaRapidConfig({ ...CONFIG, baseUrl: 'https://proxy.example.com/v3///' }),
      ),
    ).toBe('https://proxy.example.com/v3');
    expect(EXPEDIA_RAPID_SPEC_URL).toContain('ExpediaGroup/rapid-java-sdk/main/specs.yaml');
    expect(() => validateExpediaRapidConfig({ ...CONFIG, apiKey: '  ' })).toThrow();
  });

  it('computes EAN SHA-512 Authorization signature header', () => {
    const sig = computeExpediaRapidSignature('key', 'secret', 1700000000);
    expect(sig).toMatch(/^[0-9a-f]{128}$/);
    expect(buildExpediaRapidAuthorization('key', 'secret', 1700000000)).toBe(
      `EAN APIKey=key,Signature=${sig},timestamp=1700000000`,
    );
  });

  it('encodes/decodes rateKey and builds multi-room occupancy params', () => {
    const encoded = encodeExpediaRateKey({
      propertyId: '123456',
      roomId: '2001',
      rateId: 'rate-101',
      token: 'tok-abc-123',
    });
    expect(decodeExpediaRateKey(encoded)).toEqual({
      propertyId: '123456',
      roomId: '2001',
      rateId: 'rate-101',
      token: 'tok-abc-123',
    });
    expect(
      buildOccupancyParams({
        destination: '123456',
        checkIn: '2026-09-15',
        checkOut: '2026-09-17',
        rooms: 2,
        adults: 3,
        childrenAges: [5, 8],
      }),
    ).toEqual(['2-5,8', '1']);
  });

  it('maps checkRate, getHotelBooking, and enforces idempotencyKey', async () => {
    const vcr = createVcrFetch(FIXTURE);
    vi.stubGlobal('fetch', vcr.fetch);
    const adapter = new ExpediaRapidAdapter(CONFIG);

    const rateKey = encodeExpediaRateKey({
      propertyId: '123456',
      roomId: '2001',
      rateId: 'rate-101',
      token: 'tok-abc-123',
    });
    const checked = await adapter.checkRate({ rateKey });
    expect(checked.available).toBe(true);
    expect(checked.totalPrice).toEqual({ amount: '420.50', currency: 'USD' });

    const booking = await adapter.getHotelBooking('9001234567');
    expect(booking.status).toBe('confirmed');
    expect(booking.pmsConfirmation).toBe('PROP-CONF-1');

    await expect(
      adapter.bookHotel({
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
      }),
    ).rejects.toBeInstanceOf(MoneyPathError);
  });

  it('passes runLodgingAdapterTck conformance suite', async () => {
    const rateKey = encodeExpediaRateKey({
      propertyId: '123456',
      roomId: '2001',
      rateId: 'rate-101',
      token: 'tok-book-999',
    });
    const report = await runLodgingAdapterTck({
      supplierId: 'expedia-rapid',
      createAdapter: () => new ExpediaRapidAdapter(CONFIG),
      fixture: FIXTURE,
      capabilities: expediaRapidCapabilities,
      mutationUrlPattern: /\/itineraries/,
      supportsCancel: true,
      bookingId: '9001234567',
      bookingInput: {
        rateKey,
        holder: { firstName: 'Alex', lastName: 'Tester', email: 'tck@example.com' },
        clientReference: 'TCK-REF-1',
        idempotencyKey: 'tck-ean-1',
      },
    });
    expect(report.checks.filter((c) => !c.passed)).toEqual([]);
    expect(report.allPassed).toBe(true);
  });
});
