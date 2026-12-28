/**
 * Pure mappers between OCTO Open Standard API wire shapes and OTAIP ActivityAdapter types.
 */

import { createHash } from 'node:crypto';
import Decimal from 'decimal.js';
import type {
  ActivityBookRequest,
  ActivityBookResponse,
  ActivityBookingStatus,
  ActivityCancelResponse,
  ActivityModality,
  ActivityOffer,
  MoneyAmount,
} from '@otaip/core';
import type {
  OctoAvailability,
  OctoBooking,
  OctoBookingStatus,
  OctoModalityKey,
  OctoOption,
  OctoPricing,
  OctoProduct,
  OctoUnit,
  OctoUnitItemRequest,
} from './types.js';

export const OCTO_SUPPLIER_ID = 'octo';

/** Convert OCTO integer minor-unit pricing to a decimal string MoneyAmount using decimal.js. */
export function formatOctoMinorUnits(
  minorAmount: number,
  currency: string,
  precision = 2,
): MoneyAmount {
  const safePrecision = Number.isInteger(precision) && precision >= 0 ? precision : 2;
  const divisor = new Decimal(10).pow(safePrecision);
  return {
    amount: new Decimal(minorAmount).div(divisor).toFixed(safePrecision),
    currency: currency.toUpperCase(),
  };
}

/** Encode composite OCTO booking coordinates into an opaque modalityCode. */
export function encodeOctoModalityCode(key: OctoModalityKey): string {
  return Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');
}

