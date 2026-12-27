/**
 * Structural PostgreSQL client interfaces compatible with `pg` (node-postgres)
 * Pool/Client as well as custom wrappers and test fakes.
 */

export interface PgQueryResult<TRow = Record<string, unknown>> {
  readonly rows: readonly TRow[];
  readonly rowCount: number | null;
}

export interface PgClient {
  query<TRow = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<PgQueryResult<TRow>>;
  release?(): void;
}

export interface PgPool extends PgClient {
  /** Acquire a dedicated connection for multi-statement transactions. */
  connect(): Promise<PgClient>;
}

export interface PostgresPersistenceOptions {
  /** Table name for key-value CAS entries. Default: 'otaip_kv'. */
  readonly kvTable?: string;
  /** Table name for versioned aggregates. Default: 'otaip_aggregates'. */
  readonly aggregateTable?: string;
  /** Optional clock override in epoch milliseconds (primarily for tests). */
  readonly now?: () => number;
}

const VALID_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export function assertSafeIdentifier(name: string, label: string): string {
  if (!VALID_IDENTIFIER.test(name)) {
    throw new Error(`Invalid SQL identifier for ${label}: '${name}'`);
  }
  return name;
}
