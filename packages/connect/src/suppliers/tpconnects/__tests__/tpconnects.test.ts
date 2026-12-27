import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { tpconnectsCapabilities } from '../capabilities.js';
import { TpconnectsAdapter } from '../index.js';
import { TpconnectsOrderOperations } from '../order-operations.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const TPC_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  clientId: 'tpc-client',
  clientSecret: 'tpc-secret',
  agencyId: 'TPC-AG-1',
  defaultCurrency: 'USD',
};

describe('TpconnectsAdapter', () => {
  it('declares NDC capabilities without invented NDC level', () => {
    expect(tpconnectsCapabilities.channelId).toBe('tpconnects');
    expect(tpconnectsCapabilities.channelType).toBe('ndc');
    expect(tpconnectsCapabilities.supportsNdcLevel).toBeUndefined();
    expect(tpconnectsCapabilities.supportsOrders).toBe(true);
  });

  it('passes all 10 OTAIP TCK checks including AIDM OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'tpconnects',
      createAdapter: (opts) => new TpconnectsAdapter(CONFIG, opts?.resilience),
      fixture: TPC_FIXTURE,
      capabilities: tpconnectsCapabilities,
      priceOfferId: 'tpc-offer-1',
      bookingId: 'TPC-ORD-5001',
      mutationUrlPattern: /\/iris\/v1\/orders/,
      authUrlPattern: /\/oauth\/token/,
      searchUrlPattern: /\/iris\/v1\/offers\/shop/,
      supportsCancel: true,
      createOrderOperations: () => new TpconnectsOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'tpc-offer-1',
        owner: 'QR',
        totalPrice: { amount: '745.00', currencyCode: 'USD' },
        expiresAt: '2026-09-10T12:00:00Z',
        offerItems: [
          {
            offerItemId: 'tpc-item-1',
            price: { amount: '745.00', currencyCode: 'USD' },
            services: [
              {
                serviceId: 'SVC-1',
                type: 'flight',
                flight: {
                  marketingCarrier: 'QR',
                  flightNumber: '4',
                  origin: 'LHR',
                  destination: 'DOH',
                  departureDateTime: '2026-09-15T15:05:00Z',
                  arrivalDateTime: '2026-09-15T23:55:00Z',
                  durationMinutes: 410,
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
        amount: { amount: '745.00', currencyCode: 'USD' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [
          {
            type: 'add',
            newServices: [{ serviceId: 'SVC-BAG-1', type: 'baggage', description: 'Extra bag' }],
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
