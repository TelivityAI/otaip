/**
 * Playground Service — backs the developer Playground page.
 *
 * Three modes:
 *   - **search**: thin wrapper over `SearchService` (calls the configured
 *     OTA adapter). Same canonical `SearchOffer[]` shape the OTA returns.
 *   - **agent**: dispatches the 18 interactive playground-registered agents
 *     from `agents.manifest.json` through `PipelineOrchestrator` so every invocation runs all 6 gates
 *     (`intent_lock`, `schema_in`, `semantic_in`, `cross_agent`, `action_class`,
 *     `schema_out`, `confidence`). Mutations run strictly sandboxed (zero live
 *     external side effects), and `4.1` enforces HMAC approval tokens so
 *     unapproved irreversible calls are visibly blocked at `action_class`.
 *   - **adapter**: wraps a configured adapter and runs `search` / `price`
 *     against it directly. Booking through this surface is intentionally
 *     not exposed.
 */

import {
  InMemoryBoundApprovalTokenStore,
  InMemoryEventStore,
  PipelineOrchestrator,
  discoverAgents,
  type Agent,
  type AgentContract,
  type DiscoveredAgent,
  type FailureClass,
  type GateResult,
  type PipelineIntent,
  type SemanticIssue,
} from '@otaip/core';
import { MockDuffelAdapter } from '@otaip/adapter-duffel';
import type { OtaAdapter, BookingLifecycle } from '../types.js';
import type { SearchService } from './search-service.js';
import {
  buildSampleInputs,
  loadAgentManifest,
} from './playground-samples.js';

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

export interface PlaygroundCatalogAgent extends DiscoveredAgent {
  has_contract: boolean;
  action_type?: 'query' | 'mutation_reversible' | 'mutation_irreversible';
  description?: string;
}

export interface PlaygroundCatalog {
  agents: PlaygroundCatalogAgent[];
  /** IDs that this build of the playground can execute via PipelineOrchestrator. */
  executable_ids: string[];
  /**
   * Input hints, sample payloads, and Zod-derived JSON Schemas keyed by agent ID.
   */
  schemas: Record<string, AgentSchemaHint>;
}

export interface AgentSchemaHint {
  /** A short human description for the picker. */
  description: string;
  /**
   * A minimal input the user can hit "execute" on without filling fields.
   * The UI seeds the JSON editor with this value.
   */
  example_input: unknown;
  /** Optional default locked session intent aligned with the sample payload. */
  example_intent?: PlaygroundIntentInput;
  /** Action classification from the agent contract / manifest. */
  action_type?: 'query' | 'mutation_reversible' | 'mutation_irreversible';
  /** Zod-derived JSON Schema from agents.manifest.json (when contracted). */
  input_schema?: Record<string, unknown>;
  /** Zod-derived output JSON Schema from agents.manifest.json (when contracted). */
  output_schema?: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Search mode
// ---------------------------------------------------------------------------

export interface PlaygroundSearchInput {
  origin: string;
  destination: string;
  date: string;
  returnDate?: string;
  passengers: number;
  cabinClass?: 'economy' | 'premium_economy' | 'business' | 'first';
}

export interface PlaygroundSearchResult {
  offers: unknown[];
  totalFound: number;
  sources: string[];
  duration_ms: number;
}

// ---------------------------------------------------------------------------
// Agent mode
// ---------------------------------------------------------------------------

export interface PlaygroundIntentInput {
  type?: string;
  origin: string;
  destination: string;
  outboundDate: string;
  returnDate?: string;
  passengerCount: number;
  cabinClass?: 'economy' | 'premium_economy' | 'business' | 'first';
}

export interface PlaygroundAgentResult {
  agent_id: string;
  ok: boolean;
  status: 'ok' | 'blocked' | 'error';
  action_type: 'query' | 'mutation_reversible' | 'mutation_irreversible';
  output?: unknown;
  reason?: string;
  failure_class?: FailureClass;
  issues: readonly SemanticIssue[];
  gate_results: readonly GateResult[];
  intent: PipelineIntent;
  sandboxed: boolean;
  duration_ms: number;
}

export class AgentNotExecutableError extends Error {
  readonly agent_id: string;
  constructor(agent_id: string) {
    super(
      `Agent '${agent_id}' is not yet wired for interactive playground execution. ` +
        'All 77 agents have pipeline contracts; 18 are registered in the playground runtime.',
    );
    this.name = 'AgentNotExecutableError';
    this.agent_id = agent_id;
  }
}

// ---------------------------------------------------------------------------
// Adapter mode
// ---------------------------------------------------------------------------

export type AdapterOperation = 'search' | 'price' | 'isAvailable';

export interface PlaygroundAdapterInput {
  operation: AdapterOperation;
  /** Operation-specific payload — passed through to the adapter as-is. */
  input: unknown;
}

export interface PlaygroundAdapterResult {
  operation: AdapterOperation;
  output: unknown;
  duration_ms: number;
}

// ---------------------------------------------------------------------------
// Service
// ---------------------------------------------------------------------------

interface ContractedEntry {
  agent: Agent;
  contract: AgentContract;
}

const PLAYGROUND_APPROVAL_SECRET = 'otaip-playground-sandbox-hmac-secret';

function defaultIntent(): PlaygroundIntentInput {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 30);
  return {
    type: 'playground_inspect',
    origin: 'JFK',
    destination: 'LAX',
    outboundDate: d.toISOString().slice(0, 10),
    passengerCount: 1,
    cabinClass: 'economy',
  };
}

