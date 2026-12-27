/**
 * PostgreSQL-backed CompareAndSwapPersistenceAdapter for multi-node deployments.
 *
 * Uses transactional `SELECT ... FOR UPDATE` for `compareAndSet` and atomic
 * `INSERT ... ON CONFLICT ... DO UPDATE ... WHERE expires_at < now` for `setIfAbsent`.
 */

import { canonicalJson, type CompareAndSwapPersistenceAdapter } from '@otaip/core';
import { assertSafeIdentifier, type PgClient, type PgPool, type PostgresPersistenceOptions } from './types.js';

interface KvRow {
  readonly value: unknown;
  readonly expires_at: string | number | null;
}

function parseValue<T>(raw: unknown): T {
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return raw as T;
    }
  }
  return raw as T;
}

function isExpired(expiresAt: string | number | null, nowMs: number): boolean {
  if (expiresAt === null || expiresAt === undefined) return false;
  return nowMs > Number(expiresAt);
}

function escapeLikePrefix(prefix: string): string {
  return prefix.replace(/[\\%_]/g, '\\$&');
}

export class PostgresCompareAndSwapPersistenceAdapter
  implements CompareAndSwapPersistenceAdapter
{
  readonly durability = 'durable' as const;
  private readonly pool: PgPool;
  private readonly table: string;
  private readonly now: () => number;

  constructor(pool: PgPool, options?: PostgresPersistenceOptions) {
    this.pool = pool;
    this.table = assertSafeIdentifier(options?.kvTable ?? 'otaip_kv', 'kvTable');
    this.now = options?.now ?? Date.now;
  }

  private async withTransaction<T>(fn: (client: PgClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback failure so the original error propagates.
      }
      throw error;
    } finally {
      client.release?.();
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const res = await this.pool.query<KvRow>(
      `SELECT value, expires_at FROM ${this.table} WHERE key = $1`,
      [key],
    );
    const row = res.rows[0];
    if (!row) return null;
    if (isExpired(row.expires_at, this.now())) {
      await this.pool.query(
        `DELETE FROM ${this.table} WHERE key = $1 AND expires_at IS NOT NULL AND expires_at < $2`,
        [key, this.now()],
      );
      return null;
    }
    return parseValue<T>(row.value);
  }

  async set<T>(key: string, value: T, ttlMs?: number): Promise<void> {
    const expiresAt = ttlMs !== undefined ? this.now() + ttlMs : null;
    await this.pool.query(
      `INSERT INTO ${this.table} (key, value, expires_at, updated_at)
       VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value,
             expires_at = EXCLUDED.expires_at,
             updated_at = NOW()`,
      [key, canonicalJson(value), expiresAt],
    );
  }

  async delete(key: string): Promise<boolean> {
    const nowMs = this.now();
    const res = await this.pool.query<{ key: string }>(
      `DELETE FROM ${this.table}
       WHERE key = $1
         AND (expires_at IS NULL OR expires_at >= $2)
       RETURNING key`,
      [key, nowMs],
    );
    if ((res.rowCount ?? res.rows.length) > 0) return true;
    // Also clean up an expired tombstone if present.
    await this.pool.query(
      `DELETE FROM ${this.table} WHERE key = $1 AND expires_at IS NOT NULL AND expires_at < $2`,
      [key, nowMs],
    );
    return false;
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== null;
  }

  async list(prefix: string): Promise<string[]> {
    const nowMs = this.now();
    const pattern = `${escapeLikePrefix(prefix)}%`;
    const res = await this.pool.query<{ key: string }>(
      `SELECT key FROM ${this.table}
       WHERE key LIKE $1 ESCAPE '\\'
         AND (expires_at IS NULL OR expires_at >= $2)
       ORDER BY key ASC`,
      [pattern, nowMs],
    );
    return res.rows.map((r) => r.key);
  }

  async compareAndSet<T>(
    key: string,
    expected: T | undefined,
    value: T,
    ttlMs?: number,
  ): Promise<boolean> {
    const nowMs = this.now();
    const expiresAt = ttlMs !== undefined ? nowMs + ttlMs : null;
    const serialized = canonicalJson(value);

    return this.withTransaction(async (client) => {
      const sel = await client.query<KvRow>(
        `SELECT value, expires_at FROM ${this.table} WHERE key = $1 FOR UPDATE`,
        [key],
      );
      const row = sel.rows[0];
      const hasLiveRow = row !== undefined && !isExpired(row.expires_at, nowMs);

      if (expected === undefined) {
        if (hasLiveRow) return false;
      } else {
        if (!hasLiveRow) return false;
        const currentCanonical = canonicalJson(parseValue(row.value));
        if (currentCanonical !== canonicalJson(expected)) return false;
      }

      await client.query(
        `INSERT INTO ${this.table} (key, value, expires_at, updated_at)
         VALUES ($1, $2::jsonb, $3, NOW())
         ON CONFLICT (key) DO UPDATE
           SET value = EXCLUDED.value,
               expires_at = EXCLUDED.expires_at,
               updated_at = NOW()`,
        [key, serialized, expiresAt],
      );
      return true;
    });
  }

  async setIfAbsent<T>(key: string, value: T, ttlMs?: number): Promise<boolean> {
    const nowMs = this.now();
    const expiresAt = ttlMs !== undefined ? nowMs + ttlMs : null;
    const res = await this.pool.query<{ key: string }>(
      `INSERT INTO ${this.table} (key, value, expires_at, updated_at)
       VALUES ($1, $2::jsonb, $3, NOW())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value,
             expires_at = EXCLUDED.expires_at,
             updated_at = NOW()
       WHERE ${this.table}.expires_at IS NOT NULL
         AND ${this.table}.expires_at < $4
       RETURNING key`,
      [key, canonicalJson(value), expiresAt, nowMs],
    );
    return (res.rowCount ?? res.rows.length) > 0;
  }

  /** Remove expired rows (suitable for scheduled maintenance). */
  async pruneExpired(): Promise<number> {
    const res = await this.pool.query<{ key: string }>(
      `DELETE FROM ${this.table} WHERE expires_at IS NOT NULL AND expires_at < $1 RETURNING key`,
      [this.now()],
    );
    return res.rowCount ?? res.rows.length;
  }
}
