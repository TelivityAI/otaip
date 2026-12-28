/**
 * Pure mappers for Viator Partner API v2.0.
 */

import Decimal from 'decimal.js';
import type {
  ActivityBookRequest,
  ActivityBookResponse,
  ActivityBookingStatus,
  ActivityCancelResponse,
  ActivityOffer,
} from '@otaip/core';
import type {
  ViatorBookRequest,
  ViatorBookingResponse,
  ViatorCancelResponse,
  ViatorModalityKey,
  ViatorPaxMixItem,
  ViatorProductDuration,
  ViatorProductSummary,
} from './types.js';

export const VIATOR_SUPPLIER_ID = 'viator';

export function formatViatorAmount(amount: number, currency: string): {
  amount: string;
  currency: string;
} {
  return {
    amount: new Decimal(amount).toFixed(2),
    currency: currency.toUpperCase(),
  };
}

export function encodeViatorModalityCode(key: ViatorModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeViatorModalityCode(code: string): ViatorModalityKey {
  try {
    const parsed = JSON.parse(Buffer.from(code, 'base64url').toString('utf8')) as Partial<ViatorModalityKey>;
    return {
      ...(typeof parsed.productOptionCode === 'string' && parsed.productOptionCode
        ? { productOptionCode: parsed.productOptionCode }
        : {}),
      ...(typeof parsed.startTime === 'string' && parsed.startTime
        ? { startTime: parsed.startTime }
        : {}),
    };
  } catch {
    return { productOptionCode: code };
  }
}

function formatDuration(duration?: ViatorProductDuration): string {
  if (!duration) return '';
  if (duration.fixedDurationInMinutes !== undefined) {
    return `PT${duration.fixedDurationInMinutes}M`;
  }
  if (duration.variableDurationFromMinutes !== undefined) {
    return `PT${duration.variableDurationFromMinutes}M`;
  }
  return '';
}

export function mapViatorProductsToOffers(
  products: readonly ViatorProductSummary[],
  fallbackCurrency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const product of products) {
    const fromPrice = product.pricing?.summary?.fromPrice;
    if (fromPrice === undefined) continue;
    const currency = product.pricing?.currency ?? fallbackCurrency;
    const isFreeCancellation = Boolean(product.flags?.includes('FREE_CANCELLATION'));
    const images: string[] = [];
    for (const img of product.images ?? []) {
      const url = img.variants?.[0]?.url;
      if (url) images.push(url);
    }

    // TODO: DOMAIN_QUESTION: [Activities] Confirm Viator merchant vs affiliate retail pricing (RRP vs partnerNetFromPrice) and cancellationPolicy refund schedule mapping beyond FREE_CANCELLATION flag.
    offers.push({
      activityCode: product.productCode,
      name: product.title ?? product.productCode,
      description: product.description ?? product.title ?? product.productCode,
      modalities: [
        {
          code: encodeViatorModalityCode({ productOptionCode: 'DEFAULT' }),
          name: product.title ?? product.productCode,
          price: formatViatorAmount(fromPrice, currency),
          maxPax: 10,
        },
      ],
      duration: formatDuration(product.duration),
      location: { latitude: 0, longitude: 0 },
      images,
      cancellationPolicy: isFreeCancellation ? 'NOR' : 'NRF',
    });
  }
  return offers;
}

export function buildViatorPaxMix(paxes: readonly { age: number }[]): ViatorPaxMixItem[] {
  let adults = 0;
  let children = 0;
  let infants = 0;
  for (const pax of paxes) {
    if (pax.age < 4) infants += 1;
    else if (pax.age < 18) children += 1;
    else adults += 1;
  }
  const mix: ViatorPaxMixItem[] = [];
  if (adults > 0) mix.push({ ageBand: 'ADULT', numberOfTravelers: adults });
  if (children > 0) mix.push({ ageBand: 'CHILD', numberOfTravelers: children });
  if (infants > 0) mix.push({ ageBand: 'INFANT', numberOfTravelers: infants });
  return mix.length > 0 ? mix : [{ ageBand: 'TRAVELER', numberOfTravelers: 1 }];
}

export function buildViatorBookRequest(
  request: ActivityBookRequest,
  currency: string,
  defaultEmail: string,
  defaultPhone: string,
): ViatorBookRequest {
  const key = decodeViatorModalityCode(request.modalityCode);
  return {
    productCode: request.activityCode,
    ...(key.productOptionCode ? { productOptionCode: key.productOptionCode } : {}),
    travelDate: request.date,
    ...(key.startTime ? { startTime: key.startTime } : {}),
    currency,
    paxMix: buildViatorPaxMix(request.paxes),
    bookerInfo: {
      firstName: request.holder.name,
      lastName: request.holder.surname,
    },
    communication: {
      email: defaultEmail,
      phone: defaultPhone,
    },
    partnerBookingRef: request.clientReference,
  };
}

export function mapViatorBookingStatus(status?: string): ActivityBookingStatus {
  switch ((status ?? '').toUpperCase()) {
    case 'CONFIRMED':
      return 'CONFIRMED';
    case 'PENDING':
    case 'IN_PROGRESS':
    case 'ON_HOLD':
      return 'PRECONFIRMED';
    case 'CANCELED':
    case 'CANCELLED':
      return 'CANCELLED';
    default:
      return status ?? 'UNKNOWN';
  }
}

export function mapViatorBookingResponse(
  res: ViatorBookingResponse,
  fallbackClientRef = '',
): ActivityBookResponse {
  return {
    bookingReference: res.bookingRef ?? res.partnerBookingRef ?? fallbackClientRef,
    status: mapViatorBookingStatus(res.status),
    clientReference: res.partnerBookingRef ?? fallbackClientRef,
    ...(res.voucherInfo?.url ? { voucherUrl: res.voucherInfo.url } : {}),
  };
}

export function mapViatorCancelResponse(res: ViatorCancelResponse): ActivityCancelResponse {
  const upper = res.status.toUpperCase();
  return {
    status: upper === 'ACCEPTED' || upper === 'CANCELED' || upper === 'CANCELLED' ? 'CANCELLED' : res.status,
    cancellationReference: res.bookingId,
  };
}