export class PlaygroundService {
  private readonly adapter: OtaAdapter & BookingLifecycle;
  private readonly searchService: SearchService;
  /** Lazy cache so we instantiate each contracted agent at most once per process. */
  private readonly entries = new Map<string, ContractedEntry>();
  private readonly eventStore = new InMemoryEventStore();
  private readonly approvalTokenStore = new InMemoryBoundApprovalTokenStore();
  private referenceProviderPromise: Promise<import('@otaip/agents-reference').ReferenceAgentDataProvider> | null = null;

  constructor(adapter: OtaAdapter & BookingLifecycle, searchService: SearchService) {
    this.adapter = adapter;
    this.searchService = searchService;
  }

  catalog(): PlaygroundCatalog {
    const manifest = loadAgentManifest();
    const manifestById = new Map(
      (manifest?.agents ?? []).map((a) => [a.id, a]),
    );
    const sampleInputs = buildSampleInputs();

    const agents: PlaygroundCatalogAgent[] = discoverAgents().map((a) => {
      const m = manifestById.get(a.id);
      return {
        ...a,
        has_contract: m?.has_contract ?? false,
        ...(m?.action_type ? { action_type: m.action_type } : {}),
        ...(m?.description ? { description: m.description } : {}),
      };
    });

    const schemas: Record<string, AgentSchemaHint> = {};
    for (const [id, sample] of Object.entries(sampleInputs)) {
      const m = manifestById.get(id);
      schemas[id] = {
        description: m?.description ?? sample.description,
        example_input: sample.example_input,
        ...(sample.example_intent ? { example_intent: sample.example_intent } : {}),
        ...(m?.action_type ? { action_type: m.action_type } : {}),
        ...(m?.input_schema ? { input_schema: m.input_schema } : {}),
        ...(m?.output_schema ? { output_schema: m.output_schema } : {}),
      };
    }

    return {
      agents,
      executable_ids: [...EXECUTABLE_AGENT_IDS],
      schemas,
    };
  }

  async search(input: PlaygroundSearchInput): Promise<PlaygroundSearchResult> {
    const start = Date.now();
    const result = await this.searchService.search({
      origin: input.origin,
      destination: input.destination,
      date: input.date,
      ...(input.returnDate ? { returnDate: input.returnDate } : {}),
      passengers: input.passengers,
      ...(input.cabinClass ? { cabinClass: input.cabinClass } : {}),
    });
    return {
      offers: result.offers,
      totalFound: result.totalFound,
      sources: result.sources,
      duration_ms: Date.now() - start,
    };
  }

  async runAgent(
    agent_id: string,
    input: unknown,
    intentOverride?: PlaygroundIntentInput,
  ): Promise<PlaygroundAgentResult> {
    if (!EXECUTABLE_AGENT_IDS.has(agent_id)) {
      throw new AgentNotExecutableError(agent_id);
    }

    const start = Date.now();
    const entry = await this.resolveEntry(agent_id);
    const reference = await this.getReferenceProvider();

    const orchestrator = new PipelineOrchestrator({
      reference,
      contracts: new Map([[agent_id, entry.contract]]),
      agents: new Map([[agent_id, entry.agent]]),
      approvalSecret: PLAYGROUND_APPROVAL_SECRET,
      approvalTokenStore: this.approvalTokenStore,
      retryBudget: 0,
    });

    const sampleIntent = buildSampleInputs()[agent_id]?.example_intent;
    const intentSpec = intentOverride ?? sampleIntent ?? defaultIntent();
    const session = orchestrator.createSession({
      type: intentSpec.type ?? 'playground_inspect',
      origin: intentSpec.origin,
      destination: intentSpec.destination,
      outboundDate: intentSpec.outboundDate,
      ...(intentSpec.returnDate ? { returnDate: intentSpec.returnDate } : {}),
      passengerCount: intentSpec.passengerCount,
      ...(intentSpec.cabinClass ? { cabinClass: intentSpec.cabinClass } : {}),
      lockedBy: 'playground',
    });

    const result = await orchestrator.runAgent(session, agent_id, input);
    const duration_ms = Date.now() - start;
    const isMutation = entry.contract.actionType !== 'query';

    if (result.ok) {
      return {
        agent_id,
        ok: true,
        status: 'ok',
        action_type: entry.contract.actionType,
        output: result.output,
        issues: [],
        gate_results: result.invocation.gateResults,
        intent: session.intent,
        sandboxed: isMutation,
        duration_ms,
      };
    }

    return {
      agent_id,
      ok: false,
      status: result.invocation.status,
      action_type: entry.contract.actionType,
      reason: result.reason,
      failure_class: result.failureClass,
      issues: result.issues,
      gate_results: result.invocation.gateResults,
      intent: session.intent,
      sandboxed: isMutation,
      duration_ms,
    };
  }

