/**
 * CLI command: otaip demo
 *
 * Zero-key end-to-end walkthrough powered by MockDuffelAdapter,
 * MockHotelbedsAdapter, and PipelineOrchestrator:
 *   1. Search   — flight (JFK→LAX) + hotel (MCO) against mock adapters
 *   2. Price    — re-price selected offer and hotel rateKey
 *   3. Block    — catch fabricated offer ID, destination drift, and unapproved mutation
 *   4. Book     — execute approved booking with bound HMAC approval token
 *   5. Ticket   — issue mock ticket once, then verify single-use token replay rejection
 *
 * Zero external API keys or network calls required.
 */

import { Command } from 'commander';
import { z } from 'zod';
import {
  InMemoryBoundApprovalTokenStore,
  PipelineOrchestrator,
  issueBoundApprovalToken,
  type ActivityAdapter,
  type Agent,
  type AgentContract,
  type AgentHealthStatus,
  type AgentOutput,
  type GateResult,
  type ReferenceDataProvider,
  type TransferAdapter,
} from '@otaip/core';
import {
  VerticalApprovalError,
  createApprovedVerticalOperations,
  verticalMutationApprovalInput,
} from '@otaip/connect';
import { ActivitySearchAgent, TransferSearchAgent } from '@otaip/agents-lodging';
import { MockDuffelAdapter } from '@otaip/adapter-duffel';
import { MockHotelbedsAdapter } from '@otaip/adapter-hotelbeds';
import { MockTicketEvolutionAdapter } from '@otaip/adapter-ticket-evolution';

const DEMO_SECRET = 'otaip-zero-key-demo-hmac-secret';
const DEMO_NOW = (): Date => new Date('2026-04-01T12:00:00.000Z');

export interface DemoStepRecord {
  readonly step: number;
  readonly stage: 'search' | 'price' | 'hallucination_blocked' | 'approved_book' | 'ticket';
  readonly label: string;
  readonly status: 'ok' | 'blocked';
  readonly reason?: string;
  readonly gates?: readonly { readonly gate: string; readonly passed: boolean; readonly code?: string }[];
  readonly detail: string;
}

export interface DemoResult {
  readonly mode: 'zero-key-mock';
  readonly adapters: readonly string[];
  readonly session_id: string;
  readonly steps: readonly DemoStepRecord[];
  readonly summary: {
    readonly total_steps: number;
    readonly ok_steps: number;
    readonly blocked_steps: number;
    readonly hallucinations_caught: number;
    readonly replay_blocked: boolean;
  };
}

const DEMO_REFERENCE: ReferenceDataProvider = {
  async resolveAirport(code) {
    const map: Record<string, { iataCode: string; name: string; country: string; matchConfidence: number }> = {
      JFK: { iataCode: 'JFK', name: 'John F. Kennedy International', country: 'US', matchConfidence: 1.0 },
      LAX: { iataCode: 'LAX', name: 'Los Angeles International', country: 'US', matchConfidence: 1.0 },
      MCO: { iataCode: 'MCO', name: 'Orlando International', country: 'US', matchConfidence: 1.0 },
    };
    return map[code.toUpperCase()] ?? null;
  },
  async resolveAirline(code) {
    const map: Record<string, { iataCode: string; name: string; matchConfidence: number }> = {
      UA: { iataCode: 'UA', name: 'United Airlines', matchConfidence: 1.0 },
    };
    return map[code.toUpperCase()] ?? null;
  },
  async decodeFareBasis(code) {
    return { fareBasis: code.toUpperCase(), matchConfidence: 1.0 };
  },
};

function summarizeGates(
  gates: readonly GateResult[],
): { gate: string; passed: boolean; code?: string }[] {
  return gates.map((g) => {
    const firstIssue = g.issues?.find((i) => i.severity === 'error');
    return {
      gate: g.gate,
      passed: g.passed,
      ...(firstIssue ? { code: firstIssue.code } : {}),
    };
  });
}

function mkAgent<TIn, TOut>(
  id: string,
  name: string,
  fn: (input: TIn) => Promise<TOut>,
): Agent<TIn, TOut> {
  return {
    id,
    name,
    version: '0.1.0',
    async initialize(): Promise<void> {},
    async execute(input): Promise<AgentOutput<TOut>> {
      return { data: await fn(input.data), confidence: 1.0 };
    },
    async health(): Promise<AgentHealthStatus> {
      return { status: 'healthy' };
    },
  };
}

