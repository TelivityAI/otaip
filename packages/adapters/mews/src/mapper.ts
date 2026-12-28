/**
 * Pure mappers for the Mews Connector API (OpenAPI 3.0.4).
 *
 * Uses `decimal.js` for all monetary aggregation (never raw floating-point sums).
 */

import { Decimal } from 'decimal.js';
import type {
  LodgingBookingStatus,
  LodgingBookResult,
  LodgingPropertyOffer,
  LodgingRateSummary,
  MoneyAmount,
} from '@otaip/core';
import type {
  MewsAmount,
  MewsConfigurationResponse,
  MewsErrorResponse,
  MewsRate,
  MewsRatePricingResult,
  MewsResourceCategory,
  MewsServiceAvailabilityResultV20240122,
  MewsServiceOrderState,
} from './types.js';

export interface ParsedMewsRateKey {
  serviceId: string;
  rateId: string;
  categoryId: string;
  checkIn: string;
  checkOut: string;
}

export function encodeMewsRateKey(key: ParsedMewsRateKey): string {
  return `mews:${key.serviceId}:${key.rateId}:${key.categoryId}:${key.checkIn}:${key.checkOut}`;
}

export function parseMewsRateKey(rateKey: string): ParsedMewsRateKey | null {
  const parts = rateKey.split(':');
  if (parts.length !== 6 || parts[0] !== 'mews') return null;
  const [, serviceId, rateId, categoryId, checkIn, checkOut] = parts;
  if (!serviceId || !rateId || !categoryId || !checkIn || !checkOut) return null;
  return { serviceId, rateId, categoryId, checkIn, checkOut };
}

export function toUtcMidnightIso(dateStr: string): string {
  if (dateStr.includes('T')) return dateStr;
  return `${dateStr}T00:00:00Z`;
}

export function pickLocalizedName(
  names: Record<string, string> | undefined,
  fallback: string,
): string {
  if (!names) return fallback;
  return names['en-US'] ?? names['en-GB'] ?? names['en'] ?? Object.values(names)[0] ?? fallback;
}

export function sumMewsAmounts(
  amounts: readonly MewsAmount[],
  fallbackCurrency: string,
): MoneyAmount {
  const currency = (amounts[0]?.Currency ?? fallbackCurrency).toUpperCase();
  let total = new Decimal(0);
  for (const amt of amounts) {
    total = total.plus(new Decimal(amt.GrossValue));
  }
  return {
    amount: total.toFixed(2),
    currency,
  };
}

export function mapMewsAmount(amount: MewsAmount): MoneyAmount {
  return {
    amount: new Decimal(amount.GrossValue).toFixed(2),
    currency: amount.Currency.toUpperCase(),
  };
}

export function mapMewsReservationState(
  state: MewsServiceOrderState | undefined,
): LodgingBookingStatus {
  switch (state) {
    case 'Confirmed':
    case 'Started':
    case 'Processed':
      return 'confirmed';
    case 'Canceled':
      return 'cancelled';
    case 'Inquired':
    case 'Optional':
      return 'pending';
    case 'Requested':
      return 'on_request';
    default:
      return 'pending';
  }
}

export function isCategoryAvailable(
  availability: MewsServiceAvailabilityResultV20240122,
  categoryId: string,
): boolean {
  const entry = availability.ResourceCategoryAvailabilities.find(
    (c) => c.ResourceCategoryId === categoryId,
  );
  if (!entry) return false;
  const usable = entry.Metrics.UsableResources;
  if (!usable || usable.length === 0) return false;
  return usable.every((count) => count > 0);
}

export function buildMewsPropertyOffers(params: {
  configuration: MewsConfigurationResponse;
  serviceId: string;
  categories: readonly MewsResourceCategory[];
  availability: MewsServiceAvailabilityResultV20240122;
  rate: MewsRate;
  pricing: MewsRatePricingResult;
  checkIn: string;
  checkOut: string;
  currency?: string;
}): LodgingPropertyOffer[] {
  const rates: LodgingRateSummary[] = [];
  const fallbackCurrency = params.pricing.Currency || params.currency || 'EUR';

  for (const category of params.categories) {
    if (!category.IsActive) continue;
    if (!isCategoryAvailable(params.availability, category.Id)) continue;

    const categoryPricing = params.pricing.CategoryPrices.find(
      (cp) => cp.CategoryId === category.Id,
    );
    const nightlyAmounts =
      categoryPricing?.AmountPrices && categoryPricing.AmountPrices.length > 0
        ? categoryPricing.AmountPrices
        : params.pricing.BaseAmountPrices;
    if (!nightlyAmounts || nightlyAmounts.length === 0) continue;

    rates.push({
      rateKey: encodeMewsRateKey({
        serviceId: params.serviceId,
        rateId: params.rate.Id,
        categoryId: category.Id,
        checkIn: params.checkIn,
        checkOut: params.checkOut,
      }),
      roomCode: category.Id,
      roomName: pickLocalizedName(category.Names, category.Type),
      totalPrice: sumMewsAmounts(nightlyAmounts, fallbackCurrency),
    });
  }

  if (rates.length === 0) return [];

  return [
    {
      propertyId: params.configuration.Enterprise.Id,
      supplierId: 'mews',
      propertyName: params.configuration.Enterprise.Name,
      rates,
    },
  ];
}

export function mapMewsBookResult(params: {
  reservationId: string;
  number?: string | null;
  state?: MewsServiceOrderState;
  clientReference: string;
  totalPrice?: MoneyAmount;
}): LodgingBookResult {
  return {
    bookingReference: params.reservationId,
    supplierId: 'mews',
    status: mapMewsReservationState(params.state),
    clientReference: params.clientReference,
    ...(params.number ? { pmsConfirmation: params.number } : {}),
    ...(params.totalPrice ? { totalPrice: params.totalPrice } : {}),
  };
}

export function extractMewsErrorMessage(status: number, body: unknown): string {
  const err = body as MewsErrorResponse | undefined;
  if (err?.Message) {
    const details = err.Details ? ` (${err.Details})` : '';
    return `Mews HTTP ${status}: ${err.Message}${details}`;
  }
  return `Mews HTTP ${status}`;
}
