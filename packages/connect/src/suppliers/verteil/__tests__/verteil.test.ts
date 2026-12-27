import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAdapter, listSuppliers } from '../../../suppliers/index.js';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { verteilCapabilities } from '../capabilities.js';
import { VerteilAdapter } from '../index.js';
import { VerteilOrderOperations } from '../order-operations.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const VERTEIL_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  clientId: 'vt-client',
  clientSecret: 'vt-secret',
  officeId: 'OFF-1',
  defaultCurrency: 'USD',
};

describe('VerteilAdapter', () => {
  it('auto-registers in supplier registry and leaves ndcVersion unset by default', () => {
    expect(listSuppliers()).toContain('verteil');
    const adapter = createAdapter('verteil', CONFIG, { liveMode: false });
    expect(adapter.supplierId).toBe('verteil');
    expect(verteilCapabilities.supportsNdcLevel).toBeUndefined();
  });

  it('passes all 10 OTAIP TCK checks including AIDM OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'verteil',
      createAdapter: (opts) => new VerteilAdapter(CONFIG, opts?.resilience),
      fixture: VERTEIL_FIXTURE,
      capabilities: verteilCapabilities,
      priceOfferId: 'vt-offer-1',
      bookingId: 'VT-ORD-1001',
      mutationUrlPattern: /Order(Create|Change|Cancel)/,
      authUrlPattern: /\/oauth2\/token/,
      searchUrlPattern: /AirShopping/,
      supportsCancel: true,
      createOrderOperations: () => new VerteilOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'vt-offer-1',
        owner: 'AF',
        totalPrice: { amount: '610.40', currencyCode: 'USD' },
        expiresAt: '2026-09-10T12:00:00Z',
        offerItems: [
          {
            offerItemId: 'vt-item-1',
            price: { amount: '610.40', currencyCode: 'USD' },
            services: [
              {
                serviceId: 'SVC-1',
                type: 'flight',
                flight: {
                  marketingCarrier: 'AF',
                  flightNumber: '7',
                  origin: 'JFK',
                  destination: 'CDG',
                  departureDateTime: '2026-09-15T19:00:00Z',
                  arrivalDateTime: '2026-09-16T08:30:00Z',
                  durationMinutes: 450,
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
        amount: { amount: '610.40', currencyCode: 'USD' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [
          {
            type: 'add',
            newServices: [{ serviceId: 'SVC-BAG-1', type: 'baggage', description: 'Checked bag' }],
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
