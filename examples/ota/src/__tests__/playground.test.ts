/**
 * Integration tests for /api/playground/* — interactive API explorer.
 *
 * Exercises dynamic dispatch across the 18 playground-registered agents through the
 * 6-gate PipelineOrchestrator, including live intent-lock and action-class
 * enforcement, plus catalog schema metadata.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { MockOtaAdapter } from '../mock-ota-adapter.js';
import { buildApp } from '../server.js';

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp({
    adapter: new MockOtaAdapter(),
    initResolver: true,
    security: { rateLimit: false, helmet: false, cors: false },
  });
  await app.ready();
}, 60_000);

afterAll(async () => {
  await app.close();
});

describe('GET /api/playground/catalog', () => {
  it('returns all 77 discovered agents, the 18 playground-executable IDs, and JSON schemas', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/playground/catalog' });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      agents: Array<{ id: string; name: string; has_contract: boolean; action_type?: string }>;
      executable_ids: string[];
      schemas: Record<
        string,
        {
          description: string;
          example_input: unknown;
          action_type?: string;
          input_schema?: Record<string, unknown>;
        }
      >;
    };
    expect(body.agents.length).toBeGreaterThanOrEqual(77);
    expect(body.executable_ids).toHaveLength(18);
    expect(body.executable_ids).toContain('0.1');
    expect(body.executable_ids).toContain('3.1');
    expect(body.executable_ids).toContain('4.1');
    expect(body.executable_ids).toContain('9.9');
    expect(body.schemas['0.1']?.example_input).toEqual({ code: 'JFK', code_type: 'iata' });
    expect(body.schemas['0.1']?.input_schema).toBeDefined();
    expect(body.schemas['4.1']?.action_type).toBe('mutation_irreversible');
  });
});

describe('POST /api/playground/search', () => {
  it('runs a search through the configured adapter', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/search',
      payload: {
        origin: 'JFK',
        destination: 'LAX',
        date: '2026-08-15',
        passengers: 1,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      offers: unknown[];
      totalFound: number;
      sources: string[];
      duration_ms: number;
    };
    expect(Array.isArray(body.offers)).toBe(true);
    expect(body.totalFound).toBe(body.offers.length);
    expect(typeof body.duration_ms).toBe('number');
  });

  it('rejects malformed origin via AJV body schema', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/search',
      payload: { origin: 'JF', destination: 'LAX', date: '2026-08-15', passengers: 1 },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /api/playground/agent', () => {
  it('executes AirportCodeResolver (0.1) through PipelineOrchestrator with gate results', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/agent',
      payload: {
        agent_id: '0.1',
        input: { code: 'JFK', code_type: 'iata' },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      agent_id: string;
      ok: boolean;
      status: string;
      gate_results: Array<{ gate: string; passed: boolean }>;
      output: { data: { resolved_airport: { iata_code: string | null } | null } };
      duration_ms: number;
    };
    expect(body.agent_id).toBe('0.1');
    expect(body.ok).toBe(true);
    expect(body.status).toBe('ok');
    expect(body.output.data.resolved_airport?.iata_code).toBe('JFK');
    expect(body.gate_results.map((g) => g.gate)).toEqual(
      expect.arrayContaining(['intent_lock', 'schema_in', 'semantic_in', 'cross_agent', 'schema_out', 'confidence']),
    );
    expect(body.gate_results.every((g) => g.passed)).toBe(true);
  }, 30_000);

  it('executes additional contracted query agents (0.2 AirlineCodeMapper, 9.6 PerformanceAudit)', async () => {
    const airlineRes = await app.inject({
      method: 'POST',
      url: '/api/playground/agent',
      payload: { agent_id: '0.2', input: { code: 'AA', code_type: 'iata' } },
    });
    expect(airlineRes.statusCode).toBe(200);
    expect((airlineRes.json() as { ok: boolean }).ok).toBe(true);

    const auditRes = await app.inject({
      method: 'POST',
      url: '/api/playground/agent',
      payload: {
        agent_id: '9.6',
        input: {
          time_window: {
            from: '2026-03-31T00:00:00.000Z',
            to: '2026-04-01T00:00:00.000Z',
          },
        },
      },
    });
    expect(auditRes.statusCode).toBe(200);
    expect((auditRes.json() as { ok: boolean }).ok).toBe(true);
  }, 30_000);

  it('blocks mid-flow destination drift at the intent_lock gate', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/agent',
      payload: {
        agent_id: '1.1',
        input: {
          origin: 'JFK',
          destination: 'CDG',
          departure_date: '2026-08-15',
          passengers: [{ type: 'ADT', count: 1 }],
        },
        intent: {
          origin: 'JFK',
          destination: 'LAX',
          outboundDate: '2026-08-15',
          passengerCount: 1,
        },
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      ok: boolean;
      reason: string;
      failure_class: string;
      gate_results: Array<{ gate: string; passed: boolean }>;
    };
    expect(body.ok).toBe(false);
    expect(body.reason).toBe('intent_lock');
    expect(body.failure_class).toBe('validation');
    expect(body.gate_results.find((g) => g.gate === 'intent_lock')?.passed).toBe(false);
  }, 30_000);

  it('blocks irreversible ticket issuance (4.1) at action_class without HMAC approval token', async () => {
    const catalog = (await app.inject({ method: 'GET', url: '/api/playground/catalog' })).json() as {
      schemas: Record<string, { example_input: unknown }>;
    };
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/agent',
      payload: {
        agent_id: '4.1',
        input: catalog.schemas['4.1']?.example_input,
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      ok: boolean;
      reason: string;
      sandboxed: boolean;
      gate_results: Array<{ gate: string; passed: boolean }>;
    };
    expect(body.ok).toBe(false);
    expect(body.sandboxed).toBe(true);
    expect(body.reason).toBe('action_class_blocked');
    expect(body.gate_results.find((g) => g.gate === 'action_class')?.passed).toBe(false);
  }, 30_000);

  it('executes every seeded sample payload through the 6-gate pipeline cleanly (4.1 blocked at action_class)', async () => {
    const catalog = (await app.inject({ method: 'GET', url: '/api/playground/catalog' })).json() as {
      executable_ids: string[];
      schemas: Record<string, { example_input: unknown; action_type?: string }>;
    };
    const failures: Array<{ id: string; reason: string; issues: unknown }> = [];
    for (const id of catalog.executable_ids) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/playground/agent',
        payload: {
          agent_id: id,
          input: catalog.schemas[id]?.example_input,
        },
      });
      if (res.statusCode !== 200) {
        failures.push({ id, reason: `HTTP_${res.statusCode}`, issues: res.body });
        continue;
      }
      const body = res.json() as { ok: boolean; reason?: string; issues?: unknown; gate_results: Array<{ gate: string; passed: boolean }> };
      if (id === '4.1') {
        if (body.ok || body.reason !== 'action_class_blocked') {
          failures.push({ id, reason: `expected action_class_blocked got ok=${body.ok} reason=${body.reason ?? ''}`, issues: body.issues });
        }
      } else if (!body.ok) {
        failures.push({ id, reason: body.reason ?? 'unknown', issues: body.issues });
      }
    }
    expect(failures).toEqual([]);
  }, 60_000);

  it('returns 501 with a clear message for agents not wired in the playground', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/agent',
      payload: { agent_id: '99.99', input: {} },
    });
    expect(res.statusCode).toBe(501);
    const body = res.json() as { error: string; agent_id: string; hint: string };
    expect(body.agent_id).toBe('99.99');
    expect(body.error).toContain('not yet wired for interactive playground execution');
    expect(body.hint).toContain('executable_ids');
  });
});

describe('POST /api/playground/adapter', () => {
  it('runs the adapter health check', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/adapter',
      payload: { operation: 'isAvailable' },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { operation: string; output: boolean };
    expect(body.operation).toBe('isAvailable');
    expect(typeof body.output).toBe('boolean');
  });

  it('rejects an unknown operation', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/playground/adapter',
      payload: { operation: 'book' },
    });
    expect(res.statusCode).toBe(400);
  });
});