  async runAdapter(req: PlaygroundAdapterInput): Promise<PlaygroundAdapterResult> {
    const start = Date.now();
    let output: unknown;
    if (req.operation === 'isAvailable') {
      output = await this.adapter.isAvailable();
    } else if (req.operation === 'search') {
      output = await this.adapter.search(req.input as Parameters<OtaAdapter['search']>[0]);
    } else if (req.operation === 'price') {
      if (!this.adapter.price) {
        throw new Error("The configured adapter does not implement 'price'.");
      }
      output = await this.adapter.price(req.input as Parameters<NonNullable<OtaAdapter['price']>>[0]);
    } else {
      throw new Error(`Unsupported adapter operation: ${String(req.operation)}`);
    }
    return { operation: req.operation, output, duration_ms: Date.now() - start };
  }

  // -------------------------------------------------------------------------
  // Lazy playground agent registry (18 of 77 contracted agents wired interactively)
  // -------------------------------------------------------------------------

  private async getReferenceProvider() {
    if (!this.referenceProviderPromise) {
      this.referenceProviderPromise = (async () => {
        const { ReferenceAgentDataProvider } = await import('@otaip/agents-reference');
        const provider = new ReferenceAgentDataProvider();
        await provider.ready();
        return provider;
      })();
    }
    return this.referenceProviderPromise;
  }

  private async resolveEntry(agent_id: string): Promise<ContractedEntry> {
    const cached = this.entries.get(agent_id);
    if (cached) return cached;
    const factory = AGENT_FACTORIES[agent_id];
    if (!factory) {
      throw new AgentNotExecutableError(agent_id);
    }
    const entry = await factory(this.eventStore);
    await entry.agent.initialize();
    this.entries.set(agent_id, entry);
    return entry;
  }
}

type AgentFactory = (eventStore: InMemoryEventStore) => Promise<ContractedEntry>;

