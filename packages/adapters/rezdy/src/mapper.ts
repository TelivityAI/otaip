/**
 * Pure mappers for Rezdy Agent API v1.
 */

import Decimal from 'decimal.js';
import type {
  ActivityBookResponse,
  ActivityBookingStatus,
  ActivityCancelResponse,
  ActivityOffer,
} from '@otaip/core';
import type { RezdyBooking, RezdyModalityKey, RezdyProduct } from './types.js';

export const REZDY_SUPPLIER_ID = 'rezdy';

export function encodeRezdyModalityCode(key: RezdyModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeRezdyModalityCode(code: string): RezdyModalityKey {
  try {
    const parsed = JSON.parse(
      Buffer.from(code, 'base64url').toString('utf8'),
    ) as Partial<RezdyModalityKey>;
    if (typeof parsed.optionLabel !== 'string' || !parsed.optionLabel) {
      throw new Error('missing optionLabel');
    }
    return {
      optionLabel: parsed.optionLabel,
      ...(typeof parsed.startTimeLocal === 'string' && parsed.startTimeLocal
        ? { startTimeLocal: parsed.startTimeLocal }
        : {}),
    };
  } catch {
    return { optionLabel: code || 'Adult' };
  }
}

export function mapRezdyProductsToOffers(
  products: readonly RezdyProduct[],
  fallbackCurrency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const product of products) {
    const currency = (product.currency ?? fallbackCurrency).toUpperCase();
    const firstOption = product.priceOptions?.[0];
    const amount = firstOption?.price ?? product.advertisedPrice;
    if (amount === undefined) continue;
    const optionLabel = firstOption?.label ?? 'Adult';
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Rezdy free-text `terms` / `generalTerms` cancellation policy normalization and automated payment refund rules.
    offers.push({
      activityCode: product.productCode,
      name: product.name ?? product.productCode,
      description:
        product.shortDescription ?? product.description ?? product.name ?? product.productCode,
      modalities: [
        {
          code: encodeRezdyModalityCode({ optionLabel }),
          name: optionLabel,
          price: {
            amount: new Decimal(amount).toFixed(2),
            currency,
          },
          maxPax: product.quantityRequiredMax ?? 10,
        },
      ],
      duration: '',
      location: {
        latitude: product.locationAddress?.latitude ?? 0,
        longitude: product.locationAddress?.longitude ?? 0,
      },
      images: (product.images ?? [])
        .map((img) => img.largeSizeUrl ?? img.itemUrl ?? img.mediumSizeUrl)
        .filter((u): u is string => Boolean(u)),
      cancellationPolicy: 'NRF',
    });
  }
  return offers;
}

export function mapRezdyBookingStatus(status: string): ActivityBookingStatus {
  switch (status.toUpperCase()) {
    case 'CONFIRMED':
      return 'CONFIRMED';
    case 'PROCESSING':
    case 'NEW':
    case 'ON_HOLD':
    case 'PENDING_SUPPLIER':
    case 'PENDING_CUSTOMER':
      return 'PRECONFIRMED';
    case 'CANCELLED':
    case 'ABANDONED_CART':
      return 'CANCELLED';
    default:
      return status.toUpperCase();
  }
}

export function mapRezdyBooking(
  booking: RezdyBooking,
  fallbackClientRef = '',
): ActivityBookResponse {
  return {
    bookingReference: booking.orderNumber,
    status: mapRezdyBookingStatus(booking.status),
    clientReference: booking.resellerReference ?? fallbackClientRef,
  };
}

export function mapRezdyCancelResponse(booking: RezdyBooking): ActivityCancelResponse {
  return {
    status: mapRezdyBookingStatus(booking.status),
    cancellationReference: booking.orderNumber,
  };
}
