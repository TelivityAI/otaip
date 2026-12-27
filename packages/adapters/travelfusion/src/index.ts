/**
 * Travelfusion XML over HTTPS direct-connect adapter implementing ConnectAdapter.
 */

import {
  BaseAdapter,
  ConnectError,
  type BaseAdapterResilienceConfig,
  type BookingResult,
  type BookingStatusResult,
  type ConnectAdapter,
  type CreateBookingInput,
  type FlightOffer,
  type PassengerCount,
  type PricedItinerary,
  type SearchFlightsInput,
} from '@otaip/connect';
import { getBaseUrl, validateTravelfusionConfig, type TravelfusionConfig } from './config.js';
import {
  buildCancelBookingXml,
  buildCheckBookingXml,
  buildProcessDetailsXml,
  buildStartBookingXml,
  buildStartRoutingXml,
  parseCancelBookingXml,
  parseCheckBookingXml,
  parseProcessDetailsXml,
  parseStartBookingXml,
  parseStartRoutingXml,
} from './mapper.js';

export { travelfusionCapabilities } from './capabilities.js';
export {
  getBaseUrl,
  TRAVELFUSION_PROD_BASE_URL,
  TRAVELFUSION_SANDBOX_BASE_URL,
  travelfusionConfigSchema,
  validateTravelfusionConfig,
  type TravelfusionConfig,
} from './config.js';

export class TravelfusionAdapter extends BaseAdapter implements ConnectAdapter {
  readonly supplierId = 'travelfusion';
  readonly supplierName = 'Travelfusion Direct Connect';
  private readonly config: TravelfusionConfig;
  private readonly baseUrl: string;

  constructor(config: unknown, resilience?: BaseAdapterResilienceConfig) {
    super(undefined, resilience);
    this.config = validateTravelfusionConfig(config);
    this.baseUrl = getBaseUrl(this.config);
  }

  async searchFlights(input: SearchFlightsInput): Promise<FlightOffer[]> {
    // TODO: DOMAIN_QUESTION: [Other] Confirm Travelfusion async CheckRouting polling budget and multi-supplier partial-result semantics.
    return this.withRetry('searchFlights', async () => {
      const xml = buildStartRoutingXml(this.config.loginId, input, this.config.suppliers);
      const responseXml = await this.xmlPost('StartRouting', xml, 'searchFlights');
      return parseStartRoutingXml(responseXml, this.config.defaultCurrency, input.passengers);
    });
  }

  async priceItinerary(offerId: string, passengers: PassengerCount): Promise<PricedItinerary> {
    return this.withRetry('priceItinerary', async () => {
      const xml = buildProcessDetailsXml(this.config.loginId, offerId);
      const responseXml = await this.xmlPost('ProcessDetails', xml, 'priceItinerary');
      return parseProcessDetailsXml(responseXml, offerId, this.config.defaultCurrency, passengers);
    });
  }

  async createBooking(input: CreateBookingInput): Promise<BookingResult> {
    // TODO: DOMAIN_QUESTION: [Other] Confirm Travelfusion StartBooking two-step payment/hold confirmation and asynchronous CheckBooking polling rules per supplier.
    return this.withRetry('createBooking', async () => {
      const xml = buildStartBookingXml(this.config.loginId, input);
      const responseXml = await this.xmlPost('StartBooking', xml, 'createBooking');
      return parseStartBookingXml(responseXml, input, this.config.defaultCurrency);
    });
  }

  async getBookingStatus(bookingId: string): Promise<BookingStatusResult> {
    return this.withRetry('getBookingStatus', async () => {
      const xml = buildCheckBookingXml(this.config.loginId, bookingId);
      const responseXml = await this.xmlPost('CheckBooking', xml, 'getBookingStatus');
      return parseCheckBookingXml(responseXml, bookingId, this.config.defaultCurrency);
    });
  }

  async cancelBooking(bookingId: string): Promise<{ success: boolean; message: string }> {
    // TODO: DOMAIN_QUESTION: [Other] Confirm per-supplier Travelfusion cancellation availability, penalty schedules, and refund vs credit-shell behavior.
    return this.withRetry('cancelBooking', async () => {
      const xml = buildCancelBookingXml(this.config.loginId, bookingId);
      const responseXml = await this.xmlPost('CancelBooking', xml, 'cancelBooking');
      return parseCancelBookingXml(responseXml, bookingId);
    });
  }

  async healthCheck(): Promise<{ healthy: boolean; latencyMs: number }> {
    const start = Date.now();
    try {
      const xml = buildCheckBookingXml(this.config.loginId, 'HEALTH');
      const response = await this.fetchWithTimeout(
        `${this.baseUrl}?command=CheckBooking`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            Accept: 'application/xml',
          },
          body: xml,
        },
        5_000,
      );
      return {
        healthy: response.status !== 503,
        latencyMs: Date.now() - start,
      };
    } catch {
      return { healthy: false, latencyMs: Date.now() - start };
    }
  }

  private async xmlPost(command: string, xmlBody: string, operation: string): Promise<string> {
    const response = await this.fetchWithTimeout(`${this.baseUrl}?command=${encodeURIComponent(command)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        Accept: 'application/xml',
      },
      body: xmlBody,
    });

    if (response.status === 401) {
      throw new ConnectError(
        `${operation}: Authentication failed (401)`,
        this.supplierId,
        operation,
        true,
      );
    }

    if (!response.ok) {
      throw new ConnectError(
        `${operation} failed: ${response.status} ${response.statusText}`,
        this.supplierId,
        operation,
        response.status >= 500,
      );
    }

    return response.text();
  }
}
