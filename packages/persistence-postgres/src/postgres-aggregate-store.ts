/**
 * PostgreSQL optimistic-concurrency VersionedAggregateStore.
 *
 * Uses `INSERT ... ON CONFLICT DO NOTHING` for `create` and conditional
 * `UPDATE ... SET version = version + 1 WHERE aggregate_id = $1 AND version = $2`
 * for `update`.
 */

import {
  canonicalJson,
  type VersionedAggregate,
  type VersionedAggregateStore,
} from '@otaip/core';
import {
  assertSafeIdentifier,
  type PgClient,
  type PostgresPersistenceOptions,
} from './types.js';

interface AggregateRow {
  readonly version: number | string;
  readonly data: unknown;
}

function parseData<T>(raw: unknown): T {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as T;
    }
  }
  return raw as T;
}

export class PostgresVersionedAggregateStore implements VersionedAggregateStore {
  private readonly client: PgClient;
  private readonly table: string;

  constructor(client: PgClient, options?: PostgresPersistenceOptions) {
    this.client = client;
    this.table = assertSafeIdentifier(
      options?.aggregateTable ?? 'otaip_aggregates',
      'aggregateTable',
    );
  }

  async get<T>(aggregateId: string): Promise<VersionedAggregate<T> | null> {
    const res = await this.client.query<AggregateRow>(
      `SELECT version, data FROM ${this.table} WHERE aggregate_id = $1`,
      [aggregateId],
    );
    const row = res.rows[0];
    if (!row) return null;
    return {
      version: Number(row.version),
      data: parseData<T>(row.data),
    };
  }

  async create<T>(aggregateId: string, data: T): Promise<boolean> {
    const res = await this.client.query<{ aggregate_id: string }>(
      `INSERT INTO ${this.table} (aggregate_id, version, data, updated_at)
       VALUES ($1, 1, $2::jsonb, NOW())
       ON CONFLICT (aggregate_id) DO NOTHING
       RETURNING aggregate_id`,
      [aggregateId, canonicalJson(data)],
    );
    return (res.rowCount ?? res.rows.length) > 0;
  }

  async update<T>(
    aggregateId: string,
    expectedVersion: number,
    data: T,
  ): Promise<boolean> {
    const res = await this.client.query<{ version: number | string }>(
      `UPDATE ${this.table}
       SET version = version + 1,
           data = $3::jsonb,
           updated_at = NOW()
       WHERE aggregate_id = $1
         AND version = $2
       RETURNING version`,
      [aggregateId, expectedVersion, canonicalJson(data)],
    );
    return (res.rowCount ?? res.rows.length) > 0;
  }
}