const AGENT_FACTORIES: Record<string, AgentFactory> = {
  '0.1': async () => {
    const { AirportCodeResolver, airportCodeResolverContract } = await import('@otaip/agents-reference');
    return { agent: new AirportCodeResolver() as unknown as Agent, contract: airportCodeResolverContract };
  },
  '0.2': async () => {
    const { AirlineCodeMapper, airlineCodeMapperContract } = await import('@otaip/agents-reference');
    return { agent: new AirlineCodeMapper() as unknown as Agent, contract: airlineCodeMapperContract };
  },
  '0.3': async () => {
    const { FareBasisDecoder, fareBasisDecoderContract } = await import('@otaip/agents-reference');
    return { agent: new FareBasisDecoder() as unknown as Agent, contract: fareBasisDecoderContract };
  },
  '1.1': async () => {
    const { AvailabilitySearch, availabilitySearchContract } = await import('@otaip/agents-search');
    const mockDuffel = new MockDuffelAdapter();
    return { agent: new AvailabilitySearch([mockDuffel]) as unknown as Agent, contract: availabilitySearchContract };
  },
  '1.7': async () => {
    const { HotelCarSearchAgent, hotelCarSearchAgentContract } = await import('@otaip/agents-search');
    const { MockHotelbedsAdapter } = await import('@otaip/adapter-hotelbeds');
    const mockHotelbeds = new MockHotelbedsAdapter();
    const hotelAdapter = {
      name: 'mock-hotelbeds',
      async searchHotels(input: { destination: string; checkIn: string; checkOut: string; rooms: number; adults: number; children?: number; currency?: string }) {
        const raw = await mockHotelbeds.searchHotels({
          destination: input.destination,
          checkIn: input.checkIn,
          checkOut: input.checkOut,
          rooms: input.rooms,
          adults: input.adults,
          ...(input.children !== undefined ? { children: input.children } : {}),
        });
        return raw.flatMap((h) => {
          const room = h.roomTypes[0];
          const rate = h.rates[0];
          if (!room || !rate) return [];
          return [{
            hotelId: rate.rateId,
            name: h.propertyName,
            starRating: h.starRating ?? 0,
            ratePerNight: rate.nightlyRate,
            currency: rate.currency,
            roomType: room.description,
            cancellationPolicy: rate.cancellationPolicy.refundable ? 'REFUNDABLE' : 'NON_REFUNDABLE',
            source: 'mock-hotelbeds',
          }];
        });
      },
    };
    return {
      agent: new HotelCarSearchAgent({ hotelAdapters: [hotelAdapter] }) as unknown as Agent,
      contract: hotelCarSearchAgentContract,
    };
  },
  '1.8': async () => {
    const { AITravelAdvisorAgent, AvailabilitySearch, aiTravelAdvisorContract } = await import('@otaip/agents-search');
    const mockDuffel = new MockDuffelAdapter();
    const availabilitySearch = new AvailabilitySearch([mockDuffel]);
    await availabilitySearch.initialize();
    return { agent: new AITravelAdvisorAgent({ availabilitySearch }) as unknown as Agent, contract: aiTravelAdvisorContract };
  },
  '2.1': async () => {
    const { FareRuleAgent, fareRuleAgentContract } = await import('@otaip/agents-pricing');
    return { agent: new FareRuleAgent() as unknown as Agent, contract: fareRuleAgentContract };
  },
  '2.4': async () => {
    const { OfferBuilderAgent, offerBuilderAgentContract } = await import('@otaip/agents-pricing');
    return { agent: new OfferBuilderAgent() as unknown as Agent, contract: offerBuilderAgentContract };
  },
  '3.1': async () => {
    const { GdsNdcRouter, gdsNdcRouterContract } = await import('@otaip/agents-booking');
    return { agent: new GdsNdcRouter() as unknown as Agent, contract: gdsNdcRouterContract };
  },
  '3.2': async () => {
    const { PnrBuilder, pnrBuilderContract } = await import('@otaip/agents-booking');
    return { agent: new PnrBuilder() as unknown as Agent, contract: pnrBuilderContract };
  },
  '3.8': async () => {
    const { PnrRetrieval, pnrRetrievalContract } = await import('@otaip/agents-booking');
    return { agent: new PnrRetrieval() as unknown as Agent, contract: pnrRetrievalContract };
  },
  '4.1': async () => {
    const { TicketIssuance, ticketIssuanceContract } = await import('@otaip/agents-ticketing');
    return { agent: new TicketIssuance() as unknown as Agent, contract: ticketIssuanceContract };
  },
  '5.5': async () => {
    const { SelfServiceRebookingAgent, ChangeManagement, selfServiceRebookingContract } = await import('@otaip/agents-exchange');
    const { AvailabilitySearch } = await import('@otaip/agents-search');
    const availabilitySearch = new AvailabilitySearch([new MockDuffelAdapter()]);
    const changeManagement = new ChangeManagement();
    await Promise.all([availabilitySearch.initialize(), changeManagement.initialize()]);
    return {
      agent: new SelfServiceRebookingAgent({ availabilitySearch, changeManagement }) as unknown as Agent,
      contract: selfServiceRebookingContract,
    };
  },
  '5.6': async () => {
    const { WaitlistManagementAgent, waitlistManagementContract } = await import('@otaip/agents-exchange');
    return { agent: new WaitlistManagementAgent() as unknown as Agent, contract: waitlistManagementContract };
  },
  '9.6': async (eventStore) => {
    const { PerformanceAuditAgent, performanceAuditContract } = await import('@otaip/agents-platform');
    return { agent: new PerformanceAuditAgent(eventStore) as unknown as Agent, contract: performanceAuditContract };
  },
  '9.7': async (eventStore) => {
    const { RoutingAuditAgent, routingAuditContract } = await import('@otaip/agents-platform');
    return { agent: new RoutingAuditAgent(eventStore) as unknown as Agent, contract: routingAuditContract };
  },
  '9.8': async () => {
    const { RecommendationAgent, recommendationContract } = await import('@otaip/agents-platform');
    return { agent: new RecommendationAgent() as unknown as Agent, contract: recommendationContract };
  },
  '9.9': async (eventStore) => {
    const { AlertAgent, alertContract } = await import('@otaip/agents-platform');
    return { agent: new AlertAgent(eventStore) as unknown as Agent, contract: alertContract };
  },
};

const EXECUTABLE_AGENT_IDS: ReadonlySet<string> = new Set(Object.keys(AGENT_FACTORIES));
