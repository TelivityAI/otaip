/**
 * Hotelbeds Activities 3.0 & Transfers 1.0 — OTAIP TCK conformance suites.
 *
 * Uses sanitized VCR fixtures (`sanitized: true`, zero real keys/PII/emails/phones).
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';
import {
  createVcrFetch,
  runActivityAdapterTck,
  runTransferAdapterTck,
  sanitizeVcrFixture,
  type VcrFixture,
} from '@otaip/connect/tck';

import {
  HotelbedsActivityAdapter,
  HotelbedsTransferAdapter,
  hotelbedsActivitiesCapabilities,
  hotelbedsTransfersCapabilities,
} from '../index.js';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../__fixtures__');

function loadFixture(name: string): VcrFixture {
  return JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as VcrFixture;
}

const activitiesFixture = loadFixture('vcr-activities-tck.json');
const transfersFixture = loadFixture('vcr-transfers-tck.json');

describe('Hotelbeds VCR fixtures sanitization', () => {
  it('activities and transfers VCR fixtures are already sanitized with zero PII/secrets', () => {
    expect(activitiesFixture.sanitized).toBe(true);
    expect(sanitizeVcrFixture(activitiesFixture)).toEqual(activitiesFixture);

    expect(transfersFixture.sanitized).toBe(true);
    expect(sanitizeVcrFixture(transfersFixture)).toEqual(transfersFixture);
  });
});

describe('HotelbedsActivityAdapter — TCK conformance', () => {
  it('passes runActivityAdapterTck', async () => {
    const report = await runActivityAdapterTck({
      supplierId: 'hotelbeds-activities',
      fixture: activitiesFixture,
      capabilities: hotelbedsActivitiesCapabilities,
      mutationUrlPattern: /\/activity-api\/3\.0\/bookings/,
      supportsCancel: true,
      bookingId: '102-TCK-ACT-1',
      createAdapter: () =>
        new HotelbedsActivityAdapter({
          apiKey: 'tck-placeholder-key',
          secret: 'tck-placeholder-secret',
          environment: 'test',
          liveMode: false,
        }),
      searchInput: {
        destination: 'BCN',
        dateFrom: '2026-09-15',
        dateTo: '2026-09-16',
        paxes: { adults: 2 },
      },
      bookingInput: {
        activityCode: 'E-E10-TCK-ACT-1',
        modalityCode: 'STD|EN|1',
        rateKey: 'rk-tck-act-1',
        date: '2026-09-15',
        dateTo: '2026-09-15',
        language: 'en',
        paxes: [{ age: 30 }, { age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-idemp-hb-act-1',
      },
    });

    expect(report.failed, JSON.stringify(report.checks, null, 2)).toBe(0);
    expect(report.allPassed).toBe(true);
  });

  it('exercises details -> preconfirm -> reconfirm -> getActivityBooking against VCR', async () => {
    const vcr = createVcrFetch(activitiesFixture);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vcr.fetch;
    try {
      const adapter = new HotelbedsActivityAdapter({
        apiKey: 'tck-placeholder-key',
        secret: 'tck-placeholder-secret',
        environment: 'test',
        liveMode: false,
      });

      const details = await adapter.getActivityDetails({
        activityCode: 'E-E10-TCK-ACT-1',
        dateFrom: '2026-09-15',
        dateTo: '2026-09-15',
        paxes: [{ age: 30 }],
        language: 'en',
      });
      expect(details.rateKeys).toEqual(['rk-tck-act-1']);
      expect(details.questions).toHaveLength(1);

      const pre = await adapter.preconfirmActivity({
        activityCode: 'E-E10-TCK-ACT-1',
        modalityCode: 'STD|EN|1',
        rateKey: details.rateKeys[0]!,
        date: '2026-09-15',
        paxes: [{ age: 30 }],
        holder: { name: 'Alex', surname: 'Tester' },
        clientReference: 'TCK-ACT-1',
        idempotencyKey: 'tck-pre-1',
      });
      expect(pre.status).toBe('PRECONFIRMED');

      const re = await adapter.reconfirmActivity(pre.bookingReference, {
        language: 'en',
        idempotencyKey: 'tck-re-1',
      });
      expect(re.status).toBe('CONFIRMED');
      expect(re.voucherUrl).toBe('https://example.invalid/vouchers/102-TCK-ACT-PRE.pdf');

      const fetched = await adapter.getActivityBooking('102-TCK-ACT-1', { language: 'en' });
      expect(fetched.bookingReference).toBe('102-TCK-ACT-1');
      expect(fetched.status).toBe('CONFIRMED');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('HotelbedsTransferAdapter — TCK conformance', () => {
  it('passes runTransferAdapterTck', async () => {
    const report = await runTransferAdapterTck({
      supplierId: 'hotelbeds-transfers',
      fixture: transfersFixture,
      capabilities: hotelbedsTransfersCapabilities,
      mutationUrlPattern: /\/transfer-api\/1\.0\/bookings/,
      supportsCancel: true,
      bookingId: '102-TCK-TRF-1',
      createAdapter: () =>
        new HotelbedsTransferAdapter({
          apiKey: 'tck-placeholder-key',
          secret: 'tck-placeholder-secret',
          environment: 'test',
          liveMode: false,
        }),
      searchInput: {
        from: { type: 'IATA', code: 'BCN' },
        to: { type: 'ATLAS', code: '57' },
        outboundDate: '2026-09-15',
        outboundTime: '12:00',
        adults: 2,
        children: 0,
        infants: 0,
      },
      bookingInput: {
        transferCode: 'ARRIVAL|IATA|BCN|ATLAS|57|2026-09-15|12:00|PRIVATE|tck-sanitized',
        language: 'en',
        holder: { name: 'Alex', surname: 'Tester' },
        passengers: [{ type: 'ADULT', name: 'Alex', surname: 'Tester' }],
        transferDetails: [
          { type: 'FLIGHT', direction: 'ARRIVAL', code: 'XX1234', companyName: 'Example Air' },
        ],
        clientReference: 'TCK-TRF-1',
        idempotencyKey: 'tck-idemp-hb-trf-1',
      },
    });

    expect(report.failed, JSON.stringify(report.checks, null, 2)).toBe(0);
    expect(report.allPassed).toBe(true);
  });

  it('retrieves booking via getTransferBooking against VCR', async () => {
    const vcr = createVcrFetch(transfersFixture);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vcr.fetch;
    try {
      const adapter = new HotelbedsTransferAdapter({
        apiKey: 'tck-placeholder-key',
        secret: 'tck-placeholder-secret',
        environment: 'test',
        liveMode: false,
      });
      const fetched = await adapter.getTransferBooking('102-TCK-TRF-1', { language: 'en' });
      expect(fetched.bookingReference).toBe('102-TCK-TRF-1');
      expect(fetched.status).toBe('CONFIRMED');
      expect(fetched.pickupDetails.location).toBe('Barcelona Airport');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
