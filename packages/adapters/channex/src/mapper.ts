/**
 * Pure mappers between Channex.io Public API v1 and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type {
  ChannexBookingAttributes,
  ChannexBookingResource,
  ChannexBookingShortResource,
  ChannexBookingWrite,
  ChannexRatePlanResource,
  ChannexRestrictionValues,
} from './types.js';

export const CHANNEX_SUPPLIER_ID = 'channex';

export interface ChannexRateKeyParts {
  readonly propertyId: string;
  readonly roomTypeId: string;
  readonly ratePlanId: string;
  readonly arrivalDate: string;
  readonly departureDate: string;
  readonly adults: number;
  readonly children: number;
  readonly currency: string;
  readonly days: Readonly<Record<string, string>>;
}

export function encodeChannexRateKey(parts: ChannexRateKeyParts): string {
  const daysStr = Object.entries(parts.days)
    .map(([d, v]) => `${d}=${v}`)
    .join(',');
  return [
    'chx',
    encodeURIComponent(parts.propertyId),
    encodeURIComponent(parts.roomTypeId),
    encodeURIComponent(parts.ratePlanId),
    parts.arrivalDate,
    parts.departureDate,
    String(parts.adults),
    String(parts.children),
    parts.currency,
    encodeURIComponent(daysStr),
  ].join(':');
}

export function decodeChannexRateKey(rateKey: string): ChannexRateKeyParts {
  const segs = rateKey.split(':');
  if (segs.length !== 10 || segs[0] !== 'chx') {
    throw new Error('Invalid Channex rateKey format');
  }
  const propertyId = decodeURIComponent(segs[1] ?? '');
  const roomTypeId = decodeURIComponent(segs[2] ?? '');
  const ratePlanId = decodeURIComponent(segs[3] ?? '');
  const arrivalDate = segs[4] ?? '';
  const departureDate = segs[5] ?? '';
  const adults = Number(segs[6]);
  const children = Number(segs[7]);
  const currency = segs[8] ?? 'USD';
  const rawDays = decodeURIComponent(segs[9] ?? '');
  const days: Record<string, string> = {};
  if (rawDays) {
    for (const pair of rawDays.split(',')) {
      const [k, v] = pair.split('=');
      if (k && v) days[k] = v;
    }
  }
  if (!propertyId || !roomTypeId || !ratePlanId || !arrivalDate || !departureDate || !Number.isInteger(adults) || adults <= 0) {
    throw new Error('Invalid Channex rateKey: malformed component');
  }
  return { propertyId, roomTypeId, ratePlanId, arrivalDate, departureDate, adults, children, currency, days };
}

export function listStayDates(checkIn: string, checkOut: string): string[] {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  const dates: string[] = [];
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return dates;
  }
  const cur = new Date(start.getTime());
  while (cur < end && dates.length < 366) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function mapChannexOffers(
  propertyId: string,
  ratePlans: readonly ChannexRatePlanResource[],
  restrictions: Readonly<Record<string, Readonly<Record<string, ChannexRestrictionValues>>>>,
  checkIn: string,
  checkOut: string,
  adults: number,
  children: number,
  fallbackCurrency: string,
): LodgingPropertyOffer[] {
  const stayDates = listStayDates(checkIn, checkOut);
  if (stayDates.length === 0) return [];

  const rates: LodgingRateSummary[] = [];
  for (const plan of ratePlans) {
    const planDays = restrictions[plan.id];
    const roomTypeId = plan.relationships?.room_type?.data?.id ?? plan.id;
    if (!planDays) continue;

    let total = new Decimal(0);
    const days: Record<string, string> = {};
    let sellable = true;

    for (const date of stayDates) {
      const entry = planDays[date];
      if (!entry || entry.stop_sell || entry.rate === undefined || entry.rate === null) {
        sellable = false;
        break;
      }
      if (typeof entry.availability === 'number' && entry.availability <= 0) {
        sellable = false;
        break;
      }
      const nightRate = new Decimal(String(entry.rate)).toFixed(2);
      days[date] = nightRate;
      total = total.plus(new Decimal(nightRate));
    }
    if (!sellable) continue;

    const currency = plan.attributes.currency || fallbackCurrency;
    // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether Channex.io rate-plan prices are tax-inclusive or net before applying markup or cancellation penalties.
    rates.push({
      rateKey: encodeChannexRateKey({
        propertyId,
        roomTypeId,
        ratePlanId: plan.id,
        arrivalDate: checkIn,
        departureDate: checkOut,
        adults,
        children,
        currency,
        days,
      }),
      roomCode: roomTypeId,
      roomName: plan.attributes.title,
      totalPrice: { amount: total.toFixed(2), currency },
    });
  }

  if (rates.length === 0) return [];
  return [
    {
      propertyId,
      supplierId: CHANNEX_SUPPLIER_ID,
      propertyName: propertyId,
      rates,
    },
  ];
}

export function buildChannexBookingCreate(
  parts: ChannexRateKeyParts,
  request: LodgingBookRequest,
  otaName: string,
): ChannexBookingWrite {
  return {
    property_id: parts.propertyId,
    arrival_date: parts.arrivalDate,
    departure_date: parts.departureDate,
    ota_name: otaName,
    ota_reservation_code: request.clientReference,
    currency: parts.currency,
    customer: {
      name: request.holder.firstName,
      surname: request.holder.lastName,
      ...(request.holder.email ? { mail: request.holder.email } : {}),
      ...(request.holder.phone ? { phone: request.holder.phone } : {}),
    },
    rooms: [
      {
        room_type_id: parts.roomTypeId,
        rate_plan_id: parts.ratePlanId,
        days: parts.days,
        occupancy: {
          adults: parts.adults,
          children: parts.children,
          infants: 0,
        },
      },
    ],
  };
}

export function buildChannexCancelUpdate(
  existing: ChannexBookingAttributes,
  fallbackOtaName: string,
  fallbackCurrency: string,
): ChannexBookingWrite {
  return {
    status: 'cancelled',
    property_id: existing.property_id ?? '',
    arrival_date: existing.arrival_date ?? '',
    departure_date: existing.departure_date ?? '',
    ota_name: existing.ota_name ?? fallbackOtaName,
    ...(existing.ota_reservation_code
      ? { ota_reservation_code: existing.ota_reservation_code }
      : {}),
    currency: existing.currency ?? fallbackCurrency,
    customer: existing.customer ?? {},
    rooms: (existing.rooms ?? []).map((r) => ({
      room_type_id: r.room_type_id ?? '',
      rate_plan_id: r.rate_plan_id ?? '',
      days: r.days ?? {},
      occupancy: {
        adults: r.occupancy?.adults ?? 1,
        children: r.occupancy?.children ?? 0,
        infants: r.occupancy?.infants ?? 0,
      },
    })),
  };
}

function mapStatus(status: string | undefined): LodgingBookingStatus {
  switch (status?.toLowerCase()) {
    case 'new':
    case 'modified':
      return 'confirmed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    default:
      return 'pending';
  }
}

export function mapChannexBookingShort(
  resource: ChannexBookingShortResource,
  clientReference: string,
): LodgingBookResult {
  return {
    bookingReference: resource.id,
    supplierId: CHANNEX_SUPPLIER_ID,
    status: mapStatus(resource.attributes.status),
    clientReference,
    pmsConfirmation: resource.attributes.unique_id,
  };
}

export function mapChannexBookingResource(
  resource: ChannexBookingResource,
  fallbackCurrency: string,
): LodgingBookResult {
  const attrs = resource.attributes;
  return {
    bookingReference: resource.id,
    supplierId: CHANNEX_SUPPLIER_ID,
    status: mapStatus(attrs.status),
    clientReference: attrs.ota_reservation_code ?? '',
    ...(attrs.amount
      ? {
          totalPrice: {
            amount: new Decimal(attrs.amount).toFixed(2),
            currency: attrs.currency ?? fallbackCurrency,
          },
        }
      : {}),
  };
}