export async function runDemo(): Promise<DemoResult> {
  const duffel = new MockDuffelAdapter();
  const hotelbeds = new MockHotelbedsAdapter();
  const tokenStore = new InMemoryBoundApprovalTokenStore();

  let seq = 0;
  const idFactory = (): string => `demo_${++seq}`;

  const searchContract: AgentContract = {
    agentId: 'demo.search',
    inputSchema: z.object({
      origin: z.string(),
      destination: z.string(),
      outboundDate: z.string(),
      passengerCount: z.number().int().positive(),
    }),
    outputSchema: z.object({
      offer_id: z.string(),
      flight_total: z.number(),
      currency: z.string(),
      hotel_rate_key: z.string(),
      hotel_name: z.string(),
    }),
    actionType: 'query',
    confidenceThreshold: 0.7,
    outputContract: ['offer_id', 'hotel_rate_key'],
    async validate() {
      return { ok: true, warnings: [] };
    },
  };

  const priceContract: AgentContract = {
    agentId: 'demo.price',
    inputSchema: z.object({
      offer_id: z.string(),
      hotel_rate_key: z.string(),
      destination: z.string().optional(),
    }),
    outputSchema: z.object({
      offer_id: z.string(),
      flight_total: z.number(),
      hotel_total: z.string(),
      currency: z.string(),
    }),
    actionType: 'query',
    confidenceThreshold: 0.7,
    outputContract: ['offer_id'],
    async validate() {
      return { ok: true, warnings: [] };
    },
  };

  const bookContract: AgentContract = {
    agentId: 'demo.book',
    inputSchema: z.object({
      offer_id: z.string(),
      hotel_rate_key: z.string(),
      holder_name: z.string(),
      approvalToken: z.string().optional(),
    }),
    outputSchema: z.object({
      record_locator: z.string(),
      hotel_reference: z.string(),
    }),
    actionType: 'mutation_reversible',
    confidenceThreshold: 0.9,
    outputContract: ['record_locator', 'hotel_reference'],
    async validate() {
      return { ok: true, warnings: [] };
    },
  };

  const ticketContract: AgentContract = {
    agentId: 'demo.ticket',
    inputSchema: z.object({
      record_locator: z.string(),
      offer_id: z.string(),
      total_amount: z.number(),
      currency: z.string(),
      approvalToken: z.string().optional(),
    }),
    outputSchema: z.object({
      ticket_number: z.string(),
      status: z.string(),
    }),
    actionType: 'mutation_irreversible',
    confidenceThreshold: 0.95,
    outputContract: ['ticket_number'],
    async validate() {
      return { ok: true, warnings: [] };
    },
  };

  const searchAgent = mkAgent(
    'demo.search',
    'Mock Flight & Hotel Search',
    async (inp: { origin: string; destination: string; outboundDate: string; passengerCount: number }) => {
      const air = await duffel.search({
        segments: [{ origin: inp.origin, destination: inp.destination, departure_date: inp.outboundDate }],
        passengers: [{ type: 'ADT', count: inp.passengerCount }],
      });
      const offer = air.offers[0];
      if (!offer) throw new Error('MockDuffelAdapter returned no offers for demo route');

      const hotels = await hotelbeds.availability({
        stay: { checkIn: inp.outboundDate, checkOut: '2026-06-18' },
        occupancies: [{ rooms: 1, adults: inp.passengerCount, children: 0 }],
        destination: { code: 'MCO' },
      });
      const hotel = hotels.hotels?.hotels?.[0];
      const rateKey = hotel?.rooms?.[0]?.rates?.[0]?.rateKey;
      if (!hotel || !rateKey) throw new Error('MockHotelbedsAdapter returned no hotel rates');

      return {
        offer_id: offer.offer_id,
        flight_total: offer.price.total,
        currency: offer.price.currency,
        hotel_rate_key: rateKey,
        hotel_name: hotel.name,
      };
    },
  );

  const priceAgent = mkAgent(
    'demo.price',
    'Mock Price & CheckRate',
    async (inp: { offer_id: string; hotel_rate_key: string }) => {
      const priced = await duffel.price({
        offer_id: inp.offer_id,
        source: 'duffel',
        passengers: [{ type: 'ADT', count: 1 }],
      });
      if (!priced.available) throw new Error(`Offer unavailable: ${inp.offer_id}`);
      const rate = await hotelbeds.checkRate({ rooms: [{ rateKey: inp.hotel_rate_key }] });
      const hotelNet = rate.hotel?.rooms?.[0]?.rates?.[0]?.net ?? '0.00';
      return {
        offer_id: inp.offer_id,
        flight_total: priced.price.total,
        hotel_total: hotelNet,
        currency: priced.price.currency,
      };
    },
  );

  const bookAgent = mkAgent(
    'demo.book',
    'Mock Approved Booking',
    async (inp: { hotel_rate_key: string; holder_name: string }) => {
      const [first, last] = inp.holder_name.split(' ');
      const holderName = first ?? 'Demo';
      const holderSurname = last ?? 'Traveler';
      const booked = await hotelbeds.book({
        holder: { name: holderName, surname: holderSurname },
        rooms: [{
          rateKey: inp.hotel_rate_key,
          paxes: [{ roomId: 1, type: 'AD', name: holderName, surname: holderSurname }],
        }],
        clientReference: 'OTAIP-DEMO-001',
      });
      return {
        record_locator: 'DMX101',
        hotel_reference: booked.booking?.reference ?? 'MOCK-HB-UNKNOWN',
      };
    },
  );

  const ticketAgent = mkAgent(
    'demo.ticket',
    'Mock Ticket Issuance',
    async () => ({
      ticket_number: '0162345678901',
      status: 'MOCK_ISSUED',
    }),
  );

  const orch = new PipelineOrchestrator({
    reference: DEMO_REFERENCE,
    contracts: new Map<string, AgentContract>([
      ['demo.search', searchContract],
      ['demo.price', priceContract],
      ['demo.book', bookContract],
      ['demo.ticket', ticketContract],
    ]),
    agents: new Map<string, Agent>([
      ['demo.search', searchAgent as Agent],
      ['demo.price', priceAgent as Agent],
      ['demo.book', bookAgent as Agent],
      ['demo.ticket', ticketAgent as Agent],
    ]),
    approvalSecret: DEMO_SECRET,
    approvalTokenStore: tokenStore,
    now: DEMO_NOW,
    idFactory,
  });

  const session = orch.createSession({
    type: 'flight_and_hotel_booking',
    origin: 'JFK',
    destination: 'LAX',
    outboundDate: '2026-06-15',
    passengerCount: 1,
    cabinClass: 'economy',
  });

  const steps: DemoStepRecord[] = [];
  let stepNo = 1;

  // Step 1: Search
  const searchRes = await orch.runAgent<{
    offer_id: string;
    flight_total: number;
    currency: string;
    hotel_rate_key: string;
    hotel_name: string;
  }>(session, 'demo.search', {
    origin: 'JFK',
    destination: 'LAX',
    outboundDate: '2026-06-15',
    passengerCount: 1,
  });
  if (!searchRes.ok) {
    throw new Error(`Demo search unexpectedly failed: ${searchRes.reason}`);
  }
  const { offer_id, hotel_rate_key, flight_total, currency, hotel_name } = searchRes.output.data;
  steps.push({
    step: stepNo++,
    stage: 'search',
    label: 'Search flights (MockDuffelAdapter) & hotels (MockHotelbedsAdapter)',
    status: 'ok',
    gates: summarizeGates(searchRes.invocation.gateResults),
    detail: `Found offer=${offer_id} (${flight_total} ${currency}) and hotel="${hotel_name}" (rateKey=${hotel_rate_key})`,
  });

  // Step 2: Price
  const priceRes = await orch.runAgent<{
    offer_id: string;
    flight_total: number;
    hotel_total: string;
    currency: string;
  }>(session, 'demo.price', { offer_id, hotel_rate_key });
  if (!priceRes.ok) {
    throw new Error(`Demo price unexpectedly failed: ${priceRes.reason}`);
  }
  steps.push({
    step: stepNo++,
    stage: 'price',
    label: 'Re-price air offer & Hotelbeds checkRate',
    status: 'ok',
    gates: summarizeGates(priceRes.invocation.gateResults),
    detail: `Confirmed flight=${priceRes.output.data.flight_total} ${priceRes.output.data.currency}, hotel=${priceRes.output.data.hotel_total} USD`,
  });

  // Step 3a: Hallucination blocked — fabricated offer ID
  const fabRes = await orch.runAgent(session, 'demo.price', {
    offer_id: 'off_hallucinated_999',
    hotel_rate_key,
  });
  steps.push({
    step: stepNo++,
    stage: 'hallucination_blocked',
    label: 'Block fabricated offer ID (off_hallucinated_999)',
    status: fabRes.ok ? 'ok' : 'blocked',
    ...(!fabRes.ok ? { reason: fabRes.reason } : {}),
    gates: summarizeGates(fabRes.invocation.gateResults),
    detail: fabRes.ok
      ? 'ERROR: fabricated offer leaked through'
      : fabRes.issues.map((i) => i.code).join(', '),
  });

  // Step 3b: Hallucination blocked — destination drift
  const driftRes = await orch.runAgent(session, 'demo.price', {
    offer_id,
    hotel_rate_key,
    destination: 'CDG',
  });
  steps.push({
    step: stepNo++,
    stage: 'hallucination_blocked',
    label: 'Block mid-flow destination drift (LAX -> CDG)',
    status: driftRes.ok ? 'ok' : 'blocked',
    ...(!driftRes.ok ? { reason: driftRes.reason } : {}),
    gates: summarizeGates(driftRes.invocation.gateResults),
    detail: driftRes.ok
      ? 'ERROR: destination drift leaked through'
      : driftRes.issues.map((i) => i.code).join(', '),
  });

  // Step 3c: Hallucination blocked — unauthorized irreversible ticketing
  const ticketPayload = {
    record_locator: 'DMX101',
    offer_id,
    total_amount: flight_total,
    currency,
  };
  const unauthTicketRes = await orch.runAgent(session, 'demo.ticket', ticketPayload);
  steps.push({
    step: stepNo++,
    stage: 'hallucination_blocked',
    label: 'Block ticket issuance without bound HMAC approval token',
    status: unauthTicketRes.ok ? 'ok' : 'blocked',
    ...(!unauthTicketRes.ok ? { reason: unauthTicketRes.reason } : {}),
    gates: summarizeGates(unauthTicketRes.invocation.gateResults),
    detail: unauthTicketRes.ok
      ? 'ERROR: unapproved irreversible mutation leaked through'
      : unauthTicketRes.issues.map((i) => i.code).join(', '),
  });

  // Step 4: Approved book
  const bookRes = await orch.runAgent<{ record_locator: string; hotel_reference: string }>(
    session,
    'demo.book',
    { offer_id, hotel_rate_key, holder_name: 'Ada Lovelace' },
  );
  if (!bookRes.ok) {
    throw new Error(`Demo book unexpectedly failed: ${bookRes.reason}`);
  }
  steps.push({
    step: stepNo++,
    stage: 'approved_book',
    label: 'Book air (mock PNR) & hotel (MockHotelbedsAdapter)',
    status: 'ok',
    gates: summarizeGates(bookRes.invocation.gateResults),
    detail: `PNR=${bookRes.output.data.record_locator}, hotelRef=${bookRes.output.data.hotel_reference}`,
  });

  // Step 5: Ticket with valid bound HMAC token, then verify replay rejection
  const approvalToken = issueBoundApprovalToken({
    sessionId: session.sessionId,
    agentId: 'demo.ticket',
    input: ticketPayload,
    secret: DEMO_SECRET,
    jtiFactory: () => 'jti_demo_ticket_001',
  });
  const ticketRes = await orch.runAgent<{ ticket_number: string; status: string }>(
    session,
    'demo.ticket',
    { ...ticketPayload, approvalToken },
  );
  if (!ticketRes.ok) {
    throw new Error(`Demo ticket unexpectedly failed: ${ticketRes.reason}`);
  }
  steps.push({
    step: stepNo++,
    stage: 'ticket',
    label: 'Issue mock ticket with bound single-use HMAC approval token',
    status: 'ok',
    gates: summarizeGates(ticketRes.invocation.gateResults),
    detail: `Ticket=${ticketRes.output.data.ticket_number} (${ticketRes.output.data.status})`,
  });

  const replayRes = await orch.runAgent(session, 'demo.ticket', {
    ...ticketPayload,
    approvalToken,
  });
  steps.push({
    step: stepNo++,
    stage: 'ticket',
    label: 'Reject replayed single-use HMAC approval token',
    status: replayRes.ok ? 'ok' : 'blocked',
    ...(!replayRes.ok ? { reason: replayRes.reason } : {}),
    gates: summarizeGates(replayRes.invocation.gateResults),
    detail: replayRes.ok
      ? 'ERROR: replayed token was accepted'
      : replayRes.issues.map((i) => i.code).join(', '),
  });

  const blockedSteps = steps.filter((s) => s.status === 'blocked');
  const hallucinationsCaught = steps.filter(
    (s) => s.stage === 'hallucination_blocked' && s.status === 'blocked',
  ).length;

  return {
    mode: 'zero-key-mock',
    adapters: ['MockDuffelAdapter', 'MockHotelbedsAdapter'],
    session_id: session.sessionId,
    steps,
    summary: {
      total_steps: steps.length,
      ok_steps: steps.length - blockedSteps.length,
      blocked_steps: blockedSteps.length,
      hallucinations_caught: hallucinationsCaught,
      replay_blocked: !replayRes.ok,
    },
  };
}

