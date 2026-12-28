/**
 * Pure mappers between Apaleo PMS API v1 and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type { ApaleoChannelCode } from './config.js';
import type {
  ApaleoBookingCreatedResponse,
  ApaleoCreateBookingRequest,
  ApaleoOffer,
  ApaleoReservationModel,
  ApaleoStayOffersResponse,
} from './types.js';

export const APALEO_SUPPLIER_ID = 'apaleo';

export interface ApaleoRateKeySlice {
  readonly ratePlanId: string;
  readonly amount: string;
  readonly currency: string;
}

export interface ApaleoRateKeyParts {
  readonly propertyId: string;
  readonly arrival: string;
  readonly departure: string;
  readonly adults: number;
  readonly childrenAges?: readonly number[];
  readonly slices: readonly ApaleoRateKeySlice[];
}

export function encodeApaleoRateKey(parts: ApaleoRateKeyParts): string {
  return `apl:${Buffer.from(JSON.stringify(parts), 'utf8').toString('base64url')}`;
}

export function decodeApaleoRateKey(rateKey: string): ApaleoRateKeyParts {
  if (!rateKey.startsWith('apl:')) {
    throw new Error('Invalid Apaleo rateKey format');
  }
  const raw = Buffer.from(rateKey.slice(4), 'base64url').toString('utf8');
  let parsed: ApaleoRateKeyParts;
  try {
    parsed = JSON.parse(raw) as ApaleoRateKeyParts;
  } catch {
    throw new Error('Invalid Apaleo rateKey payload');
  }
  if (
    !parsed.propertyId ||
    !parsed.arrival ||
    !parsed.departure ||
    !Number.isInteger(parsed.adults) ||
    parsed.adults <= 0 ||
    !Array.isArray(parsed.slices) ||
    parsed.slices.length === 0
  ) {
    throw new Error('Invalid Apaleo rateKey: missing required stay components');
  }
  return parsed;
}

function isOfferRefundable(offer: ApaleoOffer): boolean | undefined {
  const feeAmount = offer.cancellationFee?.fee?.amount;
  if (feeAmount === undefined) return undefined;
  return new Decimal(String(feeAmount)).lte(0);
}

export function mapApaleoOffers(
  response: ApaleoStayOffersResponse,
  adults: number,
  childrenAges?: readonly number[],
): LodgingPropertyOffer[] {
  const rates: LodgingRateSummary[] = [];
  for (const offer of response.offers) {
    if (offer.availableUnits <= 0 || offer.timeSlices.length === 0) continue;
    const slices: ApaleoRateKeySlice[] = offer.timeSlices.map((s) => ({
      ratePlanId: offer.ratePlan.id,
      amount: new Decimal(String(s.totalGrossAmount.amount)).toFixed(2),
      currency: s.totalGrossAmount.currency,
    }));
    const refundable = isOfferRefundable(offer);
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether Apaleo totalGrossAmount vs cityTaxes/fees should be exposed separately for corporate billing and cancellation penalty bases.
    rates.push({
      rateKey: encodeApaleoRateKey({
        propertyId: response.property.id,
        arrival: offer.arrival,
        departure: offer.departure,
        adults,
        ...(childrenAges?.length ? { childrenAges } : {}),
        slices,
      }),
      roomCode: offer.unitGroup.code || offer.unitGroup.id,
      roomName: offer.unitGroup.name || offer.ratePlan.name,
      totalPrice: {
        amount: new Decimal(String(offer.totalGrossAmount.amount)).toFixed(2),
        currency: offer.totalGrossAmount.currency,
      },
      ...(refundable !== undefined ? { refundable } : {}),
    });
  }
  if (rates.length === 0) return [];
  return [
    {
      propertyId: response.property.id,
      supplierId: APALEO_SUPPLIER_ID,
      propertyName: response.property.name || response.property.code || response.property.id,
      rates,
    },
  ];
}

export function buildApaleoCreateBooking(
  parts: ApaleoRateKeyParts,
  request: LodgingBookRequest,
  channelCode: ApaleoChannelCode,
): ApaleoCreateBookingRequest {
  const person = {
    firstName: request.holder.firstName,
    lastName: request.holder.lastName,
    ...(request.holder.email ? { email: request.holder.email } : {}),
    ...(request.holder.phone ? { phone: request.holder.phone } : {}),
  };

  return {
    booker: person,
    transactionReference: request.clientReference,
    reservations: [
      {
        arrival: parts.arrival,
        departure: parts.departure,
        adults: parts.adults,
        ...(parts.childrenAges?.length ? { childrenAges: parts.childrenAges } : {}),
        externalCode: request.clientReference,
        channelCode,
        primaryGuest: person,
        timeSlices: parts.slices.map((s) => ({
          ratePlanId: s.ratePlanId,
          totalAmount: {
            amount: new Decimal(s.amount).toNumber(),
            currency: s.currency,
          },
        })),
      },
    ],
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'confirmed':
    case 'inhouse':
    case 'checkedout':
      return 'confirmed';
    case 'canceled':
    case 'cancelled':
      return 'cancelled';
    case 'noshow':
      return 'failed';
    default:
      return 'pending';
  }
}

export function mapApaleoBookingCreated(
  res: ApaleoBookingCreatedResponse,
  clientReference: string,
): LodgingBookResult {
  const reservationId = res.reservationIds[0]?.id ?? res.id;
  return {
    bookingReference: reservationId,
    supplierId: APALEO_SUPPLIER_ID,
    status: 'confirmed',
    clientReference,
    pmsConfirmation: res.id,
  };
}

export function mapApaleoReservation(res: ApaleoReservationModel): LodgingBookResult {
  return {
    bookingReference: res.id,
    supplierId: APALEO_SUPPLIER_ID,
    status: mapStatus(res.status),
    clientReference: res.externalCode ?? '',
    pmsConfirmation: res.bookingId,
    totalPrice: {
      amount: new Decimal(String(res.totalGrossAmount.amount)).toFixed(2),
      currency: res.totalGrossAmount.currency,
    },
  };
}
