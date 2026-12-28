/**
 * Pure mappers between Nuitee Connect / LiteAPI v3.0 and OTAIP LodgingAdapter types.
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
import type { NuiteeLiteApiConfig } from './config.js';
import type {
  NuiteeBookRequest,
  NuiteeBookingData,
  NuiteeHotelRateData,
  NuiteePrebookResponse,
  NuiteeSearchRequest,
} from './types.js';

export const NUITEE_SUPPLIER_ID = 'nuitee-liteapi';

export function buildNuiteeSearchRequest(
  request: LodgingSearchRequest,
  config: NuiteeLiteApiConfig,
): NuiteeSearchRequest {
  const rooms = Math.max(1, request.rooms);
  const baseAdults = Math.max(1, Math.floor(request.adults / rooms));
  const extra = request.adults - baseAdults * rooms;
  const ages = request.childrenAges ?? [];
  const occupancies: { adults: number; children?: number[] }[] = [];
  for (let i = 0; i < rooms; i++) {
    const occ: { adults: number; children?: number[] } = {
      adults: baseAdults + (i < extra ? 1 : 0),
    };
    if (i === 0 && ages.length > 0) {
      occ.children = [...ages];
    }
    occupancies.push(occ);
  }
  const dest = request.destination.trim();
  // TODO: DOMAIN_QUESTION: [Lodging] Confirm destination resolution strategy for Nuitee LiteAPI /hotels/rates (hotelIds vs cityName/countryCode vs placeId lookup via /data/places).
  const isHotelId = /^lp\d+$/i.test(dest);
  return {
    ...(isHotelId ? { hotelIds: [dest] } : { cityName: dest }),
    occupancies,
    currency: request.currency ?? config.defaultCurrency ?? 'USD',
    guestNationality: config.guestNationality,
    checkin: request.checkIn,
    checkout: request.checkOut,
  };
}

export function mapNuiteeHotelRate(
  hotel: NuiteeHotelRateData,
  fallbackCurrency: string,
): LodgingPropertyOffer | null {
  const rates: LodgingRateSummary[] = [];
  for (const rt of hotel.roomTypes ?? []) {
    const firstRate = rt.rates?.[0];
    const total = firstRate?.retailRate?.total?.[0];
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether Nuitee LiteAPI offers should surface retailRate.total vs suggestedSellingPrice and how mandatoryFees affect refundability.
    const amount = total?.amount ?? rt.offerRetailRate?.amount;
    if (typeof amount !== 'number') continue;
    const currency = total?.currency ?? rt.offerRetailRate?.currency ?? fallbackCurrency;
    const refundTag = firstRate?.cancellationPolicies?.refundableTag;
    rates.push({
      rateKey: rt.offerId,
      roomCode: rt.roomTypeId,
      roomName: rt.name ?? firstRate?.name,
      totalPrice: {
        amount: new Decimal(amount).toFixed(2),
        currency,
      },
      ...(firstRate?.boardType ? { mealPlan: firstRate.boardType } : {}),
      ...(refundTag === 'RFN'
        ? { refundable: true }
        : refundTag === 'NRFN'
          ? { refundable: false }
          : {}),
    });
  }
  if (rates.length === 0) return null;
  return {
    propertyId: hotel.hotelId,
    supplierId: NUITEE_SUPPLIER_ID,
    propertyName: hotel.hotelId,
    rates,
  };
}

export function mapNuiteePrebook(
  originalOfferId: string,
  response: NuiteePrebookResponse,
  fallbackCurrency: string,
): LodgingCheckRateResult {
  const data = response.data;
  return {
    rateKey: data?.prebookId ?? originalOfferId,
    available: Boolean(data?.prebookId),
    priceChanged:
      typeof data?.priceDifferencePercent === 'number' && data.priceDifferencePercent !== 0,
    totalPrice: {
      amount: typeof data?.price === 'number' ? new Decimal(data.price).toFixed(2) : '0.00',
      currency: data?.currency ?? fallbackCurrency,
    },
  };
}

export function buildNuiteeBookRequest(
  prebookId: string,
  request: LodgingBookRequest,
  paymentMethod: 'ACC_CREDIT_CARD' | 'WALLET' | 'CREDIT',
): NuiteeBookRequest {
  const guests = request.guests && request.guests.length > 0 ? request.guests : [request.holder];
  return {
    prebookId,
    clientReference: request.clientReference,
    holder: {
      firstName: request.holder.firstName,
      lastName: request.holder.lastName,
      email: request.holder.email ?? '',
      phone: request.holder.phone ?? '',
    },
    guests: guests.map((g, idx) => ({
      occupancyNumber: idx + 1,
      firstName: g.firstName,
      lastName: g.lastName,
      email: g.email ?? request.holder.email ?? '',
      ...(g.phone ? { phone: g.phone } : {}),
    })),
    payment: {
      method: paymentMethod,
    },
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toUpperCase()) {
    case 'CONFIRMED':
      return 'confirmed';
    case 'CANCELLED':
    case 'CANCELED':
      return 'cancelled';
    case 'PENDING':
      return 'pending';
    default:
      return 'pending';
  }
}

export function mapNuiteeBooking(
  data: NuiteeBookingData,
  fallbackClientRef: string,
  fallbackCurrency: string,
): LodgingBookResult {
  return {
    bookingReference: data.bookingId,
    supplierId: NUITEE_SUPPLIER_ID,
    status: mapStatus(data.status),
    clientReference: data.clientReference ?? fallbackClientRef,
    pmsConfirmation: data.hotelConfirmationCode,
    crsConfirmation: data.supplierBookingId,
    ...(typeof data.price === 'number'
      ? {
          totalPrice: {
            amount: new Decimal(data.price).toFixed(2),
            currency: data.currency ?? fallbackCurrency,
          },
        }
      : {}),
  };
}
