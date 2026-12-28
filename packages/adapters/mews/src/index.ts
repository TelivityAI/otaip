/**
 * MewsAdapter — standalone OTAIP `LodgingAdapter` for the Mews Connector API
 * (OpenAPI 3.0.4, `https://api.mews.com/swagger/connector/swagger.yaml`).
 *
 * TODO: DOMAIN_QUESTION: [Lodging] Confirm Mews stay-service time-unit boundary rules (property local timezone vs UTC midnight `FirstTimeUnitStartUtc`/`LastTimeUnitStartUtc`, `AgeCategoryId` adult/child mapping, and city tax inclusion in `TotalAmount`) before certifying multi-timezone live bookings.
 */

import {
  AgentInputValidationError,
  type LodgingAdapter,
  type LodgingBookRequest,
  type LodgingBookResult,
  type LodgingCancelResult,
  type LodgingCheckRateRequest,
  type LodgingCheckRateResult,
  type LodgingModifyRequest,
  type LodgingPropertyOffer,
  type LodgingSearchRequest,
  type VerticalHealthStatus,
} from '@otaip/core';
import {
  getMewsBaseUrl,
  MEWS_DEMO_BASE_URL,
  MEWS_PROD_BASE_URL,
  MEWS_SPEC_VERSION,
  validateMewsConfig,
  type MewsConfig,
} from './config.js';
import {
  buildMewsPropertyOffers,
  extractMewsErrorMessage,
  mapMewsAmount,
  mapMewsBookResult,
  parseMewsRateKey,
  toUtcMidnightIso,
} from './mapper.js';
import type {
  MewsAuthTriple,
  MewsConfigurationResponse,
  MewsCustomerResponse,
  MewsMultipleReservationResult,
  MewsRatePricingResult,
  MewsRateResult,
  MewsReservationAdditionResult,
  MewsReservationPricingResult,
  MewsReservationServiceOrderResult,
  MewsResourceCategoryResult,
  MewsServiceAvailabilityResultV20240122,
} from './types.js';

export type { MewsConfig } from './config.js';
export { MEWS_DEMO_BASE_URL, MEWS_PROD_BASE_URL, MEWS_SPEC_VERSION };
export { mewsCapabilities } from './capabilities.js';
export { encodeMewsRateKey, parseMewsRateKey } from './mapper.js';

class MewsHttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'MewsHttpError';
  }
}

export class MewsAdapter implements LodgingAdapter {
  readonly supplierId = 'mews';
  readonly supplierName = 'Mews Connector API';

  private readonly config: MewsConfig;
  private readonly baseUrl: string;

  constructor(config: unknown) {
    this.config = validateMewsConfig(config);
    this.baseUrl = getMewsBaseUrl(this.config);
  }

  private authTriple(): MewsAuthTriple {
    return {
      ClientToken: this.config.clientToken,
      AccessToken: this.config.accessToken,
      Client: this.config.client,
    };
  }

