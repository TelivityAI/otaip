/**
 * Deterministic in-memory ReferenceDataProvider for benchmark runs.
 *
 * Uses standard published IATA airport, airline, and fare-basis codes —
 * no network calls, no random behavior, no invented route/pricing tables.
 */

import type {
  AirlineRef,
  AirportRef,
  FareBasisRef,
  ReferenceDataProvider,
} from '@otaip/core';

const AIRPORTS: Readonly<Record<string, AirportRef>> = {
  JFK: { iataCode: 'JFK', icaoCode: 'KJFK', name: 'John F. Kennedy International', city: 'New York', country: 'US', matchConfidence: 1.0 },
  LAX: { iataCode: 'LAX', icaoCode: 'KLAX', name: 'Los Angeles International', city: 'Los Angeles', country: 'US', matchConfidence: 1.0 },
  ORD: { iataCode: 'ORD', icaoCode: 'KORD', name: "O'Hare International", city: 'Chicago', country: 'US', matchConfidence: 1.0 },
  ATL: { iataCode: 'ATL', icaoCode: 'KATL', name: 'Hartsfield-Jackson Atlanta International', city: 'Atlanta', country: 'US', matchConfidence: 1.0 },
  LHR: { iataCode: 'LHR', icaoCode: 'EGLL', name: 'London Heathrow', city: 'London', country: 'GB', matchConfidence: 1.0 },
  CDG: { iataCode: 'CDG', icaoCode: 'LFPG', name: 'Paris Charles de Gaulle', city: 'Paris', country: 'FR', matchConfidence: 1.0 },
  FRA: { iataCode: 'FRA', icaoCode: 'EDDF', name: 'Frankfurt Airport', city: 'Frankfurt', country: 'DE', matchConfidence: 1.0 },
  SFO: { iataCode: 'SFO', icaoCode: 'KSFO', name: 'San Francisco International', city: 'San Francisco', country: 'US', matchConfidence: 1.0 },
  NRT: { iataCode: 'NRT', icaoCode: 'RJAA', name: 'Narita International', city: 'Tokyo', country: 'JP', matchConfidence: 1.0 },
};

const AIRLINES: Readonly<Record<string, AirlineRef>> = {
  AA: { iataCode: 'AA', icaoCode: 'AAL', name: 'American Airlines', matchConfidence: 1.0 },
  AF: { iataCode: 'AF', icaoCode: 'AFR', name: 'Air France', matchConfidence: 1.0 },
  BA: { iataCode: 'BA', icaoCode: 'BAW', name: 'British Airways', matchConfidence: 1.0 },
  DL: { iataCode: 'DL', icaoCode: 'DAL', name: 'Delta Air Lines', matchConfidence: 1.0 },
  FR: { iataCode: 'FR', icaoCode: 'RYR', name: 'Ryanair', matchConfidence: 1.0 },
  LH: { iataCode: 'LH', icaoCode: 'DLH', name: 'Lufthansa', matchConfidence: 1.0 },
  UA: { iataCode: 'UA', icaoCode: 'UAL', name: 'United Airlines', matchConfidence: 1.0 },
};

const FARE_BASES: Readonly<Record<string, FareBasisRef>> = {
  YOWUS: { fareBasis: 'YOWUS', matchConfidence: 1.0 },
  BLXUS: { fareBasis: 'BLXUS', matchConfidence: 1.0 },
  HOWUS: { fareBasis: 'HOWUS', matchConfidence: 1.0 },
  Y26NR: { fareBasis: 'Y26NR', matchConfidence: 1.0 },
};

export const BENCHMARK_REFERENCE_PROVIDER: ReferenceDataProvider = {
  async resolveAirport(code: string): Promise<AirportRef | null> {
    return AIRPORTS[code.toUpperCase()] ?? null;
  },
  async resolveAirline(code: string): Promise<AirlineRef | null> {
    return AIRLINES[code.toUpperCase()] ?? null;
  },
  async decodeFareBasis(code: string, carrier?: string): Promise<FareBasisRef | null> {
    const ref = FARE_BASES[code.toUpperCase()];
    if (!ref) return null;
    return carrier !== undefined ? { ...ref, carrier: carrier.toUpperCase() } : ref;
  },
};
