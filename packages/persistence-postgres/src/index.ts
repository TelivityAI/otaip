export type {
  PgClient,
  PgPool,
  PgQueryResult,
  PostgresPersistenceOptions,
} from './types.js';
export {
  OTAIP_CAS_SCHEMA_SQL,
  applyPostgresMigrations,
  buildSchemaSql,
} from './migrations.js';
export { PostgresCompareAndSwapPersistenceAdapter } from './postgres-cas-adapter.js';
export { PostgresVersionedAggregateStore } from './postgres-aggregate-store.js';
