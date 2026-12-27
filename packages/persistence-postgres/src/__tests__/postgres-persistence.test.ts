import { describe, it, expect } from 'vitest';
import { runCasConformanceSuite } from '@otaip/core';
import {
  OTAIP_CAS_SCHEMA_SQL,
  PostgresCompareAndSwapPersistenceAdapter,
  PostgresVersionedAggregateStore,
  applyPostgresMigrations,
  buildSchemaSql,
} from '../index.js';
import type { PgClient, PgPool, PgQueryResult } from '../types.js';

interface FakeKvRow {
  value: unknown;
  expires_at: number | null;
}

interface FakeAggRow {
  version: number;
  data: unknown;
}

/**
 * In-memory fake implementing the exact SQL statements issued by
 * PostgresCompareAndSwapPersistenceAdapter and PostgresVersionedAggregateStore,
 * with serialized async transactions to simulate row-level FOR UPDATE locks.
 */
function createFakePgPool(): PgPool {
  const kv = new Map<string, FakeKvRow>();
  const agg = new Map<string, FakeAggRow>();
  let txChain: Promise<void> = Promise.resolve();

  const execQuery = async <TRow>(
    text: string,
    values: readonly unknown[] = [],
  ): Promise<PgQueryResult<TRow>> => {
    const sql = text.replace(/\s+/g, ' ').trim();

    if (sql.startsWith('CREATE TABLE') || sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
      return { rows: [], rowCount: 0 };
    }

    // KV SELECT value, expires_at
    if (sql.startsWith('SELECT value, expires_at FROM')) {
      const key = String(values[0]);
      const row = kv.get(key);
      if (!row) return { rows: [], rowCount: 0 };
      return { rows: [{ value: structuredClone(row.value), expires_at: row.expires_at } as TRow], rowCount: 1 };
    }

    // KV SELECT key LIKE ...
    if (sql.startsWith('SELECT key FROM') && sql.includes('LIKE')) {
      const rawPattern = String(values[0]).replace(/%$/, '').replace(/\\([%_\\])/g, '$1');
      const nowMs = Number(values[1]);
      const rows = [...kv.entries()]
        .filter(([k, r]) => k.startsWith(rawPattern) && (r.expires_at === null || r.expires_at >= nowMs))
        .map(([key]) => ({ key }) as TRow)
        .sort((a, b) =>
          String((a as { key: string }).key).localeCompare(String((b as { key: string }).key)),
        );
      return { rows, rowCount: rows.length };
    }

    // KV setIfAbsent (ON CONFLICT ... WHERE expires_at < $4)
    if (sql.includes('INSERT INTO') && sql.includes('ON CONFLICT (key) DO UPDATE') && sql.includes('WHERE')) {
      const key = String(values[0]);
      const value = JSON.parse(String(values[1]));
      const expiresAt = values[2] === null ? null : Number(values[2]);
      const nowMs = Number(values[3]);
      const existing = kv.get(key);
      if (existing && (existing.expires_at === null || existing.expires_at >= nowMs)) {
        return { rows: [], rowCount: 0 };
      }
      kv.set(key, { value, expires_at: expiresAt });
      return { rows: [{ key } as TRow], rowCount: 1 };
    }

    // KV upsert (set / compareAndSet write)
    if (sql.includes('INSERT INTO') && sql.includes('ON CONFLICT (key) DO UPDATE')) {
      const key = String(values[0]);
      const value = JSON.parse(String(values[1]));
      const expiresAt = values[2] === null ? null : Number(values[2]);
      kv.set(key, { value, expires_at: expiresAt });
      return { rows: [], rowCount: 1 };
    }

    // KV delete active
    if (sql.startsWith('DELETE FROM') && sql.includes('RETURNING key') && sql.includes('expires_at IS NULL OR')) {
      const key = String(values[0]);
      const nowMs = Number(values[1]);
      const row = kv.get(key);
      if (row && (row.expires_at === null || row.expires_at >= nowMs)) {
        kv.delete(key);
        return { rows: [{ key } as TRow], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }

    // KV delete expired
    if (sql.startsWith('DELETE FROM') && sql.includes('expires_at IS NOT NULL AND')) {
      if (values.length === 2) {
        const key = String(values[0]);
        const nowMs = Number(values[1]);
        const row = kv.get(key);
        if (row && row.expires_at !== null && row.expires_at < nowMs) {
          kv.delete(key);
          return { rows: [{ key } as TRow], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }
      const nowMs = Number(values[0]);
      let removed = 0;
      for (const [k, r] of kv.entries()) {
        if (r.expires_at !== null && r.expires_at < nowMs) {
          kv.delete(k);
          removed += 1;
        }
      }
      return { rows: [], rowCount: removed };
    }

    // Aggregate SELECT
    if (sql.startsWith('SELECT version, data FROM')) {
      const id = String(values[0]);
      const row = agg.get(id);
      if (!row) return { rows: [], rowCount: 0 };
      return { rows: [{ version: row.version, data: structuredClone(row.data) } as TRow], rowCount: 1 };
    }

    // Aggregate CREATE
    if (sql.includes('INSERT INTO') && sql.includes('ON CONFLICT (aggregate_id) DO NOTHING')) {
      const id = String(values[0]);
      const data = JSON.parse(String(values[1]));
      if (agg.has(id)) return { rows: [], rowCount: 0 };
      agg.set(id, { version: 1, data });
      return { rows: [{ aggregate_id: id } as TRow], rowCount: 1 };
    }

    // Aggregate UPDATE
    if (sql.startsWith('UPDATE') && sql.includes('version = version + 1')) {
      const id = String(values[0]);
      const expectedVersion = Number(values[1]);
      const data = JSON.parse(String(values[2]));
      const row = agg.get(id);
      if (!row || row.version !== expectedVersion) return { rows: [], rowCount: 0 };
      const nextVersion = row.version + 1;
      agg.set(id, { version: nextVersion, data });
      return { rows: [{ version: nextVersion } as TRow], rowCount: 1 };
    }

    throw new Error(`FakePgPool unhandled SQL: ${sql}`);
  };

  return {
    query: execQuery,
    async connect(): Promise<PgClient> {
      let releaseLock: () => void = () => {};
      let snapshotKv: Map<string, FakeKvRow> | null = null;
      let snapshotAgg: Map<string, FakeAggRow> | null = null;

      return {
        async query<TRow>(text: string, values?: readonly unknown[]) {
          const sql = text.trim();
          if (sql === 'BEGIN') {
            let acquired!: () => void;
            const prev = txChain;
            txChain = new Promise<void>((resolve) => {
              acquired = resolve;
            });
            await prev;
            releaseLock = acquired;
            snapshotKv = structuredClone(kv);
            snapshotAgg = structuredClone(agg);
            return { rows: [], rowCount: 0 };
          }
          if (sql === 'COMMIT') {
            snapshotKv = null;
            snapshotAgg = null;
            const done = releaseLock;
            releaseLock = () => {};
            done();
            return { rows: [], rowCount: 0 };
          }
          if (sql === 'ROLLBACK') {
            if (snapshotKv) {
              kv.clear();
              for (const [k, v] of snapshotKv) kv.set(k, v);
            }
            if (snapshotAgg) {
              agg.clear();
              for (const [k, v] of snapshotAgg) agg.set(k, v);
            }
            const done = releaseLock;
            releaseLock = () => {};
            done();
            return { rows: [], rowCount: 0 };
          }
          return execQuery<TRow>(text, values);
        },
        release() {
          releaseLock();
          releaseLock = () => {};
        },
      };
    },
  };
}

describe('PostgresCompareAndSwapPersistenceAdapter & PostgresVersionedAggregateStore', () => {
  it('passes shared CAS conformance suite (DoD #2, #3, #6, #8)', async () => {
    let pool = createFakePgPool();
    const report = await runCasConformanceSuite({
      createPersistence: async () => {
        pool = createFakePgPool();
        await applyPostgresMigrations(pool);
        return new PostgresCompareAndSwapPersistenceAdapter(pool);
      },
      createAggregateStore: async () => {
        pool = createFakePgPool();
        await applyPostgresMigrations(pool);
        return new PostgresVersionedAggregateStore(pool);
      },
    });
    expect(report.passed).toEqual([
      'crud-prefix-ttl',
      'cas-concurrent-atomicity',
      'versioned-aggregate-occ',
      'effect-ledger-parity-and-money-path',
      'approval-token-replay-protection',
    ]);
  });

  it('rejects unsafe SQL table identifiers and builds custom schema SQL', () => {
    expect(OTAIP_CAS_SCHEMA_SQL).toContain('CREATE TABLE IF NOT EXISTS otaip_kv');
    expect(OTAIP_CAS_SCHEMA_SQL).toContain('CREATE TABLE IF NOT EXISTS otaip_aggregates');
    expect(buildSchemaSql({ kvTable: 'custom_kv', aggregateTable: 'custom_agg' })).toContain(
      'CREATE TABLE IF NOT EXISTS custom_kv',
    );
    expect(() => buildSchemaSql({ kvTable: 'bad; DROP TABLE users;--' })).toThrow(
      /Invalid SQL identifier/,
    );
  });

  it('rolls back transaction if query fails during compareAndSet', async () => {
    const basePool = createFakePgPool();
    const failingPool: PgPool = {
      query: basePool.query,
      async connect() {
        const client = await basePool.connect();
        return {
          async query<TRow>(text: string, values?: readonly unknown[]) {
            if (text.includes('INSERT INTO')) {
              throw new Error('simulated db error');
            }
            return client.query<TRow>(text, values);
          },
          release: client.release,
        };
      },
    };
    const adapter = new PostgresCompareAndSwapPersistenceAdapter(failingPool);
    await expect(adapter.compareAndSet('k', undefined, { a: 1 })).rejects.toThrow(
      'simulated db error',
    );
  });

  const liveUrl = process.env['OTAIP_TEST_POSTGRES_URL'];
  it.skipIf(!liveUrl)('live PostgreSQL conformance (set OTAIP_TEST_POSTGRES_URL)', async () => {
    // Dynamic optional import so offline CI never requires `pg`.
    const pgMod = (await import('pg')) as unknown as {
      Pool: new (opts: { connectionString: string }) => PgPool & { end(): Promise<void> };
    };
    const pool = new pgMod.Pool({ connectionString: liveUrl! });
    const kvTable = `otaip_kv_test_${Date.now()}`;
    const aggregateTable = `otaip_agg_test_${Date.now()}`;
    try {
      await applyPostgresMigrations(pool, { kvTable, aggregateTable });
      const report = await runCasConformanceSuite({
        createPersistence: async () =>
          new PostgresCompareAndSwapPersistenceAdapter(pool, { kvTable, aggregateTable }),
        createAggregateStore: async () =>
          new PostgresVersionedAggregateStore(pool, { kvTable, aggregateTable }),
        cleanup: async () => {
          await pool.query(`TRUNCATE TABLE ${kvTable}, ${aggregateTable}`);
        },
      });
      expect(report.passed).toHaveLength(5);
    } finally {
      await pool.query(`DROP TABLE IF EXISTS ${kvTable}, ${aggregateTable}`);
      await pool.end();
    }
  });
});
