/**
 * Pure mappers for Tiqets Distributor API v2.10.0.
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
  TiqetsModalityKey,
  TiqetsOrderCreateRequest,
  TiqetsOrderDetailResponse,
  TiqetsProduct,
} from './types.js';

export const TIQETS_SUPPLIER_ID = 'tiqets';

export function encodeTiqetsModalityCode(key: TiqetsModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeTiqetsModalityCode(code: string): TiqetsModalityKey {
  try {
    const parsed = JSON.parse(
      Buffer.from(code, 'base64url').toString('utf8'),
    ) as Partial<TiqetsModalityKey>;
    if (typeof parsed.adultVariantId !== 'number' || !Number.isFinite(parsed.adultVariantId)) {
      throw new Error('missing numeric adultVariantId');
    }
    return {
      adultVariantId: parsed.adultVariantId,
      ...(typeof parsed.childVariantId === 'number'
        ? { childVariantId: parsed.childVariantId }
        : {}),
      ...(typeof parsed.timeslot === 'string' && parsed.timeslot
        ? { timeslot: parsed.timeslot }
        : {}),
    };
  } catch (err) {
    throw new Error(
      `Invalid Tiqets modalityCode: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export function mapTiqetsProductsToOffers(
  products: readonly TiqetsProduct[],
  fallbackCurrency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const product of products) {
    if (product.price === undefined) continue;
    const currency = (product.currency ?? fallbackCurrency).toUpperCase();
    const isFreeCancel = (product.cancellation ?? '').toLowerCase().includes('free');
    const images: string[] = [];
    for (const img of product.images ?? []) {
      const url = img.large ?? img.medium ?? img.small;
      if (url) images.push(url);
    }

    // TODO: DOMAIN_QUESTION: [Activities] Confirm Tiqets cancellation window/policy mapping to NOR/NRF and product variant pricing resolution (per-variant vs headline price).
    offers.push({
      activityCode: String(product.id),
      name: product.title ?? String(product.id),
      description: product.summary ?? product.tagline ?? product.title ?? String(product.id),
      modalities: [
        {
          code: encodeTiqetsModalityCode({ adultVariantId: product.id }),
          name: product.title ?? String(product.id),
          price: { amount: new Decimal(product.price).toFixed(2), currency },
          maxPax: 10,
        },
      ],
      duration: '',
      location: {
        latitude: product.geolocation?.lat ?? 0,
        longitude: product.geolocation?.lng ?? 0,
      },
      images,
      cancellationPolicy: isFreeCancel ? 'NOR' : 'NRF',
    });
  }
  return offers;
}

export function buildTiqetsOrderCreateRequest(
  request: ActivityBookRequest,
  key: TiqetsModalityKey,
  email: string,
): TiqetsOrderCreateRequest {
  const productId = Number(request.activityCode);
  if (!Number.isFinite(productId)) {
    throw new Error(`Invalid Tiqets numeric product_id: ${request.activityCode}`);
  }
  const adults = request.paxes.filter((p) => p.age >= 18).length;
  const children = request.paxes.filter((p) => p.age < 18).length;
  const variants: Array<{ variant_id: number; count: number }> = [];
  if (adults > 0) {
    variants.push({ variant_id: key.adultVariantId, count: adults });
  }
  if (children > 0) {
    variants.push({
      variant_id: key.childVariantId ?? key.adultVariantId,
      count: children,
    });
  }
  if (variants.length === 0) {
    variants.push({ variant_id: key.adultVariantId, count: 1 });
  }

  return {
    product_id: productId,
    day: request.date,
    ...(key.timeslot ? { timeslot: key.timeslot } : {}),
    variants,
    customer_details: {
      firstname: request.holder.name,
      lastname: request.holder.surname,
      email,
    },
    external_reference: request.clientReference,
  };
}

export function mapTiqetsOrderStatus(status: string): ActivityBookingStatus {
  switch (status.toLowerCase()) {
    case 'done':
    case 'confirmed':
      return 'CONFIRMED';
    case 'new':
    case 'pending':
      return 'PRECONFIRMED';
    case 'cancelled':
    case 'canceled':
      return 'CANCELLED';
    default:
      return status.toUpperCase();
  }
}

export function mapTiqetsOrderDetail(
  detail: TiqetsOrderDetailResponse,
  voucherUrl?: string,
): ActivityBookResponse {
  return {
    bookingReference: detail.order_reference_id,
    status: mapTiqetsOrderStatus(detail.order_status),
    clientReference: detail.external_reference ?? detail.order_reference_id,
    ...(voucherUrl ? { voucherUrl } : {}),
  };
}

export function mapTiqetsCancelResponse(
  orderReferenceId: string,
  success: boolean,
): ActivityCancelResponse {
  return {
    status: success ? 'CANCELLED' : 'FAILED',
    cancellationReference: orderReferenceId,
  };
}
