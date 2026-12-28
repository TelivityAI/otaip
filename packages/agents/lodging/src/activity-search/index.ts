/**
 * Agent 20.8 — Activity Search
 *
 * Accepts canonical `@otaip/core` `ActivityAdapter` instances (single or
 * array for multi-supplier aggregation with partial failure tolerance) as well
 * as the legacy `ActivitySearchAdapter` shape for backward compatibility.
 */
import type {
  ActivityAdapter,
  ActivityOffer,
  ActivitySearchRequest,
  Agent,
  AgentHealthStatus,
  AgentInput,
  AgentOutput,
} from '@otaip/core';
import { AgentNotInitializedError, AgentInputValidationError } from '@otaip/core';
import type {
  ActivitySearchAgentInput,
  ActivitySearchAgentOffer,
  ActivitySearchAgentOutput,
} from './types.js';

export type {
  ActivitySearchAgentInput,
  ActivitySearchAgentOutput,
  ActivitySearchAgentOffer,
} from './types.js';

export interface ActivitySearchAdapter {
  searchActivities(req: {
    destination: string;
    from: string;
    to: string;
    paxes?: Array<{ age: number }>;
  }): Promise<Array<{ code?: string; name?: string; amountsFrom?: Array<{ amount?: string; currency?: string }> }>>;
}

export type AnyActivitySearchAdapter = ActivitySearchAdapter | ActivityAdapter;

function isCoreActivityAdapter(
  adapter: AnyActivitySearchAdapter,
): adapter is ActivityAdapter {
  return (
    'supplierId' in adapter &&
    typeof adapter.supplierId === 'string' &&
    'healthCheck' in adapter &&
    typeof adapter.healthCheck === 'function'
  );
}

function selectLowestModalityPrice(offer: ActivityOffer): { amount: string; currency: string } {
  const modalities = offer.modalities ?? [];
  if (modalities.length === 0) {
    return { amount: '0', currency: 'EUR' };
  }
  let best = modalities[0]!.price;
  let bestNumeric = Number(best.amount);
  for (let i = 1; i < modalities.length; i++) {
    const candidate = modalities[i]!.price;
    const candidateNumeric = Number(candidate.amount);
    if (
      candidate.currency === best.currency &&
      Number.isFinite(candidateNumeric) &&
      (!Number.isFinite(bestNumeric) || candidateNumeric < bestNumeric)
    ) {
      best = candidate;
      bestNumeric = candidateNumeric;
    }
  }
  return best;
}

function normalizeCoreOffer(offer: ActivityOffer, supplierId: string): ActivitySearchAgentOffer {
  const lowest = selectLowestModalityPrice(offer);
  return {
    activityCode: offer.activityCode,
    name: offer.name,
    fromPrice: lowest.amount,
    currency: lowest.currency,
    supplierId,
  };
}

export class ActivitySearchAgent
  implements Agent<ActivitySearchAgentInput, ActivitySearchAgentOutput>
{
  readonly id = '20.8';
  readonly name = 'Activity Search';
  readonly version = '0.2.0';

  private initialized = false;
  private readonly adapters: ReadonlyArray<AnyActivitySearchAdapter>;

  constructor(
    adapter?: AnyActivitySearchAdapter | ReadonlyArray<AnyActivitySearchAdapter>,
  ) {
    if (!adapter) {
      this.adapters = [];
    } else if (Array.isArray(adapter)) {
      this.adapters = adapter;
    } else {
      this.adapters = [adapter as AnyActivitySearchAdapter];
    }
  }

  async initialize(): Promise<void> {
    this.initialized = true;
  }

  async execute(
    input: AgentInput<ActivitySearchAgentInput>,
  ): Promise<AgentOutput<ActivitySearchAgentOutput>> {
    if (!this.initialized) throw new AgentNotInitializedError(this.id);
    const d = input.data;
    if (!d.destination || !d.dateFrom || !d.dateTo) {
      throw new AgentInputValidationError(
        this.id,
        'destination/dateFrom/dateTo',
        'Required.',
      );
    }
    if (this.adapters.length === 0) {
      return {
        data: { offers: [] },
        metadata: { note: 'No adapter injected — envelope validated only.' },
      };
    }

    const adults = d.adults ?? 1;
    const childrenAges = d.childrenAges ?? [];
    const legacyPaxes = [
      ...Array.from({ length: adults }, () => ({ age: 30 })),
      ...childrenAges.map((age) => ({ age })),
    ];
    const coreRequest: ActivitySearchRequest = {
      destination: d.destination,
      dateFrom: d.dateFrom,
      dateTo: d.dateTo,
      paxes: {
        adults,
        ...(childrenAges.length > 0 ? { children: childrenAges } : {}),
      },
      ...(d.category ? { category: d.category } : {}),
    };

    const settled = await Promise.allSettled(
      this.adapters.map(async (adapter): Promise<ActivitySearchAgentOffer[]> => {
        if (isCoreActivityAdapter(adapter)) {
          const raw = await adapter.searchActivities(coreRequest);
          return raw.map((offer) => normalizeCoreOffer(offer, adapter.supplierId));
        }
        const raw = await adapter.searchActivities({
          destination: d.destination,
          from: d.dateFrom,
          to: d.dateTo,
          paxes: legacyPaxes,
        });
        return raw.slice(0, 3).map((o) => ({
          activityCode: String(o.code ?? ''),
          name: String(o.name ?? 'Activity'),
          fromPrice: String(o.amountsFrom?.[0]?.amount ?? '0'),
          currency: String(o.amountsFrom?.[0]?.currency ?? 'EUR'),
        }));
      }),
    );

    const offers: ActivitySearchAgentOffer[] = [];
    const warnings: string[] = [];
    let failedCount = 0;

    for (let i = 0; i < settled.length; i++) {
      const outcome = settled[i]!;
      const adapter = this.adapters[i]!;
      if (outcome.status === 'fulfilled') {
        offers.push(...outcome.value);
      } else {
        failedCount += 1;
        const label = isCoreActivityAdapter(adapter) ? adapter.supplierId : `legacy-adapter-${i}`;
        const message =
          outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
        warnings.push(`Activity supplier ${label} failed: ${message}`);
      }
    }

    return {
      data: { offers },
      ...(warnings.length > 0 ? { warnings } : {}),
      metadata: {
        suppliers_queried: this.adapters.length,
        suppliers_succeeded: this.adapters.length - failedCount,
        suppliers_failed: failedCount,
        partial_results: failedCount > 0,
      },
    };
  }

  async health(): Promise<AgentHealthStatus> {
    if (!this.initialized) {
      return { status: 'unhealthy', details: 'Not initialized. Call initialize() first.' };
    }
    if (this.adapters.length === 0) {
      return { status: 'degraded', details: 'No adapter injected.' };
    }
    return { status: 'healthy' };
  }

  destroy(): void {
    this.initialized = false;
  }
}
