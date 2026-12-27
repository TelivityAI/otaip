/**
 * Seeded sample payloads & manifest loader for the OTAIP Playground.
 *
 * Reads `agents.manifest.json` from the repo root so every contracted agent's
 * Zod-derived JSON Schema and metadata are served directly from the single
 * authoritative manifest.
 */

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ManifestAgentEntry {
  id: string;
  name: string;
  stage: string;
  version: string;
  contract_status: 'active' | 'stub';
  has_contract: boolean;
  source_path: string;
  action_type?: 'query' | 'mutation_reversible' | 'mutation_irreversible';
  description?: string;
  input_schema?: Record<string, unknown>;
  output_schema?: Record<string, unknown>;
}

interface ManifestFile {
  total: number;
  with_contract: number;
  agents: ManifestAgentEntry[];
}

function findRepoRoot(): string {
  let cur = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(cur, 'pnpm-workspace.yaml'))) return cur;
    const parent = dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

let cachedManifest: ManifestFile | null = null;

export function loadAgentManifest(): ManifestFile | null {
  if (cachedManifest) return cachedManifest;
  const manifestPath = join(findRepoRoot(), 'agents.manifest.json');
  if (!existsSync(manifestPath)) return null;
  const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as ManifestFile;
  cachedManifest = parsed;
  return parsed;
}

