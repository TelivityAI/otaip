-- OTAIP multi-node CAS persistence schema (PostgreSQL 14+)
-- Conforms to CompareAndSwapPersistenceAdapter and VersionedAggregateStore.

CREATE TABLE IF NOT EXISTS otaip_kv (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  expires_at BIGINT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otaip_kv_expires_at
  ON otaip_kv (expires_at)
  WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS otaip_aggregates (
  aggregate_id TEXT PRIMARY KEY,
  version      INTEGER NOT NULL CHECK (version >= 1),
  data         JSONB NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
