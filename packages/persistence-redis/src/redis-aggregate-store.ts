/**
 * Redis optimistic-concurrency VersionedAggregateStore backed by atomic Lua scripts.
 */

import {
  canonicalJson,
  type VersionedAggregate,
  type VersionedAggregateStore,
} from '@otaip/core';
import {
  REDIS_CREATE_AGGREGATE_SCRIPT,
  REDIS_UPDATE_AGGREGATE_SCRIPT,
} from './lua-scripts.js';
import type { RedisClient, RedisPersistenceOptions } from './types.js';

export class RedisVersionedAggregateStore implements VersionedAggregateStore {
  private readonly client: RedisClient;
  private readonly aggregatePrefix: string;

  constructor(client: RedisClient, options?: RedisPersistenceOptions) {
    this.client = client;
    this.aggregatePrefix = options?.aggregatePrefix ?? 'otaip:agg:';
  }

  private fullKey(aggregateId: string): string {
    return `${this.aggregatePrefix}${aggregateId}`;
  }

  async get<T>(aggregateId: string): Promise<VersionedAggregate<T> | null> {
    const raw = await this.client.hgetall(this.fullKey(aggregateId));
    const versionStr = raw['version'];
    const dataStr = raw['data'];
    if (versionStr === undefined || dataStr === undefined) return null;
    return {
      version: Number(versionStr),
      data: JSON.parse(dataStr) as T,
    };
  }

  async create<T>(aggregateId: string, data: T): Promise<boolean> {
    const result = await this.client.eval(
      REDIS_CREATE_AGGREGATE_SCRIPT,
      1,
      this.fullKey(aggregateId),
      canonicalJson(data),
    );
    return Number(result) === 1;
  }

  async update<T>(
    aggregateId: string,
    expectedVersion: number,
    data: T,
  ): Promise<boolean> {
    const result = await this.client.eval(
      REDIS_UPDATE_AGGREGATE_SCRIPT,
      1,
      this.fullKey(aggregateId),
      String(expectedVersion),
      canonicalJson(data),
    );
    return Number(result) === 1;
  }
}
