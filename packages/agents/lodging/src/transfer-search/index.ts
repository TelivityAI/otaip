/**
 * Agent 20.9 — Transfer Search
 *
 * Accepts a canonical `@otaip/core` `TransferAdapter` (e.g.
 * `HotelbedsTransferAdapter`) as well as the legacy `TransferSearchAdapter`
 * shape for backward compatibility.
 */
import type {
  Agent,
  AgentHealthStatus,
  AgentInput,
  AgentOutput,
  TransferAdapter,
  TransferLocationType,
  TransferOffer,
  TransferSearchRequest,
} from '@otaip/core';
import { AgentNotInitializedError, AgentInputValidationError } from '@otaip/core';
import type {
  TransferSearchAgentInput,
  TransferSearchAgentOffer,
  TransferSearchAgentOutput,
} from './types.js';

export type {
  TransferSearchAgentInput,
  TransferSearchAgentOutput,
  TransferSearchAgentOffer,
} from './types.js';

export interface TransferSearchAdapter {
  searchTransfers(req: Record<string, unknown>): Promise<
    Array<{
      rateKey?: string;
      transferType?: string;
      vehicle?: { name?: string };
      price?: { totalAmount?: string; currencyId?: string };
    }>
  >;
}

export type AnyTransferSearchAdapter = TransferSearchAdapter | TransferAdapter;

function isCoreTransferAdapter(
  adapter: AnyTransferSearchAdapter,
): adapter is TransferAdapter {
  return (
    'supplierId' in adapter &&
    typeof adapter.supplierId === 'string' &&
    'healthCheck' in adapter &&
    typeof adapter.healthCheck === 'function'
  );
}

const LEGACY_LOCATION_TYPE_MAP: Readonly<Record<string, TransferLocationType>> = {
  A: 'IATA',
  H: 'ATLAS',
  G: 'GPS',
};

function toCanonicalLocationType(raw: string): TransferLocationType {
  return LEGACY_LOCATION_TYPE_MAP[raw] ?? raw;
}

function normalizeCoreTransferOffer(
  offer: TransferOffer,
  supplierId: string,
): TransferSearchAgentOffer {
  return {
    transferCode: offer.transferCode,
    transferType: offer.transferType,
    vehicleType: offer.vehicleType,
    price: offer.price.amount,
    currency: offer.price.currency,
    supplierId,
  };
}

export class TransferSearchAgent
  implements Agent<TransferSearchAgentInput, TransferSearchAgentOutput>
{
  readonly id = '20.9';
  readonly name = 'Transfer Search';
  readonly version = '0.2.0';

  private initialized = false;
  constructor(private readonly adapter?: AnyTransferSearchAdapter) {}

  async initialize(): Promise<void> {
    this.initialized = true;
  }

  async execute(
    input: AgentInput<TransferSearchAgentInput>,
  ): Promise<AgentOutput<TransferSearchAgentOutput>> {
    if (!this.initialized) throw new AgentNotInitializedError(this.id);
    const d = input.data;
    if (!d.originCode || !d.destinationCode || !d.outboundDate) {
      throw new AgentInputValidationError(
        this.id,
        'originCode/destinationCode/outboundDate',
        'Required.',
      );
    }
    if (!this.adapter) {
      return {
        data: { offers: [] },
        metadata: { note: 'No adapter injected — envelope validated only.' },
      };
    }

    if (isCoreTransferAdapter(this.adapter)) {
      const adapter = this.adapter;
      const supplierId = adapter.supplierId;
      const coreRequest: TransferSearchRequest = {
        from: { type: toCanonicalLocationType(d.originType), code: d.originCode },
        to: { type: toCanonicalLocationType(d.destinationType), code: d.destinationCode },
        outboundDate: d.outboundDate,
        outboundTime: d.outboundTime ?? '12:00:00',
        adults: d.adults ?? 1,
        children: d.children ?? 0,
        language: 'en',
      };
      const raw = await adapter.searchTransfers(coreRequest);
      return {
        data: {
          offers: raw.map((offer) => normalizeCoreTransferOffer(offer, supplierId)),
        },
        metadata: { supplier_id: supplierId },
      };
    }

    const raw = await this.adapter.searchTransfers({
      language: 'en',
      fromType: d.originType,
      fromCode: d.originCode,
      toType: d.destinationType,
      toCode: d.destinationCode,
      outbound: `${d.outboundDate}T${d.outboundTime ?? '12:00:00'}`,
      adults: d.adults ?? 1,
      children: d.children ?? 0,
    });
    const offers = raw.slice(0, 3).map((o, i) => ({
      transferCode: String(o.rateKey ?? `xfer-${i}`),
      transferType: String(o.transferType ?? 'PRIVATE'),
      vehicleType: String(o.vehicle?.name ?? 'Car'),
      price: String(o.price?.totalAmount ?? '0'),
      currency: String(o.price?.currencyId ?? 'EUR'),
    }));
    return { data: { offers } };
  }

  async health(): Promise<AgentHealthStatus> {
    if (!this.initialized) {
      return { status: 'unhealthy', details: 'Not initialized. Call initialize() first.' };
    }
    if (!this.adapter) {
      return { status: 'degraded', details: 'No adapter injected.' };
    }
    return { status: 'healthy' };
  }

  destroy(): void {
    this.initialized = false;
  }
}
