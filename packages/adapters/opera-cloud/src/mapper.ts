/**
 * Pure mappers between Oracle OPERA Cloud OHIP Distribution v1 and OTAIP LodgingAdapter types.
 */

import Decimal from 'decimal.js';
import type {
  LodgingBookRequest,
  LodgingBookResult,
  LodgingBookingStatus,
  LodgingCheckRateResult,
  LodgingPropertyOffer,
  LodgingRateSummary,
} from '@otaip/core';
import type {
  OperaAmount,
  OperaCheckOfferResponse,
  OperaCreateReservationResponse,
  OperaGetReservationResponse,
  OperaRoomStay,
} from './types.js';

export const OPERA_CLOUD_SUPPLIER_ID = 'opera-cloud';

export interface OperaRateKeyParts {
  readonly hotelCode: string;
  readonly bookingCode: string;
  readonly arrivalDate: string;
  readonly departureDate: string;
  readonly adults: number;
  readonly roomType?: string;
  readonly ratePlanCode?: string;
}

export function encodeOperaRateKey(parts: OperaRateKeyParts): string {
  return [
    'ohp',
    encodeURIComponent(parts.hotelCode),
    encodeURIComponent(parts.bookingCode),
    parts.arrivalDate,
    parts.departureDate,
    String(parts.adults),
    encodeURIComponent(parts.roomType ?? ''),
    encodeURIComponent(parts.ratePlanCode ?? ''),
  ].join(':');
}

export function decodeOperaRateKey(rateKey: string): OperaRateKeyParts {
  const segs = rateKey.split(':');
  if (segs.length !== 8 || segs[0] !== 'ohp') {
    throw new Error(
      'Invalid OPERA Cloud rateKey format (expected ohp:<hotelCode>:<bookingCode>:<arrival>:<departure>:<adults>:<roomType>:<ratePlanCode>)',
    );
  }
  const hotelCode = decodeURIComponent(segs[1] ?? '');
  const bookingCode = decodeURIComponent(segs[2] ?? '');
  const arrivalDate = segs[3] ?? '';
  const departureDate = segs[4] ?? '';
  const adults = Number(segs[5]);
  const roomType = decodeURIComponent(segs[6] ?? '') || undefined;
  const ratePlanCode = decodeURIComponent(segs[7] ?? '') || undefined;
  if (!hotelCode || !bookingCode || !arrivalDate || !departureDate || !Number.isInteger(adults) || adults <= 0) {
    throw new Error('Invalid OPERA Cloud rateKey: malformed component');
  }
  return { hotelCode, bookingCode, arrivalDate, departureDate, adults, roomType, ratePlanCode };
}

function selectTotalAmount(
  total: OperaAmount | undefined,
  fallbackCurrency: string,
): { amount: string; currency: string } | undefined {
  if (!total) return undefined;
  // TODO: DOMAIN_QUESTION: [Lodging] Confirm whether OPERA Cloud OHIP offers should display amountAfterTax vs amountBeforeTax for tax-inclusive quoting and cancellation penalty base.
  const raw = total.amountAfterTax ?? total.amountBeforeTax;
  if (typeof raw !== 'number') return undefined;
  return {
    amount: new Decimal(raw).toFixed(2),
    currency: total.currencyCode || fallbackCurrency,
  };
}

export function mapOperaRoomStays(
  roomStays: readonly OperaRoomStay[],
  hotelCode: string,
  arrivalDate: string,
  departureDate: string,
  adults: number,
  fallbackCurrency: string,
): LodgingPropertyOffer[] {
  const offers: LodgingPropertyOffer[] = [];
  for (const stay of roomStays) {
    const code = stay.propertyInfo?.hotelCode ?? hotelCode;
    const rates: LodgingRateSummary[] = [];
    for (const offer of stay.offers ?? []) {
      const totalPrice = selectTotalAmount(offer.total, fallbackCurrency);
      if (!totalPrice) continue;
      rates.push({
        rateKey: encodeOperaRateKey({
          hotelCode: code,
          bookingCode: offer.bookingCode,
          arrivalDate,
          departureDate,
          adults,
          roomType: offer.roomType,
          ratePlanCode: offer.ratePlanCode,
        }),
        roomCode: offer.roomType,
        roomName: offer.offerName,
        totalPrice,
      });
    }
    if (rates.length > 0) {
      offers.push({
        propertyId: code,
        supplierId: OPERA_CLOUD_SUPPLIER_ID,
        propertyName: stay.propertyInfo?.hotelName ?? code,
        rates,
      });
    }
  }
  return offers;
}