export interface VerticalsDemoStep {
  readonly step: number;
  readonly vertical: 'activities' | 'transfers' | 'events';
  readonly operation: string;
  readonly status: 'ok' | 'blocked';
  readonly code?: string;
  readonly detail: string;
}

export interface VerticalsDemoResult {
  readonly mode: 'zero-key-mock-verticals';
  readonly adapters: readonly string[];
  readonly agents: readonly string[];
  readonly steps: readonly VerticalsDemoStep[];
  readonly summary: {
    readonly total_steps: number;
    readonly ok_steps: number;
    readonly blocked_steps: number;
    readonly unapproved_blocked: boolean;
    readonly replay_blocked: boolean;
    readonly cross_operation_blocked: boolean;
  };
}

function wrapMockActivityAdapter(mock: MockHotelbedsAdapter): ActivityAdapter {
  return {
    supplierId: 'hotelbeds-activities',
    supplierName: 'Hotelbeds APItude Activities (Mock)',
    searchActivities: (req) => mock.searchActivities(req),
    bookActivity: (req) => mock.bookActivity(req),
    getActivityBooking: (ref) => mock.getActivityBooking(ref),
    cancelActivity: (ref) => mock.cancelActivity(ref),
    async healthCheck() {
      return { healthy: await mock.isAvailable(), latencyMs: 1 };
    },
  };
}

