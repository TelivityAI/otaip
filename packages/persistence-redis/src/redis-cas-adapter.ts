/**
 * Redis-backed CompareAndSwapPersistenceAdapter using atomic Lua scripts.
 *
 * Declares `durability: 'durable'`; operators must enable Redis persistence
 * (AOF `appendfsync everysec` / `always` and/or replica failover) in production
 * to satisfy crash-survival guarantees.
 */

import { canonicalJson, type CompareAndSwapPersistenceAdapter } from '@otaip/core';
import {
  REDIS_CAS_ABSENT_SENTINEL,
  REDIS_COMPARE_AND_SET_SCRIPT,
  REDIS_SET_IF_ABSENT_SCRIPT,
} from './lua-scripts.js';
import type { RedisClient, RedisPersistenceOptions } from './types.js';

function escapeGlob(str: string): string {
  return str.replace(/([*?[\]\\])/g, '\\$1');
}

export class RedisCompareAndSwapPersistenceAdapter
  implements CompareAndSwapPersistenceAdapter
{
  readonly durability = 'durable' as const;
  private readonly client: RedisClient;
  private readonly keyPrefix: string;
  private readonly scanCount: number;

  constructor(client: RedisClient, options?: RedisPersistenceOptions) {
    this.client = client;
    this.keyPrefix = options?.keyPrefix ?? 'otaip:kv:';
    this.scanCount = options?.scanCount ?? 100;
  }

  private fullKey(key: string): string {
    return `${this.keyPrefix}${key}`;
  }

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(this.fullKey(key));
    if (raw === null) return null;
    return JSON.parse(raw) as T;
  }

  async set<T>(key: string, value: T, ttlMs?: number): Promise<void> {
    const serialized = canonicalJson(value);
    if (ttlMs !== undefined && ttlMs > 0) {
      await this.client.set(this.fullKey(key), serialized, 'PX', Math.ceil(ttlMs));
    } else {
      await this.client.set(this.fullKey(key), serialized);
    }
  }

  async delete(key: string): Promise<boolean> {
    const count = await this.client.del(this.fullKey(key));
    return count > 0;
  }

  async has(key: string): Promise<boolean> {
    return (await this.client.exists(this.fullKey(key))) > 0;
  }

  async list(prefix: string): Promise<string[]> {
    const pattern = `${escapeGlob(this.keyPrefix + prefix)}*`;
    const found = new Set<string>();
    let cursor = '0';

    do {
      const [nextCursor, keys] = await this.client.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        this.scanCount,
      );
      cursor = nextCursor;
      for (const k of keys) {
        if (k.startsWith(this.keyPrefix)) {
          found.add(k.slice(this.keyPrefix.length));
        }
      }
    } while (cursor !== '0');

    return [...found].sort();
  }

  async compareAndSet<T>(
    key: string,
    expected: T | undefined,
    value: T,
    ttlMs?: number,
  ): Promise<boolean> {
    const expectedArg =
      expected === undefined ? REDIS_CAS_ABSENT_SENTINEL : canonicalJson(expected);
    const valueArg = canonicalJson(value);
    const ttlArg = ttlMs !== undefined && ttlMs > 0 ? String(Math.ceil(ttlMs)) : '0';
    const result = await this.client.eval(
      REDIS_COMPARE_AND_SET_SCRIPT,
      1,
      this.fullKey(key),
      expectedArg,
      valueArg,
      ttlArg,
    );
    return Number(result) === 1;
  }

  async setIfAbsent<T>(key: string, value: T, ttlMs?: number): Promise<boolean> {
    const valueArg = canonicalJson(value);
    const ttlArg = ttlMs !== undefined && ttlMs > 0 ? String(Math.ceil(ttlMs)) : '0';
    const result = await this.client.eval(
      REDIS_SET_IF_ABSENT_SCRIPT,
      1,
      this.fullKey(key),
      valueArg,
      ttlArg,
    );
    return Number(result) === 1;
  }
}