export function mapOperaCheckOffer(
  rateKey: string,
  response: OperaCheckOfferResponse,
  fallbackCurrency: string,
): LodgingCheckRateResult {
  const offer = response.offer ?? response.roomStays?.[0]?.offers?.[0];
  const totalPrice =
    selectTotalAmount(offer?.total, fallbackCurrency) ?? {
      amount: '0.00',
      currency: fallbackCurrency,
    };
  return {
    rateKey,
    available: Boolean(offer && offer.availabilityStatus !== 'NotAvailable'),
    priceChanged: false,
    totalPrice,
  };
}

export function buildOperaCreateReservationBody(
  parts: OperaRateKeyParts,
  request: LodgingBookRequest,
): Record<string, unknown> {
  return {
    reservations: {
      reservation: [
        {
          hotelId: parts.hotelCode,
          roomStay: {
            arrivalDate: parts.arrivalDate,
            departureDate: parts.departureDate,
            roomRates: [
              {
                bookingCode: parts.bookingCode,
                ...(parts.roomType ? { roomType: parts.roomType } : {}),
                ...(parts.ratePlanCode ? { ratePlanCode: parts.ratePlanCode } : {}),
                guestCounts: { adults: parts.adults },
              },
            ],
          },
          reservationGuests: [
            {
              primary: true,
              profileInfo: {
                profile: {
                  customer: {
                    personName: [
                      {
                        givenName: request.holder.firstName,
                        surname: request.holder.lastName,
                        nameType: 'Primary',
                      },
                    ],
                  },
                  ...(request.holder.email
                    ? {
                        emails: {
                          emailInfo: [{ email: { emailAddress: request.holder.email } }],
                        },
                      }
                    : {}),
                },
              },
            },
          ],
          externalReferences: [
            {
              id: request.clientReference,
              idContext: 'OTAIP',
            },
          ],
        },
      ],
    },
  };
}

function mapStatus(raw: string | undefined): LodgingBookingStatus {
  switch (raw?.toLowerCase()) {
    case 'reserved':
    case 'confirmed':
    case 'checkedin':
    case 'inhouse':
      return 'confirmed';
    case 'cancelled':
    case 'canceled':
      return 'cancelled';
    case 'waitlist':
      return 'on_request';
    default:
      return 'pending';
  }
}

export function mapOperaCreateResponse(
  response: OperaCreateReservationResponse,
  clientReference: string,
  fallbackCurrency: string,
): LodgingBookResult {
  const resv = response.reservations?.reservation?.[0];
  const confirmation =
    resv?.reservationIdList?.find((i) => i.type === 'Confirmation')?.id ??
    resv?.reservationIdList?.[0]?.id ??
    clientReference;
  const totalPrice = selectTotalAmount(resv?.roomStay?.total, fallbackCurrency);
  return {
    bookingReference: confirmation,
    supplierId: OPERA_CLOUD_SUPPLIER_ID,
    status: mapStatus(resv?.reservationStatus ?? 'reserved'),
    clientReference,
    pmsConfirmation: confirmation,
    ...(totalPrice ? { totalPrice } : {}),
  };
}

export function mapOperaGetResponse(
  response: OperaGetReservationResponse,
  fallbackRef: string,
  fallbackCurrency: string,
): LodgingBookResult {
  const resv = response.reservations?.reservation?.[0];
  const confirmation =
    resv?.reservationIdList?.find((i) => i.type === 'Confirmation')?.id ??
    resv?.reservationIdList?.[0]?.id ??
    fallbackRef;
  const extRef = resv?.externalReferences?.[0]?.id ?? '';
  const totalPrice = selectTotalAmount(resv?.roomStay?.total, fallbackCurrency);
  return {
    bookingReference: confirmation,
    supplierId: OPERA_CLOUD_SUPPLIER_ID,
    status: mapStatus(resv?.reservationStatus),
    clientReference: extRef,
    pmsConfirmation: confirmation,
    ...(totalPrice ? { totalPrice } : {}),
  };
}