  private async postJson<T>(
    path: string,
    body: Record<string, unknown>,
    signal?: AbortSignal,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs ?? 30_000);
    if (signal) {
      signal.addEventListener('abort', () => controller.abort(), { once: true });
    }

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          ...this.authTriple(),
          ...(this.config.enterpriseId ? { EnterpriseId: this.config.enterpriseId } : {}),
          ...body,
        }),
        signal: controller.signal,
      });

      const text = await response.text();
      let data: unknown;
      if (text) {
        try {
          data = JSON.parse(text) as unknown;
        } catch {
          data = { Message: text };
        }
      }

      if (!response.ok) {
        throw new MewsHttpError(
          extractMewsErrorMessage(response.status, data),
          response.status,
          response.status === 429 || response.status >= 500,
        );
      }

      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private buildPersonCounts(adultCount: number): Array<{ AgeCategoryId: string; Count: number }> {
    if (!this.config.adultAgeCategoryId) return [];
    return [{ AgeCategoryId: this.config.adultAgeCategoryId, Count: Math.max(1, adultCount) }];
  }

  async searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]> {
    const startUtc = toUtcMidnightIso(request.checkIn);
    const endUtc = toUtcMidnightIso(request.checkOut);
    const serviceIds = [this.config.serviceId];

    const [configuration, categoriesRes, availability, ratesRes] = await Promise.all([
      this.postJson<MewsConfigurationResponse>(
        '/api/connector/v1/configuration/get',
        {},
        request.signal,
      ),
      this.postJson<MewsResourceCategoryResult>(
        '/api/connector/v1/resourceCategories/getAll',
        { ServiceIds: serviceIds, Limitation: { Count: 100 } },
        request.signal,
      ),
      this.postJson<MewsServiceAvailabilityResultV20240122>(
        '/api/connector/v1/services/getAvailability/2024-01-22',
        {
          ServiceId: this.config.serviceId,
          FirstTimeUnitStartUtc: startUtc,
          LastTimeUnitStartUtc: endUtc,
          Metrics: ['UsableResources', 'ConfirmedReservations'],
        },
        request.signal,
      ),
      this.postJson<MewsRateResult>(
        '/api/connector/v1/rates/getAll',
        { ServiceIds: serviceIds, Limitation: { Count: 100 } },
        request.signal,
      ),
    ]);

    const activeRate =
      ratesRes.Rates.find((r) => r.IsActive && r.IsEnabled && r.IsPublic) ??
      ratesRes.Rates.find((r) => r.IsActive && r.IsEnabled);
    if (!activeRate) return [];

    const pricing = await this.postJson<MewsRatePricingResult>(
      '/api/connector/v1/rates/getPricing',
      {
        RateId: activeRate.Id,
        FirstTimeUnitStartUtc: startUtc,
        LastTimeUnitStartUtc: endUtc,
      },
      request.signal,
    );

    return buildMewsPropertyOffers({
      configuration,
      serviceId: this.config.serviceId,
      categories: categoriesRes.ResourceCategories,
      availability,
      rate: activeRate,
      pricing,
      checkIn: request.checkIn,
      checkOut: request.checkOut,
      ...(request.currency ? { currency: request.currency } : {}),
    });
  }

  async checkRate(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult> {
    const parsed = parseMewsRateKey(request.rateKey);
    if (!parsed) {
      throw new AgentInputValidationError(
        this.supplierId,
        'rateKey',
        `Invalid Mews rateKey format: '${request.rateKey}'`,
      );
    }

    const res = await this.postJson<MewsReservationPricingResult>(
      '/api/connector/v1/reservations/price',
      {
        ServiceId: parsed.serviceId,
        Reservations: [
          {
            StartUtc: toUtcMidnightIso(parsed.checkIn),
            EndUtc: toUtcMidnightIso(parsed.checkOut),
            RateId: parsed.rateId,
            RequestedCategoryId: parsed.categoryId,
            PersonCounts: this.buildPersonCounts(1),
          },
        ],
      },
      request.signal,
    );

    const first = res.ReservationPrices[0];
    if (!first) {
      throw new MewsHttpError(
        'Mews reservations/price returned empty ReservationPrices',
        502,
        true,
      );
    }

    return {
      rateKey: request.rateKey,
      available: true,
      priceChanged: false,
      totalPrice: mapMewsAmount(first.TotalAmount),
    };
  }

  async bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult> {
    const parsed = parseMewsRateKey(request.rateKey);
    if (!parsed) {
      throw new AgentInputValidationError(
        this.supplierId,
        'rateKey',
        `Invalid Mews rateKey format: '${request.rateKey}'`,
      );
    }

    const customer = await this.postJson<MewsCustomerResponse>(
      '/api/connector/v1/customers/add',
      {
        FirstName: request.holder.firstName,
        LastName: request.holder.lastName,
        ...(request.holder.email ? { Email: request.holder.email } : {}),
        ...(request.holder.phone ? { Phone: request.holder.phone } : {}),
        OverwriteExisting: true,
      },
      request.signal,
    );

    const adultCount = request.guests && request.guests.length > 0 ? request.guests.length : 1;
    const res = await this.postJson<MewsReservationAdditionResult>(
      '/api/connector/v1/reservations/add',
      {
        ServiceId: parsed.serviceId,
        CheckRateApplicability: true,
        CheckOverbooking: true,
        Reservations: [
          {
            Identifier: request.clientReference,
            ChannelNumber: request.clientReference,
            StartUtc: toUtcMidnightIso(parsed.checkIn),
            EndUtc: toUtcMidnightIso(parsed.checkOut),
            CustomerId: customer.Id,
            RateId: parsed.rateId,
            RequestedCategoryId: parsed.categoryId,
            PersonCounts: this.buildPersonCounts(adultCount),
          },
        ],
      },
      request.signal,
    );

    const added = res.Reservations[0]?.Reservation;
    if (!added) {
      throw new MewsHttpError('Mews reservations/add returned empty Reservations', 502, true);
    }

    return mapMewsBookResult({
      reservationId: added.Id,
      ...(added.Number !== undefined ? { number: added.Number } : {}),
      ...(added.State !== undefined ? { state: added.State } : {}),
      clientReference: request.clientReference,
    });
  }

  async getHotelBooking(bookingReference: string): Promise<LodgingBookResult> {
    const res = await this.postJson<MewsReservationServiceOrderResult>(
      '/api/connector/v1/reservations/getAll/2023-06-06',
      {
        ReservationIds: [bookingReference],
        Limitation: { Count: 10 },
      },
    );
    const rec = res.Reservations[0];
    if (!rec) {
      throw new MewsHttpError(`Mews reservation not found: ${bookingReference}`, 404, false);
    }
    return mapMewsBookResult({
      reservationId: rec.Id,
      ...(rec.Number !== undefined ? { number: rec.Number } : {}),
      ...(rec.State !== undefined ? { state: rec.State } : {}),
      clientReference: rec.ChannelNumber ?? rec.Id,
    });
  }

  async modifyHotelBooking(request: LodgingModifyRequest): Promise<LodgingBookResult> {
    const update: Record<string, unknown> = {
      ReservationId: request.bookingReference,
    };
    if (request.checkIn) {
      update['StartUtc'] = { Value: toUtcMidnightIso(request.checkIn) };
    }
    if (request.checkOut) {
      update['EndUtc'] = { Value: toUtcMidnightIso(request.checkOut) };
    }

    const res = await this.postJson<MewsReservationServiceOrderResult>(
      '/api/connector/v1/reservations/update',
      {
        ReservationId: request.bookingReference,
        ReservationUpdates: [update],
      },
      request.signal,
    );
    const rec = res.Reservations[0];
    return mapMewsBookResult({
      reservationId: rec?.Id ?? request.bookingReference,
      ...(rec?.Number !== undefined ? { number: rec.Number } : {}),
      ...(rec?.State !== undefined ? { state: rec.State } : {}),
      clientReference: rec?.ChannelNumber ?? request.bookingReference,
    });
  }

  async cancelHotelBooking(
    bookingReference: string,
    _idempotencyKey?: string,
  ): Promise<LodgingCancelResult> {
    const res = await this.postJson<MewsMultipleReservationResult>(
      '/api/connector/v1/reservations/cancel',
      {
        ReservationIds: [bookingReference],
        PostCancellationFee: false,
        SendEmail: false,
      },
    );
    const cancelledId = res.ReservationIds[0] ?? bookingReference;
    return {
      bookingReference: cancelledId,
      status: 'cancelled',
      cancellationReference: cancelledId,
    };
  }

  async healthCheck(): Promise<VerticalHealthStatus> {
    const start = Date.now();
    try {
      await this.postJson<MewsConfigurationResponse>('/api/connector/v1/configuration/get', {});
      return { healthy: true, latencyMs: Date.now() - start };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }
}