/** Decode an opaque OCTO modalityCode back to option/availability/unit coordinates. */
export function decodeOctoModalityCode(code: string): OctoModalityKey {
  try {
    const parsed = JSON.parse(Buffer.from(code, 'base64url').toString('utf8')) as Partial<OctoModalityKey>;
    if (typeof parsed.optionId !== 'string' || !parsed.optionId) {
      throw new Error('missing optionId');
    }
    if (typeof parsed.defaultUnitId !== 'string' || !parsed.defaultUnitId) {
      throw new Error('missing defaultUnitId');
    }
    return {
      optionId: parsed.optionId,
      defaultUnitId: parsed.defaultUnitId,
      ...(typeof parsed.availabilityId === 'string' && parsed.availabilityId
        ? { availabilityId: parsed.availabilityId }
        : {}),
      ...(typeof parsed.childUnitId === 'string' && parsed.childUnitId
        ? { childUnitId: parsed.childUnitId }
        : {}),
    };
  } catch (err) {
    throw new Error(
      `Invalid OCTO modalityCode: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/**
 * Derive a deterministic UUID string from an idempotencyKey so repeated
 * calls with the same key present the identical OCTO `uuid` idempotency field.
 */
export function deriveOctoBookingUuid(idempotencyKey: string): string {
  const hex = createHash('sha256').update(`octo-booking:${idempotencyKey}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function findUnitPricing(
  unit: OctoUnit | undefined,
  option: OctoOption,
  availability: OctoAvailability | undefined,
): OctoPricing | undefined {
  if (unit && availability?.unitPricing) {
    const matched = availability.unitPricing.find((p) => p.unitId === unit.id);
    if (matched) return matched;
  }
  if (availability?.pricing) return availability.pricing;
  if (unit?.pricingFrom && unit.pricingFrom.length > 0) return unit.pricingFrom[0];
  if (option.pricingFrom && option.pricingFrom.length > 0) return option.pricingFrom[0];
  return undefined;
}

function pickAdultAndChildUnits(option: OctoOption): {
  adult?: OctoUnit;
  child?: OctoUnit;
} {
  const adult =
    option.units.find((u) => u.type.toUpperCase() === 'ADULT') ?? option.units[0];
  const child = option.units.find((u) => u.type.toUpperCase() === 'CHILD');
  return {
    ...(adult ? { adult } : {}),
    ...(child ? { child } : {}),
  };
}

function mapModalityFromOption(
  option: OctoOption,
  availability: OctoAvailability | undefined,
  defaultCurrency: string,
): ActivityModality | undefined {
  const { adult, child } = pickAdultAndChildUnits(option);
  if (!adult) return undefined;

  const adultPricing = findUnitPricing(adult, option, availability);
  if (!adultPricing) {
    // Skip unpriced options rather than fabricating a zero or guessed fare.
    return undefined;
  }

  const childPricing = child ? findUnitPricing(child, option, availability) : undefined;
  const maxPax =
    availability?.maxUnits ??
    availability?.vacancies ??
    option.restrictions.maxUnits ??
    adult.restrictions.maxQuantity ??
    10;

  return {
    code: encodeOctoModalityCode({
      optionId: option.id,
      defaultUnitId: adult.id,
      ...(availability ? { availabilityId: availability.id } : {}),
      ...(child ? { childUnitId: child.id } : {}),
    }),
    name: option.internalName,
    price: formatOctoMinorUnits(
      adultPricing.retail,
      adultPricing.currency || defaultCurrency,
      adultPricing.currencyPrecision,
    ),
    ...(childPricing
      ? {
          childPrice: formatOctoMinorUnits(
            childPricing.retail,
            childPricing.currency || defaultCurrency,
            childPricing.currencyPrecision,
          ),
        }
      : {}),
    maxPax,
    ...(option.availabilityLocalStartTimes.length > 0
      ? { schedule: [...option.availabilityLocalStartTimes] }
      : {}),
  };
}

/**
 * Map an OCTO Product (plus optional fetched availabilities per optionId)
 * to an OTAIP ActivityOffer.
 */
export function mapOctoProductOffer(
  product: OctoProduct,
  availabilitiesByOption: ReadonlyMap<string, readonly OctoAvailability[]>,
  defaultCurrency: string,
): ActivityOffer | undefined {
  const modalities: ActivityModality[] = [];
  for (const option of product.options) {
    const availabilities = availabilitiesByOption.get(option.id) ?? [];
    const availableSlots = availabilities.filter(
      (a) => a.available && a.status !== 'SOLD_OUT' && a.status !== 'CLOSED',
    );
    if (availableSlots.length > 0) {
      for (const slot of availableSlots) {
        const mod = mapModalityFromOption(option, slot, defaultCurrency);
        if (mod) modalities.push(mod);
      }
    } else if (availabilities.length === 0) {
      const mod = mapModalityFromOption(option, undefined, defaultCurrency);
      if (mod) modalities.push(mod);
    }
  }

  if (modalities.length === 0) return undefined;

  // TODO: DOMAIN_QUESTION: [Activities] Confirm how OCTO option.cancellationCutoff (amount + unit before local start time) maps to ActivityCancellationPolicy NOR/NRF and timezone-aware penalty dateFrom values.
  const firstOption = product.options[0];
  const hasCutoff =
    firstOption !== undefined &&
    typeof firstOption.cancellationCutoffAmount === 'number' &&
    firstOption.cancellationCutoffAmount >= 0;

  return {
    activityCode: product.id,
    name: product.title ?? product.internalName,
    description: product.description ?? product.shortDescription ?? product.internalName,
    modalities,
    duration: product.duration ?? '',
    location: {
      latitude: product.latitude ?? 0,
      longitude: product.longitude ?? 0,
    },
    images: [
      ...(product.coverImageUrl ? [product.coverImageUrl] : []),
      ...(product.bannerImageUrl && product.bannerImageUrl !== product.coverImageUrl
        ? [product.bannerImageUrl]
        : []),
    ],
    cancellationPolicy: hasCutoff ? 'NOR' : 'NRF',
  };
}

/** Build OCTO `unitItems` from an OTAIP ActivityBookRequest and decoded modality coordinates. */
export function buildOctoUnitItems(
  request: ActivityBookRequest,
  key: OctoModalityKey,
): OctoUnitItemRequest[] {
  return request.paxes.map((pax, index) => {
    const unitId = key.childUnitId && pax.age < 18 ? key.childUnitId : key.defaultUnitId;
    return {
      unitId,
      resellerReference: `${request.clientReference}-${index + 1}`,
    };
  });
}

export function mapOctoBookingStatus(status: OctoBookingStatus): ActivityBookingStatus {
  switch (status) {
    case 'CONFIRMED':
    case 'REDEEMED':
      return 'CONFIRMED';
    case 'ON_HOLD':
    case 'PENDING':
      return 'PRECONFIRMED';
    case 'CANCELLED':
    case 'EXPIRED':
      return 'CANCELLED';
    default:
      return status;
  }
}

function extractVoucherUrl(booking: OctoBooking): string | undefined {
  const delivery = booking.voucher?.deliveryOptions?.find(
    (opt) => opt.deliveryFormat === 'PDF_URL',
  );
  if (delivery) return delivery.deliveryValue;
  for (const item of booking.unitItems) {
    const itemPdf = item.ticket?.deliveryOptions?.find(
      (opt) => opt.deliveryFormat === 'PDF_URL',
    );
    if (itemPdf) return itemPdf.deliveryValue;
  }
  return undefined;
}

export function mapOctoBookingResponse(
  booking: OctoBooking,
  fallbackClientRef = '',
): ActivityBookResponse {
  const voucherUrl = extractVoucherUrl(booking);
  return {
    bookingReference: booking.uuid,
    status: mapOctoBookingStatus(booking.status),
    clientReference: booking.resellerReference ?? fallbackClientRef,
    ...(voucherUrl ? { voucherUrl } : {}),
  };
}

export function mapOctoCancelResponse(booking: OctoBooking): ActivityCancelResponse {
  return {
    status: mapOctoBookingStatus(booking.status) === 'CANCELLED' ? 'CANCELLED' : booking.status,
    cancellationReference: booking.uuid,
  };
}