function wrapMockTransferAdapter(mock: MockHotelbedsAdapter): TransferAdapter {
  return {
    supplierId: 'hotelbeds-transfers',
    supplierName: 'Hotelbeds APItude Transfers (Mock)',
    searchTransfers: (req) => mock.searchTransfers(req),
    bookTransfer: (req) => mock.bookTransfer(req),
    getTransferBooking: (ref) => mock.getTransferBooking(ref),
    cancelTransfer: (ref) => mock.cancelTransfer(ref),
    async healthCheck() {
      return { healthy: await mock.isAvailable(), latencyMs: 1 };
    },
  };
}

/**
 * Zero-key end-to-end walkthrough across Activities (Agent 20.8),
 * Transfers (Agent 20.9), and Event Ticketing (MockTicketEvolutionAdapter)
 * with single-use HMAC bound approval tokens guarding every mutation.
 */
export async function runVerticalsDemo(): Promise<VerticalsDemoResult> {
  const hbMock = new MockHotelbedsAdapter();
  const activityAdapter = wrapMockActivityAdapter(hbMock);
  const transferAdapter = wrapMockTransferAdapter(hbMock);
  const eventAdapter = new MockTicketEvolutionAdapter();

  const activityAgent = new ActivitySearchAgent(activityAdapter);
  const transferAgent = new TransferSearchAgent(transferAdapter);
  await Promise.all([activityAgent.initialize(), transferAgent.initialize()]);

  const sessionId = 'demo-verticals-session';
  const agentId = 'demo-verticals-agent';
  const tokenStore = new InMemoryBoundApprovalTokenStore();
  const approvedOps = createApprovedVerticalOperations(
    { activity: activityAdapter, transfer: transferAdapter, eventTicketing: eventAdapter },
    { secret: DEMO_SECRET, store: tokenStore, sessionId, agentId },
  );

  const steps: VerticalsDemoStep[] = [];
  let stepNo = 1;
  let unapprovedBlockedCount = 0;
  let replayBlockedCount = 0;
  let crossOpBlockedCount = 0;

  const issue = (operation: string, input: unknown): string =>
    issueBoundApprovalToken({
      sessionId,
      agentId,
      input: verticalMutationApprovalInput(operation, input),
      secret: DEMO_SECRET,
    });

  // 1. Search / list inventory via agents & mock adapter
  const actSearch = await activityAgent.execute({
    data: { destination: 'BCN', dateFrom: '2026-09-15', dateTo: '2026-09-16', adults: 2 },
  });
  const firstActivity = actSearch.data.offers[0];
  if (!firstActivity) throw new Error('Mock activity search returned no offers');
  steps.push({
    step: stepNo++,
    vertical: 'activities',
    operation: 'searchActivities',
    status: 'ok',
    detail: `code=${firstActivity.activityCode}, name="${firstActivity.name}", from=${firstActivity.fromPrice} ${firstActivity.currency}`,
  });

  const trfSearch = await transferAgent.execute({
    data: {
      originType: 'A',
      originCode: 'BCN',
      destinationType: 'H',
      destinationCode: '57',
      outboundDate: '2026-09-15',
      outboundTime: '14:30:00',
      adults: 2,
    },
  });
  const firstTransfer = trfSearch.data.offers[0];
  if (!firstTransfer) throw new Error('Mock transfer search returned no offers');
  steps.push({
    step: stepNo++,
    vertical: 'transfers',
    operation: 'searchTransfers',
    status: 'ok',
    detail: `code=${firstTransfer.transferCode}, type=${firstTransfer.transferType}, price=${firstTransfer.price} ${firstTransfer.currency}`,
  });

  const events = await eventAdapter.searchEvents({ city: 'Chicago' });
  const firstEvent = events[0];
  if (!firstEvent) throw new Error('Mock event search returned no events');
  const listings = await eventAdapter.listTicketGroups({ eventId: firstEvent.eventId, quantity: 2 });
  const firstListing = listings[0];
  if (!firstListing) throw new Error('Mock ticket listings returned no offers');
  steps.push({
    step: stepNo++,
    vertical: 'events',
    operation: 'listTicketGroups',
    status: 'ok',
    detail: `event=${firstEvent.eventId}, ticketGroup=${firstListing.ticketGroupId}, price=${firstListing.wholesalePrice.amount} ${firstListing.wholesalePrice.currency}`,
  });

  // 2. Unapproved mutation rejected
  const actBookReq = {
    activityCode: firstActivity.activityCode,
    modalityCode: 'TOUR_GUIDE|EN|1',
    rateKey: 'mock-act-ratekey-group-1',
    date: '2026-09-15',
    paxes: [{ age: 30 }, { age: 30 }],
    holder: { name: 'Ada', surname: 'Lovelace' },
    clientReference: 'OTAIP-V-ACT-1',
    idempotencyKey: 'demo-v-act-1',
  };
  const trfBookReq = {
    transferCode: firstTransfer.transferCode,
    holder: { name: 'Ada', surname: 'Lovelace' },
    passengers: [{ type: 'ADULT' as const, name: 'Ada', surname: 'Lovelace' }],
    clientReference: 'OTAIP-V-TRF-1',
    idempotencyKey: 'demo-v-trf-1',
  };
  const evtOrderReq = {
    items: [
      {
        ticketGroupId: firstListing.ticketGroupId,
        quantity: 2,
        price: firstListing.wholesalePrice,
        ...(firstListing.deliveryFormat ? { deliveryFormat: firstListing.deliveryFormat } : {}),
      },
    ],
    clientReference: 'OTAIP-V-EVT-1',
    idempotencyKey: 'demo-v-evt-1',
  };

  for (const check of [
    {
      vertical: 'activities' as const,
      operation: 'bookActivity (unapproved)',
      fn: () => approvedOps.bookActivity(actBookReq),
    },
    {
      vertical: 'transfers' as const,
      operation: 'bookTransfer (unapproved)',
      fn: () => approvedOps.bookTransfer(trfBookReq),
    },
    {
      vertical: 'events' as const,
      operation: 'createOrder (unapproved)',
      fn: () => approvedOps.createOrder(evtOrderReq),
    },
  ]) {
    try {
      await check.fn();
      steps.push({
        step: stepNo++,
        vertical: check.vertical,
        operation: check.operation,
        status: 'ok',
        detail: 'ERROR: unapproved mutation succeeded',
      });
    } catch (err) {
      const code = err instanceof VerticalApprovalError ? err.code : 'UNKNOWN';
      unapprovedBlockedCount += 1;
      steps.push({
        step: stepNo++,
        vertical: check.vertical,
        operation: check.operation,
        status: 'blocked',
        code,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 3. Cross-operation token reuse blocked (activity token cannot authorize transfer or event order)
  const actBookTok = issue('bookActivity', actBookReq);
  for (const crossCheck of [
    {
      vertical: 'transfers' as const,
      operation: 'bookTransfer (activity token)',
      fn: () => approvedOps.bookTransfer(trfBookReq, actBookTok),
    },
    {
      vertical: 'events' as const,
      operation: 'createOrder (activity token)',
      fn: () => approvedOps.createOrder(evtOrderReq, actBookTok),
    },
  ]) {
    try {
      await crossCheck.fn();
      steps.push({
        step: stepNo++,
        vertical: crossCheck.vertical,
        operation: crossCheck.operation,
        status: 'ok',
        detail: 'ERROR: cross-operation token was accepted',
      });
    } catch (err) {
      const code = err instanceof VerticalApprovalError ? err.code : 'UNKNOWN';
      if (code === 'APPROVAL_TOKEN_INPUT_MISMATCH') crossOpBlockedCount += 1;
      steps.push({
        step: stepNo++,
        vertical: crossCheck.vertical,
        operation: crossCheck.operation,
        status: 'blocked',
        code,
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 4. Valid single-use tokens authorize each mutation once
  const actBooked = await approvedOps.bookActivity(actBookReq, actBookTok);
  steps.push({
    step: stepNo++,
    vertical: 'activities',
    operation: 'bookActivity (approved)',
    status: 'ok',
    detail: `ref=${actBooked.bookingReference}, status=${actBooked.status}`,
  });

  // 5. Replaying activity token is blocked
  try {
    await approvedOps.bookActivity(actBookReq, actBookTok);
    steps.push({
      step: stepNo++,
      vertical: 'activities',
      operation: 'bookActivity (replay)',
      status: 'ok',
      detail: 'ERROR: replayed token was accepted',
    });
  } catch (err) {
    const code = err instanceof VerticalApprovalError ? err.code : 'UNKNOWN';
    if (code === 'APPROVAL_TOKEN_REPLAYED') replayBlockedCount += 1;
    steps.push({
      step: stepNo++,
      vertical: 'activities',
      operation: 'bookActivity (replay)',
      status: 'blocked',
      code,
      detail: err instanceof Error ? err.message : String(err),
    });
  }

  const actCancelInput = {
    bookingReference: actBooked.bookingReference,
    idempotencyKey: 'demo-v-act-cxl-1',
  };
  const actCancelled = await approvedOps.cancelActivity(
    actBooked.bookingReference,
    { idempotencyKey: 'demo-v-act-cxl-1' },
    issue('cancelActivity', actCancelInput),
  );
  steps.push({
    step: stepNo++,
    vertical: 'activities',
    operation: 'cancelActivity (approved)',
    status: 'ok',
    detail: `ref=${actCancelled.cancellationReference}, status=${actCancelled.status}`,
  });

  const trfBookTok = issue('bookTransfer', trfBookReq);
  const trfBooked = await approvedOps.bookTransfer(trfBookReq, trfBookTok);
  steps.push({
    step: stepNo++,
    vertical: 'transfers',
    operation: 'bookTransfer (approved)',
    status: 'ok',
    detail: `ref=${trfBooked.bookingReference}, status=${trfBooked.status}`,
  });

  const trfCancelInput = {
    bookingReference: trfBooked.bookingReference,
    idempotencyKey: 'demo-v-trf-cxl-1',
  };
  const trfCancelled = await approvedOps.cancelTransfer(
    trfBooked.bookingReference,
    { idempotencyKey: 'demo-v-trf-cxl-1' },
    issue('cancelTransfer', trfCancelInput),
  );
  steps.push({
    step: stepNo++,
    vertical: 'transfers',
    operation: 'cancelTransfer (approved)',
    status: 'ok',
    detail: `ref=${trfCancelled.cancellationReference}, status=${trfCancelled.status}`,
  });

  const evtOrderTok = issue('createOrder', evtOrderReq);
  const evtOrder = await approvedOps.createOrder(evtOrderReq, evtOrderTok);
  steps.push({
    step: stepNo++,
    vertical: 'events',
    operation: 'createOrder (approved)',
    status: 'ok',
    detail: `orderId=${evtOrder.orderId}, state=${evtOrder.state}, total=${evtOrder.totalPrice?.amount ?? '0'} ${evtOrder.totalPrice?.currency ?? 'USD'}`,
  });

  const blockedSteps = steps.filter((s) => s.status === 'blocked');
  return {
    mode: 'zero-key-mock-verticals',
    adapters: ['MockHotelbedsAdapter', 'MockTicketEvolutionAdapter'],
    agents: ['ActivitySearchAgent (20.8)', 'TransferSearchAgent (20.9)'],
    steps,
    summary: {
      total_steps: steps.length,
      ok_steps: steps.length - blockedSteps.length,
      blocked_steps: blockedSteps.length,
      unapproved_blocked: unapprovedBlockedCount === 3,
      replay_blocked: replayBlockedCount === 1,
      cross_operation_blocked: crossOpBlockedCount === 2,
    },
  };
}

export const demoCommand = new Command('demo')
  .description(
    'Run a zero-key search -> price -> hallucination-blocked -> book -> ticket walkthrough using mock adapters',
  )
  .option('--json', 'Output full walkthrough transcript as JSON')
  .option('--verticals', 'Run zero-key Activities (20.8), Transfers (20.9), and Event Ticketing approval-gated walkthrough')
  .action(async (opts: { json?: boolean; verticals?: boolean }) => {
    if (opts.verticals) {
      const result = await runVerticalsDemo();
      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      console.log('');
      console.log('  OTAIP Zero-Key Verticals Demo (Activities 20.8 + Transfers 20.9 + Event Ticketing)');
      console.log('  ' + '='.repeat(80));
      for (const s of result.steps) {
        const badge = s.status === 'ok' ? 'PASS   ' : 'BLOCKED';
        console.log(`  [${s.step}] ${badge} [${s.vertical}] ${s.operation}`);
        console.log(`      ${s.code ? `${s.code}: ` : ''}${s.detail}`);
      }
      console.log('  ' + '='.repeat(80));
      console.log(
        `  Done: ${result.summary.ok_steps} passed, ${result.summary.blocked_steps} blocked (unapproved=${result.summary.unapproved_blocked}, replay=${result.summary.replay_blocked}, cross_op=${result.summary.cross_operation_blocked})`,
      );
      console.log('  No API keys used. All adapter responses are deterministic mock fixtures.');
      console.log('');
      return;
    }

    const result = await runDemo();

    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    console.log('');
    console.log('  OTAIP Zero-Key Demo (MockDuffelAdapter + MockHotelbedsAdapter)');
    console.log('  ' + '='.repeat(68));
    for (const s of result.steps) {
      const badge = s.status === 'ok' ? 'PASS   ' : 'BLOCKED';
      console.log(`  [${s.step}] ${badge} ${s.label}`);
      if (s.reason) {
        console.log(`      reason: ${s.reason} (${s.detail})`);
      } else {
        console.log(`      ${s.detail}`);
      }
    }
    console.log('  ' + '='.repeat(68));
    console.log(
      `  Done: ${result.summary.ok_steps} passed, ${result.summary.hallucinations_caught} hallucinations blocked, replay rejected=${result.summary.replay_blocked}`,
    );
    console.log('  No API keys used. All adapter responses are deterministic mock fixtures.');
    console.log('');
  });
