import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runAdapterTck, type VcrFixture } from '../../../tck/index.js';
import { airGatewayCapabilities } from '../capabilities.js';
import { AirGatewayAdapter } from '../index.js';
import { AirGatewayOrderOperations } from '../order-operations.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const AG_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  apiToken: 'ag-token-placeholder',
  defaultCurrency: 'EUR',
};

describe('AirGatewayAdapter', () => {
  it('declares NDC capabilities without invented NDC level', () => {
    expect(airGatewayCapabilities.channelId).toBe('airgateway');
    expect(airGatewayCapabilities.channelType).toBe('ndc');
    expect(airGatewayCapabilities.supportsNdcLevel).toBeUndefined();
    expect(airGatewayCapabilities.supportsOrders).toBe(true);
  });

  it('passes all 10 OTAIP TCK checks including AIDM OrderOperations', async () => {
    const report = await runAdapterTck({
      supplierId: 'airgateway',
      createAdapter: (opts) => new AirGatewayAdapter(CONFIG, opts?.resilience),
      fixture: AG_FIXTURE,
      capabilities: airGatewayCapabilities,
      priceOfferId: 'ag-offer-1',
      bookingId: 'AG-ORD-6001',
      mutationUrlPattern: /\/Order(Create|Change|Cancel)$/,
      searchUrlPattern: /\/AirShopping$/,
      supportsCancel: true,
      createOrderOperations: () => new AirGatewayOrderOperations(CONFIG),
      sampleOffer: {
        offerId: 'ag-offer-1',
        owner: 'IB',
        totalPrice: { amount: '340.50', currencyCode: 'EUR' },
        expiresAt: '2026-09-10T12:00:00Z',
        offerItems: [
          {
            offerItemId: 'ag-item-1',
            price: { amount: '340.50', currencyCode: 'EUR' },
            services: [
              {
                serviceId: 'SVC-1',
                type: 'flight',
                flight: {
                  marketingCarrier: 'IB',
                  flightNumber: '3166',
                  origin: 'MAD',
                  destination: 'LHR',
                  departureDateTime: '2026-09-15T10:15:00Z',
                  arrivalDateTime: '2026-09-15T11:45:00Z',
                  durationMinutes: 150,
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
        amount: { amount: '340.50', currencyCode: 'EUR' },
        status: 'pending',
      },
      buildOrderChange: (orderId) => ({
        orderId,
        changes: [
          {
            type: 'add',
            newServices: [{ serviceId: 'SVC-SEAT-1', type: 'seat', description: 'Window seat 12A' }],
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