function futureDate(daysAhead: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

/**
 * Valid zero-key sample inputs for every contracted agent in `agents.manifest.json`.
 *
 * Agent `4.1` intentionally omits `approvalToken` so developers immediately see
 * the live `action_class` gate block irreversible mutations without HMAC approval.
 */
export function buildSampleInputs(): Record<
  string,
  {
    description: string;
    example_input: unknown;
    example_intent?: {
      type?: string;
      origin: string;
      destination: string;
      outboundDate: string;
      returnDate?: string;
      passengerCount: number;
      cabinClass?: 'economy' | 'premium_economy' | 'business' | 'first';
    };
  }
> {
  const dep = futureDate(30);
  const ret = futureDate(37);
  const ttl = `${futureDate(7)}T23:59:59Z`;
  const now = new Date();
  const windowFrom = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const windowTo = now.toISOString();

  return {
    '0.1': {
      description: 'Resolve an airport, city, or station code to its canonical record.',
      example_input: { code: 'JFK', code_type: 'iata' },
    },
    '0.2': {
      description: 'Resolve an airline IATA/ICAO code and alliance membership.',
      example_input: { code: 'AA', code_type: 'iata' },
    },
    '0.3': {
      description: 'Decode an ATPCO-style fare basis code into cabin, season, and fare components.',
      example_input: { fare_basis: 'Y26NR', carrier: 'UA' },
    },
    '1.1': {
      description: 'Search normalized flight availability across configured mock adapters.',
      example_input: {
        origin: 'JFK',
        destination: 'LAX',
        departure_date: dep,
        passengers: [{ type: 'ADT', count: 1 }],
        cabin_class: 'economy',
      },
    },
    '1.7': {
      description: 'Search hotel offers across the injected MockHotelbedsAdapter (Orlando MCO fixtures).',
      example_input: {
        operation: 'searchHotels',
        hotel: {
          destination: 'MCO',
          checkIn: dep,
          checkOut: ret,
          rooms: 1,
          adults: 2,
          currency: 'USD',
        },
      },
      example_intent: {
        type: 'playground_inspect',
        origin: 'JFK',
        destination: 'MCO',
        outboundDate: dep,
        returnDate: ret,
        passengerCount: 2,
        cabinClass: 'economy',
      },
    },
    '1.8': {
      description: 'Score and rank flight recommendations using deterministic preferences.',
      example_input: {
        origin: 'JFK',
        destination: 'LAX',
        departureDate: dep,
        preferences: { cabinClass: 'economy', budgetMax: 600 },
        maxRecommendations: 3,
      },
    },
    '2.1': {
      description: 'Inspect structured fare rules for a fare basis, carrier, and city pair.',
      example_input: {
        fare_basis: 'V14NR',
        carrier: 'UA',
        origin: 'JFK',
        destination: 'LHR',
      },
      example_intent: {
        type: 'playground_inspect',
        origin: 'JFK',
        destination: 'LHR',
        outboundDate: dep,
        passengerCount: 1,
        cabinClass: 'economy',
      },
    },
    '2.4': {
      description: 'Build a priced in-memory offer with TTL tracking.',
      example_input: {
        operation: 'buildOffer',
        buildInput: {
          segments: [
            {
              carrier: 'UA',
              flightNumber: '1234',
              origin: 'JFK',
              destination: 'LAX',
              departureDate: dep,
              cabin: 'economy',
            },
          ],
          fare: {
            basis: 'Y26NR',
            cabin: 'economy',
            nuc: '250.00',
            roe: '1.000000',
            baseAmount: '250.00',
            currency: 'USD',
          },
          taxes: [{ code: 'US', amount: '45.00', currency: 'USD' }],
          passengerCount: 1,
          pricingSource: 'NDC',
        },
      },
    },
    '3.1': {
      description: 'Route segments to GDS/NDC/DIRECT channels using the capability matrix.',
      example_input: {
        segments: [
          {
            marketing_carrier: 'AA',
            operating_carrier: 'AA',
            origin: 'JFK',
            destination: 'LAX',
            flight_number: '100',
          },
        ],
        transaction_type: 'shopping',
        vendor: 'sabre',
        include_fallbacks: true,
      },
    },
    '3.2': {
      description: 'Build GDS-ready PNR commands (reversible mutation, sandboxed — no live GDS call).',
      example_input: {
        gds: 'AMADEUS',
        passengers: [
          { last_name: 'LOVELACE', first_name: 'ADA', passenger_type: 'ADT' },
        ],
        segments: [
          {
            carrier: 'UA',
            flight_number: '1234',
            origin: 'JFK',
            destination: 'LAX',
            departure_date: dep,
            booking_class: 'Y',
            quantity: 1,
            status: 'NN',
          },
        ],
        contacts: [{ type: 'PASSENGER', phone: '+12125550100', email: 'ada@example.com' }],
        ticketing: { type: 'TL', time_limit: ttl },
        received_from: 'PLAYGROUND',
      },
    },
    '3.8': {
      description: 'Retrieve a PNR by record locator (sandboxed lookup port).',
      example_input: {
        record_locator: 'ABC123',
        source: 'AMADEUS',
        include_pricing: true,
      },
    },
    '4.1': {
      description: 'Issue an ETR ticket (irreversible mutation — omits approvalToken so action_class blocks it live).',
      example_input: {
        record_locator: 'ABC123',
        issuing_carrier: 'UA',
        passenger_name: 'LOVELACE/ADA',
        segments: [
          {
            carrier: 'UA',
            flight_number: '1234',
            origin: 'JFK',
            destination: 'LAX',
            departure_date: dep,
            departure_time: '08:00',
            booking_class: 'Y',
            fare_basis: 'Y26NR',
          },
        ],
        base_fare: '250.00',
        base_fare_currency: 'USD',
        taxes: [{ code: 'US', amount: '45.00', currency: 'USD' }],
        fare_calculation: 'NYC UA LAX 250.00USD250.00END',
        form_of_payment: { type: 'CASH', amount: '295.00', currency: 'USD' },
      },
    },
    '5.5': {
      description: 'Quote self-service rebooking alternatives using mock availability and ChangeManagement.',
      example_input: {
        originalTicket: {
          ticket_number: '0162345678901',
          issuing_carrier: 'UA',
          passenger_name: 'LOVELACE/ADA',
          record_locator: 'ABC123',
          issue_date: windowFrom.slice(0, 10),
          base_fare: '250.00',
          base_fare_currency: 'USD',
          total_tax: '45.00',
          total_amount: '295.00',
          fare_basis: 'Y26NR',
          is_refundable: false,
          booking_class: 'Y',
          origin: 'JFK',
          destination: 'LAX',
          departure_date: dep,
        },
        newOrigin: 'JFK',
        newDestination: 'LAX',
        newDepartureDate: ret,
        reason: 'schedule_change',
      },
    },
    '5.6': {
      description: 'Manage an in-memory passenger waitlist queue (sandboxed reversible mutation).',
      example_input: {
        operation: 'queryStatus',
        queryStatus: { entryId: 'wl_demo_001' },
      },
    },
    '9.6': {
      description: 'Compute a performance audit report over the in-memory EventStore.',
      example_input: { time_window: { from: windowFrom, to: windowTo } },
    },
    '9.7': {
      description: 'Compute a routing audit report over the in-memory EventStore.',
      example_input: { time_window: { from: windowFrom, to: windowTo } },
    },
    '9.8': {
      description: 'Generate deterministic recommendations from performance and routing reports.',
      example_input: {
        performance_report: {
          report: {
            total_executions: 100,
            success_rate: 0.99,
            avg_duration_ms: 42,
            p95_duration_ms: 110,
            p99_duration_ms: 180,
            error_rate: 0.01,
            degraded_agents: [],
          },
        },
        routing_report: {
          report: {
            total_decisions: 50,
            success_rate: 0.96,
            fallback_rate: 0.04,
            channel_breakdown: {},
          },
        },
      },
    },
    '9.9': {
      description: 'Evaluate platform alert thresholds over the in-memory EventStore.',
      example_input: { time_window: { from: windowFrom, to: windowTo } },
    },
  };
}
