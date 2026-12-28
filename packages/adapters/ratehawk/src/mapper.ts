/**
 * Pure mappers between RateHawk / ETG v3 wire schemas and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingRateSummary,
  LodgingSearchRequest,
} from '@otaip/core';
import type { RateHawkConfig } from './config.js';
import type {
  RateHawkBookingFinishRequest,
  RateHawkBookingFormData,
  RateHawkHotel,
  RateHawkOrder,
  RateHawkPaymentType,
  RateHawkPrebookData,
  RateHawkSerpHotelsRequest,
  RateHawkSerpRegionRequest,
} from './types.js';

export const RATEHAWK_SUPPLIER_ID = 'ratehawk';

function buildGuests(request: LodgingSearchRequest): { adults: number; children: number[] }[] {
  const rooms = Math.max(1, request.rooms);
  const baseAdults = Math.max(1, Math.floor(request.adults / rooms));
  const extraAdults = request.adults - baseAdults * rooms;
  const children = request.childrenAges ? [...request.childrenAges] : [];
  const groups: { adults: number; children: number[] }[] = [];
  for (let i = 0; i < rooms; i++) {
    groups.push({
      adults: baseAdults + (i < extraAdults ? 1 : 0),
      children: i === 0 ? children : [],
    });
  }
  return groups;
}

export function buildSerpRequest(
  request: LodgingSearchRequest,
  config: RateHawkConfig,
): { path: string; body: RateHawkSerpHotelsRequest | RateHawkSerpRegionRequest } {
  const common = {
    checkin: request.checkIn,
    checkout: request.checkOut,
    residency: config.residency,
    language: config.language ?? 'en',
    currency: request.currency ?? config.defaultCurrency ?? 'USD',
    guests: buildGuests(request),
  };

  if (config.defaultHids && config.defaultHids.length > 0) {
    return {
      path: '/api/b2b/v3/search/serp/hotels',
      body: { ...common, hids: [...config.defaultHids] },
    };
  }

  const trimmed = request.destination.trim();
  if (/^\d+$/.test(trimmed)) {
    return {
      path: '/api/b2b/v3/search/serp/region',
      body: { ...common, region_id: Number(trimmed) },
    };
  }

  return {
    path: '/api/b2b/v3/search/serp/hotels',
    body: { ...common, ids: [trimmed] },
  };
}

function selectPaymentType(
  paymentTypes: readonly RateHawkPaymentType[] | undefined,
): RateHawkPaymentType | undefined {
  if (!paymentTypes || paymentTypes.length === 0) return undefined;
  return paymentTypes.find((pt) => pt.type === 'deposit') ?? paymentTypes[0];
}

export function mapRateHawkHotel(
  hotel: RateHawkHotel,
  fallbackCurrency: string,
): LodgingPropertyOffer | null {
  const rates: LodgingRateSummary[] = [];
  for (const rate of hotel.rates ?? []) {
    const pt = selectPaymentType(rate.payment_options?.payment_types);
    if (!pt || !rate.book_hash) continue;
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether RateHawk offers should surface payment_types[].amount (net payable) vs show_amount (display) and how cancellation_penalties.policies map to refundable status.
    const rawAmount = pt.show_amount ?? pt.amount;
    const currency = pt.show_currency_code ?? pt.currency_code ?? fallbackCurrency;
    const hasFreeCancel = Boolean(pt.cancellation_penalties?.free_cancellation_before);
    rates.push({
      rateKey: rate.book_hash,
      roomCode: rate.room_code,
      roomName: rate.room_name,
      totalPrice: {
        amount: new Decimal(rawAmount).toFixed(2),
        currency,
      },
      ...(rate.meal ? { mealPlan: rate.meal } : {}),
      ...(pt.cancellation_penalties ? { refundable: hasFreeCancel } : {}),
    });
  }
  if (rates.length === 0) return null;
  return {
    propertyId: String(hotel.hid || hotel.id),
    supplierId: RATEHAWK_SUPPLIER_ID,
    propertyName: hotel.id,
    rates,
  };
}

export function mapPrebookResponse(
  originalHash: string,
  data: RateHawkPrebookData,
  fallbackCurrency: string,
): LodgingCheckRateResult {
  const rate = data.hotels?.[0]?.rates?.[0];
  const pt = selectPaymentType(rate?.payment_options?.payment_types);
  const available = Boolean(rate?.book_hash && pt);
  const amount = pt ? new Decimal(pt.show_amount ?? pt.amount).toFixed(2) : '0.00';
  const currency = pt?.show_currency_code ?? pt?.currency_code ?? fallbackCurrency;
  return {
    rateKey: rate?.book_hash ?? originalHash,
    available,
    priceChanged: Boolean(data.changes?.price_changed),
    totalPrice: { amount, currency },
  };
}

export function buildBookingFinishRequest(
  form: RateHawkBookingFormData,
  request: LodgingBookRequest,
  language: string,
  fallbackCurrency: string,
): RateHawkBookingFinishRequest {
  const pt = selectPaymentType(form.payment_types);
  if (!pt) {
    throw new Error('RateHawk booking form returned no usable payment_types');
  }
  const guests = request.guests && request.guests.length > 0 ? request.guests : [request.holder];
  return {
    partner: {
      partner_order_id: request.clientReference,
    },
    language,
    payment_type: {
      type: pt.type,
      amount: pt.amount,
      currency_code: pt.currency_code || fallbackCurrency,
    },
    rooms: [
      {
        guests: guests.map((g) => ({
          first_name: g.firstName,
          last_name: g.lastName,
        })),
      },
    ],
    ...(request.holder.email
      ? {
          supplier_data: {
            email: request.holder.email,
            first_name_original: request.holder.firstName,
            last_name_original: request.holder.lastName,
            ...(request.holder.phone ? { phone: request.holder.phone } : {}),
          },
        }
      : {}),
  };
}

function mapOrderStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'completed':
    case 'ok':
    case 'confirmed':
      return 'confirmed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'failed':
    case 'rejected':
      return 'failed';
    default:
      return 'pending';
  }
}

export function mapRateHawkOrder(order: RateHawkOrder): LodgingBookResult {
  return {
    bookingReference: order.partner_data?.order_id ?? String(order.order_id),
    supplierId: RATEHAWK_SUPPLIER_ID,
    status: mapOrderStatus(order.status),
    clientReference: order.partner_data?.order_id ?? '',
    ...(order.amount_payable
      ? {
          totalPrice: {
            amount: new Decimal(order.amount_payable.amount).toFixed(2),
            currency: order.amount_payable.currency_code,
          },
        }
      : {}),
    crsConfirmation: order.supplier_data?.confirmation_id,
  };
}
