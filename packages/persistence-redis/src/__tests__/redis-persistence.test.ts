import { describe, it, expect } from 'vitest';
import { runCasConformanceSuite } from '@otaip/core';
import {
  REDIS_CAS_ABSENT_SENTINEL,
  REDIS_COMPARE_AND_SET_SCRIPT,
  REDIS_CREATE_AGGREGATE_SCRIPT,
  REDIS_SET_IF_ABSENT_SCRIPT,
  REDIS_UPDATE_AGGREGATE_SCRIPT,
  RedisCompareAndSwapPersistenceAdapter,
  RedisVersionedAggregateStore,
} from '../index.js';
import type { RedisClient } from '../types.js';

interface FakeStringEntry {
  value: string;
  expiresAt: number | null;
}

/**
 * Synchronous in-memory Redis fake faithfully executing the atomic Lua scripts
 * used by RedisCompareAndSwapPersistenceAdapter and RedisVersionedAggregateStore.
 */
function createFakeRedis(): RedisClient {
  const strings = new Map<string, FakeStringEntry>();
  const hashes = new Map<string, Record<string, string>>();

  const getLive = (key: string): string | null => {
    const entry = strings.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && Date.now() > entry.expiresAt) {
      strings.delete(key);
      return null;
    }
    return entry.value;
  };

  const matchGlob = (pattern: string, key: string): boolean => {
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    return new RegExp(`^${escaped}$`).test(key);
  };

  return {
    async get(key) {
      return getLive(key);
    },
    async set(key, value, ...args) {
      let expiresAt: number | null = null;
      const pxIdx = args.indexOf('PX');
      if (pxIdx !== -1 && args[pxIdx + 1] !== undefined) {
        expiresAt = Date.now() + Number(args[pxIdx + 1]);
      }
      strings.set(key, { value, expiresAt });
      return 'OK';
    },
    async del(key) {
      const existed = strings.delete(key) || hashes.delete(key);
      return existed ? 1 : 0;
    },
    async exists(key) {
      return getLive(key) !== null || hashes.has(key) ? 1 : 0;
    },
    async hgetall(key) {
      return { ...(hashes.get(key) ?? {}) };
    },
    async scan(cursor, ...args) {
      const matchIdx = args.indexOf('MATCH');
      const pattern = matchIdx !== -1 && args[matchIdx + 1] !== undefined
        ? String(args[matchIdx + 1])
        : '*';
      // Prune expired first
      for (const k of [...strings.keys()]) getLive(k);
      const keys = [...strings.keys()].filter((k) => matchGlob(pattern, k));
      // Simulate two-page cursor scan to verify iteration logic
      const start = Number(cursor);
      const pageSize = 2;
      const slice = keys.slice(start, start + pageSize);
      const next = start + pageSize < keys.length ? String(start + pageSize) : '0';
      return [next, slice];
    },
    async eval(script, _numkeys, ...keysAndArgs) {
      const key = String(keysAndArgs[0]);
      const argv = keysAndArgs.slice(1).map(String);

      if (script === REDIS_COMPARE_AND_SET_SCRIPT) {
        const expected = argv[0]!;
        const nextVal = argv[1]!;
        const ttl = Number(argv[2] ?? '0');
        const current = getLive(key);
        if (expected === REDIS_CAS_ABSENT_SENTINEL) {
          if (current !== null) return 0;
        } else if (current === null || current !== expected) {
          return 0;
        }
        strings.set(key, {
          value: nextVal,
          expiresAt: ttl > 0 ? Date.now() + ttl : null,
        });
        return 1;
      }

      if (script === REDIS_SET_IF_ABSENT_SCRIPT) {
        const nextVal = argv[0]!;
        const ttl = Number(argv[1] ?? '0');
        if (getLive(key) !== null) return 0;
        strings.set(key, {
          value: nextVal,
          expiresAt: ttl > 0 ? Date.now() + ttl : null,
        });
        return 1;
      }

      if (script === REDIS_CREATE_AGGREGATE_SCRIPT) {
        if (hashes.has(key)) return 0;
        hashes.set(key, { version: '1', data: argv[0]! });
        return 1;
      }

      if (script === REDIS_UPDATE_AGGREGATE_SCRIPT) {
        const expectedVersion = Number(argv[0]);
        const nextData = argv[1]!;
        const h = hashes.get(key);
        if (!h || Number(h['version']) !== expectedVersion) return 0;
        hashes.set(key, { version: String(expectedVersion + 1), data: nextData });
        return 1;
      }

      throw new Error(`FakeRedis unhandled Lua script`);
    },
  };
}

describe('RedisCompareAndSwapPersistenceAdapter & RedisVersionedAggregateStore', () => {
  it('passes shared CAS conformance suite (DoD #2, #3, #6, #8)', async () => {
    let client = createFakeRedis();
    const report = await runCasConformanceSuite({
      createPersistence: async () => {
        client = createFakeRedis();
        return new RedisCompareAndSwapPersistenceAdapter(client);
      },
      createAggregateStore: async () => {
        client = createFakeRedis();
        return new RedisVersionedAggregateStore(client);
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

  const liveUrl = process.env['OTAIP_TEST_REDIS_URL'];
  it.skipIf(!liveUrl)('live Redis conformance (set OTAIP_TEST_REDIS_URL)', async () => {
    const mod = (await import('ioredis')) as unknown as {
      default: new (url: string) => RedisClient & { quit(): Promise<unknown> };
    };
    const client = new mod.default(liveUrl!);
    const runPrefix = `otaip:test:${Date.now()}:`;
    try {
      const report = await runCasConformanceSuite({
        createPersistence: async () =>
          new RedisCompareAndSwapPersistenceAdapter(client, { keyPrefix: `${runPrefix}kv:` }),
        createAggregateStore: async () =>
          new RedisVersionedAggregateStore(client, { aggregatePrefix: `${runPrefix}agg:` }),
        cleanup: async () => {
          let cursor = '0';
          do {
            const [next, keys] = await client.scan(cursor, 'MATCH', `${runPrefix}*`, 'COUNT', 100);
            cursor = next;
            for (const k of keys) await client.del(k);
          } while (cursor !== '0');
        },
      });
      expect(report.passed).toHaveLength(5);
    } finally {
      await client.quit();
    }
  });
});
