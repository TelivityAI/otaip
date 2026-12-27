import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { accelyaCapabilities } from '../capabilities.js';
import { AccelyaAdapter } from '../index.js';
import { AccelyaOrderOperations } from '../order-operations.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const ACCELYA_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  subscriptionKey: 'sub-key',
  apiKey: 'api-key',
  sellerId: 'SEL-1',
  defaultCurrency: 'USD',
};

describe('AccelyaAdapter', () => {
  it('auto-registers in supplier registry and leaves ndcVersion unset by default', () => {
    expect(listSuppliers()).toContain('accelya');
    const adapter = createAdapter('accelya', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('accelya');
    expect(accelyaCapabilities.supportsNdcLevel).toBeUndefined();
  });

  it('passes all 10 OTAIP TCK checks including AIDM OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'accelya',
      createAdapter: (opts) => new AccelyaAdapter(CONFIG, opts?.resilience),
      fixture: ACCELYA_FIXTURE,
      capabilities: accelyaCapabilities,
      priceOfferId: 'flx-offer-1',
      bookingId: 'FLX-ORD-2001',
      mutationUrlPattern: /\/orders(\/[^/]+\/cancel)?$/,
      searchUrlPattern: /\/offers\/shop/,
      supportsCancel: true,
      createOrderOperations: () => new AccelyaOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'flx-offer-1',
        owner: 'LH',
        totalPrice: { amount: '580.75', currencyCode: 'USD' },
        expiresAt: '2026-09-10T18:00:00Z',
        offerItems: [
          {
            offerItemId: 'flx-item-1',
            price: { amount: '580.75', currencyCode: 'USD' },
            services: [
              {
                serviceId: 'SVC-1',
                type: 'flight',
                flight: {
                  marketingCarrier: 'LH',
                  flightNumber: '401',
                  origin: 'JFK',
                  destination: 'FRA',
                  departureDateTime: '2026-09-15T16:00:00Z',
                  arrivalDateTime: '2026-09-16T05:50:00Z',
                  durationMinutes: 470,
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
        amount: { amount: '580.75', currencyCode: 'USD' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [
          {
            type: 'add',
            newServices: [{ serviceId: 'SVC-SEAT-1', type: 'seat', description: 'Window seat' }],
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
