/**
 * Pure mappers for Musement Partner API v3.5.0.
 */

import Decimal from 'decimal.js';
import type {
  ActivityBookResponse,
  ActivityBookingStatus,
  ActivityCancelResponse,
  ActivityOffer,
} from '@otaip/core';
import type {
  MusementActivity,
  MusementModalityKey,
  MusementOrder,
} from './types.js';

export const MUSEMENT_SUPPLIER_ID = 'musement';

export function encodeMusementModalityCode(key: MusementModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeMusementModalityCode(code: string): MusementModalityKey {
  try {
    const parsed = JSON.parse(
      Buffer.from(code, 'base64url').toString('utf8'),
    ) as Partial<MusementModalityKey>;
    if (typeof parsed.productIdentifier !== 'string' || !parsed.productIdentifier) {
      throw new Error('missing productIdentifier');
    }
    return {
      productIdentifier: parsed.productIdentifier,
      ...(typeof parsed.language === 'string' && parsed.language
        ? { language: parsed.language }
        : {}),
      ...(typeof parsed.pickup === 'string' && parsed.pickup
        ? { pickup: parsed.pickup }
        : {}),
    };
  } catch {
    return { productIdentifier: code };
  }
}

export function mapMusementActivitiesToOffers(
  activities: readonly MusementActivity[],
  fallbackCurrency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const act of activities) {
    if (!act.retail_price) continue;
    const currency = (act.retail_price.currency || fallbackCurrency).toUpperCase();
    // TODO: DOMAIN_QUESTION: [Activities] Confirm Musement refund-policies endpoint evaluation and mapping of free_cancellation + refund cutoffs to NOR/NRF.
    offers.push({
      activityCode: act.uuid,
      name: act.title ?? act.uuid,
      description: act.description ?? act.about ?? act.title ?? act.uuid,
      modalities: [
        {
          code: encodeMusementModalityCode({ productIdentifier: act.uuid }),
          name: act.title ?? act.uuid,
          price: {
            amount: new Decimal(act.retail_price.value).toFixed(2),
            currency,
          },
          maxPax: 10,
        },
      ],
      duration: act.duration ?? '',
      location: {
        latitude: act.latitude ?? 0,
        longitude: act.longitude ?? 0,
      },
      images: act.cover_image_url ? [act.cover_image_url] : [],
      cancellationPolicy: act.free_cancellation ? 'NOR' : 'NRF',
    });
  }
  return offers;
}

export function mapMusementOrderStatus(status: string): ActivityBookingStatus {
  switch (status.toUpperCase()) {
    case 'OK':
      return 'CONFIRMED';
    case 'PENDING':
    case 'REFUND_STARTED':
      return 'PRECONFIRMED';
    case 'REFUNDED':
    case 'KO':
      return 'CANCELLED';
    default:
      return status.toUpperCase();
  }
}

export function mapMusementOrder(
  order: MusementOrder,
  fallbackClientRef = '',
): ActivityBookResponse {
  return {
    bookingReference: order.uuid,
    status: mapMusementOrderStatus(order.status),
    clientReference: order.identifier ?? fallbackClientRef,
  };
}

export function parseMusementOrderRef(bookingReference: string): {
  orderUuid: string;
  orderItemUuid?: string;
} {
  const sep = bookingReference.indexOf('::');
  if (sep < 0) return { orderUuid: bookingReference };
  return {
    orderUuid: bookingReference.slice(0, sep),
    orderItemUuid: bookingReference.slice(sep + 2),
  };
}

export function mapMusementCancelResponse(orderReference: string): ActivityCancelResponse {
  return {
    status: 'CANCELLED',
    cancellationReference: orderReference,
  };
}
