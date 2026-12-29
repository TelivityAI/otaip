/**
 * Pure mappers for FareHarbor External API v1.
 */

import Decimal from 'decimal.js';
import type {
  ActivityBookResponse,
  ActivityBookingStatus,
  ActivityCancelResponse,
  ActivityOffer,
} from '@otaip/core';
import type {
  FareHarborBooking,
  FareHarborItem,
  FareHarborModalityKey,
} from './types.js';

export const FAREHARBOR_SUPPLIER_ID = 'fareharbor';

export function encodeFareHarborModalityCode(key: FareHarborModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

export function decodeFareHarborModalityCode(
  code: string,
  fallbackCompanyShortname?: string,
): FareHarborModalityKey {
  try {
    const parsed = JSON.parse(
      Buffer.from(code, 'base64url').toString('utf8'),
    ) as Partial<FareHarborModalityKey>;
    if (
      typeof parsed.availabilityPk !== 'number' ||
      typeof parsed.customerTypeRatePk !== 'number'
    ) {
      throw new Error('missing numeric availabilityPk/customerTypeRatePk');
    }
    const companyShortname =
      typeof parsed.companyShortname === 'string' && parsed.companyShortname
        ? parsed.companyShortname
        : fallbackCompanyShortname;
    if (!companyShortname) {
      throw new Error('missing companyShortname');
    }
    return {
      companyShortname,
      availabilityPk: parsed.availabilityPk,
      customerTypeRatePk: parsed.customerTypeRatePk,
    };
  } catch (err) {
    throw new Error(
      `Invalid FareHarbor modalityCode: ${err instanceof Error ? err.message : 'parse error'}`,
    );
  }
}

export function parseFareHarborBookingRef(
  bookingReference: string,
  fallbackCompanyShortname?: string,
): { companyShortname: string; bookingUuid: string } {
  const sep = bookingReference.indexOf('::');
  if (sep >= 0) {
    return {
      companyShortname: bookingReference.slice(0, sep),
      bookingUuid: bookingReference.slice(sep + 2),
    };
  }
  if (!fallbackCompanyShortname) {
    throw new Error(
      'FareHarbor bookingReference must be formatted as <companyShortname>::<bookingUuid> when defaultCompanyShortname is unset',
    );
  }
  return { companyShortname: fallbackCompanyShortname, bookingUuid: bookingReference };
}

export function mapFareHarborItemsToOffers(
  items: readonly FareHarborItem[],
  companyShortname: string,
  currency: string,
): ActivityOffer[] {
  const offers: ActivityOffer[] = [];
  for (const item of items) {
    const proto = item.customer_prototypes?.[0];
    if (!proto) continue;
    // TODO: DOMAIN_QUESTION: [Activities] Confirm FareHarbor currency minor-unit exponent (0-decimal vs 2-decimal currencies) and tax-inclusive vs tax-exclusive price selection (`total` vs `total_including_tax`).
    const rawMinor = proto.total_including_tax ?? proto.total;
    if (rawMinor === undefined) continue;
    // TODO: DOMAIN_QUESTION: [Activities] Confirm FareHarbor `effective_cancellation_policy` cutoff mapping to NOR/NRF.
    const cancellationPolicy =
      item.effective_cancellation_policy?.type === 'non-refundable' ? 'NRF' : 'NOR';
    offers.push({
      activityCode: `${companyShortname}::${item.pk}`,
      name: item.name ?? item.headline ?? String(item.pk),
      description:
        item.description_text ?? item.description ?? item.headline ?? item.name ?? String(item.pk),
      modalities: [
        {
          code: encodeFareHarborModalityCode({
            companyShortname,
            availabilityPk: item.pk,
            customerTypeRatePk: proto.pk,
          }),
          name: proto.display_name ?? item.name ?? String(proto.pk),
          price: {
            amount: new Decimal(rawMinor).div(100).toFixed(2),
            currency: currency.toUpperCase(),
          },
          maxPax: 10,
        },
      ],
      duration: '',
      location: {
        latitude: item.primary_location?.latitude ?? 0,
        longitude: item.primary_location?.longitude ?? 0,
      },
      images: item.image_cdn_url
        ? [item.image_cdn_url]
        : (item.images ?? []).map((i) => i.image_cdn_url).filter((u): u is string => Boolean(u)),
      cancellationPolicy,
    });
  }
  return offers;
}

export function mapFareHarborStatus(status: string): ActivityBookingStatus {
  switch (status.toLowerCase()) {
    case 'booked':
    case 'rebooked':
      return 'CONFIRMED';
    case 'cancelled':
      return 'CANCELLED';
    default:
      return status.toUpperCase();
  }
}

export function mapFareHarborBooking(
  booking: FareHarborBooking,
  fallbackClientRef = '',
): ActivityBookResponse {
  const shortname = booking.company?.shortname;
  return {
    bookingReference: shortname ? `${shortname}::${booking.uuid}` : booking.uuid,
    status: mapFareHarborStatus(booking.status),
    clientReference: booking.external_id ?? fallbackClientRef,
  };
}

export function mapFareHarborCancelResponse(booking: FareHarborBooking): ActivityCancelResponse {
  return {
    status: mapFareHarborStatus(booking.status),
    cancellationReference: booking.display_id ?? booking.uuid,
  };
}
