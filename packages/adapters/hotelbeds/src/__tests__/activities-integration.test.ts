/**
 * Hotelbeds Activities 3.0 — sandbox integration test.
 *
 * Hits the REAL Hotelbeds test sandbox at https://api.test.hotelbeds.com.
 * Auto-skips when HOTELBEDS_API_KEY / HOTELBEDS_SECRET are not set, so
 * CI never accidentally runs it.
 *
 * Flow:
 *   1. searchActivities (BCN, two-day window)
 *   2. getActivityDetails (retrieve 30-min rateKey + booking questions)
 *   3. bookActivity (or preconfirm -> reconfirm when HOTELBEDS_ACTIVITY_TWO_STEP=true)
 *   4. getActivityBooking (retrieve confirmed booking)
 *   5. cancelActivity SIMULATION
 *   6. cancelActivity CANCELLATION cleanup
 *
 * Run with:
 *   HOTELBEDS_API_KEY=... HOTELBEDS_SECRET=... HOTELBEDS_ENV=test \
 *     pnpm exec vitest run packages/adapters/hotelbeds/src/__tests__/activities-integration.test.ts
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { HotelbedsAdapter } from '../hotelbeds-adapter.js';
import type { ActivityModality, ActivityOffer } from '../activities-types.js';

const HAS_CREDENTIALS = Boolean(
  process.env['HOTELBEDS_API_KEY'] && process.env['HOTELBEDS_SECRET'],
);

const USE_TWO_STEP = process.env['HOTELBEDS_ACTIVITY_TWO_STEP'] === 'true';
const DESTINATION = 'BCN';

function isoDateOffsetDays(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const DATE_FROM = isoDateOffsetDays(56);
const DATE_TO = isoDateOffsetDays(58);

describe.skipIf(!HAS_CREDENTIALS)('Hotelbeds Activities — sandbox integration', () => {
  let adapter: HotelbedsAdapter;
  let pickedActivity: ActivityOffer | null = null;
  let pickedModality: ActivityModality | null = null;
  let rateKey: string | null = null;
  let bookingRef: string | null = null;
  let cancelled = false;

  beforeAll(() => {
    adapter = new HotelbedsAdapter();
  });

  afterAll(async () => {
    if (bookingRef && !cancelled) {
      try {
        await adapter.cancelActivity(bookingRef, 'CANCELLATION', {
          idempotencyKey: `cleanup:${bookingRef}`,
        });
        cancelled = true;
      } catch (err) {
        console.warn(`[activities-integration] cleanup cancel failed for ${bookingRef}`, err);
      }
    }
  });

  it('searchActivities returns at least one activity for a major destination', async () => {
    const offers = await adapter.searchActivities({
      destination: DESTINATION,
      dateFrom: DATE_FROM,
      dateTo: DATE_TO,
      paxes: { adults: 2 },
      language: 'en',
    });
    expect(offers.length).toBeGreaterThan(0);
    pickedActivity = offers.find((o) => o.modalities.length > 0) ?? null;
    expect(pickedActivity, 'no activity with modalities returned').not.toBeNull();
    pickedModality = pickedActivity!.modalities[0] ?? null;
    expect(pickedModality, 'activity has no modalities').not.toBeNull();
  });

  it('getActivityDetails returns at least one rateKey', async () => {
    if (!pickedActivity || !pickedModality) {
      console.warn('Skipping detail: no candidate activity from search step');
      return;
    }
    const detail = await adapter.getActivityDetails({
      activityCode: pickedActivity.activityCode,
      modalityCode: pickedModality.code,
      dateFrom: DATE_FROM,
      dateTo: DATE_TO,
      paxes: [{ age: 30 }, { age: 28 }],
      language: 'en',
      full: true,
    });
    expect(detail.rateKeys.length).toBeGreaterThan(0);
    rateKey = detail.rateKeys[0] ?? null;
  });

  it('books (or preconfirms + reconfirms) using the detail rateKey', async () => {
    if (!pickedActivity || !pickedModality || !rateKey) {
      console.warn('Skipping book: missing activity/modality/rateKey');
      return;
    }
    const clientRef = `OTAIP-ACT-${Date.now()}`.slice(0, 20);
    const req = {
      activityCode: pickedActivity.activityCode,
      modalityCode: pickedModality.code,
      rateKey,
      date: DATE_FROM,
      dateTo: DATE_FROM,
      language: 'en',
      paxes: [{ age: 30 }, { age: 28 }],
      holder: { name: 'OTAIP', surname: 'Sandbox' },
      clientReference: clientRef,
      idempotencyKey: `int-act-book:${clientRef}`,
    };

    if (USE_TWO_STEP) {
      const pre = await adapter.preconfirmActivity(req);
      expect(pre.status).toBe('PRECONFIRMED');
      bookingRef = pre.bookingReference;
      const re = await adapter.reconfirmActivity(pre.bookingReference, {
        language: 'en',
        idempotencyKey: `int-act-reconfirm:${pre.bookingReference}`,
      });
      expect(re.status).toBe('CONFIRMED');
    } else {
      const result = await adapter.bookActivity(req);
      expect(result.bookingReference.length).toBeGreaterThan(0);
      expect(['CONFIRMED', 'PRECONFIRMED', 'CANCELLED']).toContain(result.status);
      bookingRef = result.bookingReference;
    }
  });

  it('getActivityBooking retrieves the created booking', async () => {
    if (!bookingRef) {
      console.warn('Skipping getActivityBooking: no booking created');
      return;
    }
    const result = await adapter.getActivityBooking(bookingRef, { language: 'en' });
    expect(result.bookingReference).toBe(bookingRef);
  });

  it('cancelActivity SIMULATION against sandbox', async () => {
    if (!bookingRef) {
      console.warn('Skipping cancel simulation: no booking created');
      return;
    }
    const result = await adapter.cancelActivity(bookingRef, 'SIMULATION');
    expect(result.status).toBe('CANCELLED');
    expect(result.cancellationReference.length).toBeGreaterThan(0);
  });

  it('cancelActivity CANCELLATION cleanup against sandbox', async () => {
    if (!bookingRef || cancelled) {
      return;
    }
    const result = await adapter.cancelActivity(bookingRef, 'CANCELLATION', {
      idempotencyKey: `int-act-cancel:${bookingRef}`,
    });
    expect(result.status).toBe('CANCELLED');
    cancelled = true;
  });
});
