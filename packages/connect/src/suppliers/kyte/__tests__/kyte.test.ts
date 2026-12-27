import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { kyteCapabilities } from '../capabilities.js';
import { KyteAdapter } from '../index.js';
import { KyteOrderOperations } from '../order-operations.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const KYTE_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  clientId: 'ky-client',
  clientSecret: 'ky-secret',
  defaultCurrency: 'EUR',
};

describe('KyteAdapter', () => {
  it('declares aggregator capabilities without invented NDC level', () => {
    expect(kyteCapabilities.channelId).toBe('kyte');
    expect(kyteCapabilities.channelType).toBe('aggregator');
    expect(kyteCapabilities.supportsNdcLevel).toBeUndefined();
    expect(kyteCapabilities.supportsOrders).toBe(true);
  });

  it('passes all 10 OTAIP TCK checks including AIDM OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'kyte',
      createAdapter: (opts) => new KyteAdapter(CONFIG, opts?.resilience),
      fixture: KYTE_FIXTURE,
      capabilities: kyteCapabilities,
      priceOfferId: 'ky-offer-1',
      bookingId: 'KY-ORD-3001',
      mutationUrlPattern: /\/v1\/orders/,
      authUrlPattern: /\/oauth\/token/,
      searchUrlPattern: /\/v1\/offers\/search/,
      supportsCancel: true,
      createOrderOperations: () => new KyteOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'ky-offer-1',
        owner: 'FR',
        totalPrice: { amount: '89.99', currencyCode: 'EUR' },
        expiresAt: '2026-09-10T12:00:00Z',
        offerItems: [
          {
            offerItemId: 'ky-item-1',
            price: { amount: '89.99', currencyCode: 'EUR' },
            services: [
              {
                serviceId: 'SVC-1',
                type: 'flight',
                flight: {
                  marketingCarrier: 'FR',
                  flightNumber: '201',
                  origin: 'STN',
                  destination: 'DUB',
                  departureDateTime: '2026-09-15T07:15:00Z',
                  arrivalDateTime: '2026-09-15T08:30:00Z',
                  durationMinutes: 75,
                  cabinClass: 'economy',
                },
              },
            ],
          },
        ],
      },
      samplePassengers: [
        { passengerId: 'PAX-1', passengerType: 'ADT', givenName: 'Alex', surname: 'Tester' },
      ],
      samplePayment: {
        paymentId: 'PAY-1',
        method: 'invoice',
        amount: { amount: '89.99', currencyCode: 'EUR' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [
          {
            type: 'add',
            newServices: [{ serviceId: 'SVC-BAG-1', type: 'baggage', description: '20kg bag' }],
          },
        ],
      }),
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(10);
    expect(report.skipped).toBe(0);
  });
});
