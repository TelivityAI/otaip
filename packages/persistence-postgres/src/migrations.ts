/**
 * SQL migration helpers for PostgreSQL CAS persistence and OCC aggregates.
 */

import { assertSafeIdentifier, type PgClient, type PostgresPersistenceOptions } from './types.js';

export function buildSchemaSql(options?: PostgresPersistenceOptions): string {
  const kvTable = assertSafeIdentifier(options?.kvTable ?? 'otaip_kv', 'kvTable');
  const aggTable = assertSafeIdentifier(
    options?.aggregateTable ?? 'otaip_aggregates',
    'aggregateTable',
  );

  return `
CREATE TABLE IF NOT EXISTS ${kvTable} (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  expires_at BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_${kvTable}_expires_at
  ON ${kvTable} (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS ${aggTable} (
  aggregate_id TEXT PRIMARY KEY,
  version      INTEGER NOT NULL CHECK (version >= 1),
  data         JSONB NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`.trim();
}

export const OTAIP_CAS_SCHEMA_SQL = buildSchemaSql();

/**
 * Apply the idempotent CAS persistence and aggregate store DDL.
 */
export async function applyPostgresMigrations(
  client: PgClient,
  options?: PostgresPersistenceOptions,
): Promise<void> {
  await client.query(buildSchemaSql(options));
}
