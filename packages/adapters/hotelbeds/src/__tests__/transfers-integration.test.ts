/**
 * Hotelbeds Transfers 1.0 — sandbox integration test.
 *
 * Hits the REAL sandbox. Auto-skips without HOTELBEDS_API_KEY / HOTELBEDS_SECRET.
 *
 * Flow:
 *   1. searchTransfers (GET Availability Simple: BCN airport → ATLAS hotel id)
 *   2. bookTransfer (POST /bookings with rateKey + transferDetails)
 *   3. getTransferBooking (GET /bookings/{language}/reference/{ref})
 *   4. cancelTransfer simulation (?simulation=true)
 *   5. cancelTransfer hard cancel cleanup
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HotelbedsAdapter } from '../hotelbeds-adapter.js';
import type { TransferOffer } from '../transfers-types.js';

const HAS_CREDENTIALS = Boolean(
  process.env['HOTELBEDS_API_KEY'] && process.env['HOTELBEDS_SECRET'],
);

const FROM_IATA = 'BCN';
const TO_ATLAS = process.env['HOTELBEDS_TRANSFER_ATLAS_TO'] ?? '57';

function isoDateOffsetDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const OUTBOUND_DATE = isoDateOffsetDays(56);
const OUTBOUND_TIME = '14:30:00';

describe.skipIf(!HAS_CREDENTIALS)('Hotelbeds Transfers — sandbox integration', () => {
  let adapter: HotelbedsAdapter;
  let pickedOffer: TransferOffer | null = null;
  let bookingRef: string | null = null;
  let cancelled = false;

  beforeAll(() => {
    adapter = new HotelbedsAdapter();
  });

  afterAll(async () => {
    if (bookingRef && !cancelled) {
      try {
        await adapter.cancelTransfer(bookingRef, {
          simulation: false,
          idempotencyKey: `cleanup:${bookingRef}`,
        });
        cancelled = true;
      } catch (err) {
        console.warn(`[transfers-integration] cleanup cancel failed for ${bookingRef}`, err);
      }
    }
  });

  it('searchTransfers (GET Availability Simple) returns at least one option', async () => {
    const offers = await adapter.searchTransfers({
      from: { type: 'IATA', code: FROM_IATA },
      to: { type: 'ATLAS', code: TO_ATLAS },
      outboundDate: OUTBOUND_DATE,
      outboundTime: OUTBOUND_TIME,
      adults: 2,
      children: 0,
      infants: 0,
      language: 'en',
    });
    if (offers.length === 0) {
      console.warn(
        `Sandbox returned zero transfers for ${FROM_IATA}→${TO_ATLAS} on ${OUTBOUND_DATE}; ` +
          'override TO_ATLAS via HOTELBEDS_TRANSFER_ATLAS_TO if your sandbox uses different codes.',
      );
    }
    expect(offers.length).toBeGreaterThan(0);
    pickedOffer = offers[0]!;
  });

  it('bookTransfer POSTs rateKey + transferDetails and creates a sandbox booking', async () => {
    if (!pickedOffer) {
      console.warn('Skipping book: no candidate transfer from search step');
      return;
    }
    const clientRef = `OTAIP-TRF-${Date.now()}`.slice(0, 20);
    const result = await adapter.bookTransfer({
      transferCode: pickedOffer.transferCode,
      language: 'en',
      holder: { name: 'OTAIP', surname: 'Sandbox' },
      passengers: [{ type: 'ADULT', name: 'OTAIP', surname: 'Sandbox' }],
      transferDetails: [
        { type: 'FLIGHT', direction: 'ARRIVAL', code: 'IB3160', companyName: 'Iberia' },
      ],
      clientReference: clientRef,
      idempotencyKey: `int-trf-book:${clientRef}`,
    });
    expect(result.bookingReference.length).toBeGreaterThan(0);
    expect(['CONFIRMED', 'CANCELLED', 'MODIFIED', 'ON_REQUEST']).toContain(result.status);
    bookingRef = result.bookingReference;
  });

  it('getTransferBooking retrieves the created booking', async () => {
    if (!bookingRef) {
      console.warn('Skipping getTransferBooking: no booking created');
      return;
    }
    const result = await adapter.getTransferBooking(bookingRef, { language: 'en' });
    expect(result.bookingReference).toBe(bookingRef);
  });

  it('cancelTransfer simulation against sandbox', async () => {
    if (!bookingRef) {
      console.warn('Skipping cancel simulation: no booking created');
      return;
    }
    const result = await adapter.cancelTransfer(bookingRef, { simulation: true });
    expect(result.status).toBe('CANCELLED');
    expect(result.cancellationReference.length).toBeGreaterThan(0);
  });

  it('cancelTransfer hard cancel cleanup against sandbox', async () => {
    if (!bookingRef || cancelled) {
      return;
    }
    const result = await adapter.cancelTransfer(bookingRef, {
      simulation: false,
      idempotencyKey: `int-trf-cancel:${bookingRef}`,
    });
    expect(result.status).toBe('CANCELLED');
    cancelled = true;
  });
});
