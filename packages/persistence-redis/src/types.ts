/**
 * Structural Redis client interface compatible with `ioredis` as well as
 * custom wrappers and offline test fakes.
 */

export interface RedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<string | null>;
  del(key: string): Promise<number>;
  exists(key: string): Promise<number>;
  hgetall(key: string): Promise<Record<string, string>>;
  scan(
    cursor: string | number,
    ...args: (string | number)[]
  ): Promise<[string, string[]]>;
  eval(
    script: string,
    numkeys: number,
    ...keysAndArgs: (string | number)[]
  ): Promise<unknown>;
}

export interface RedisPersistenceOptions {
  /** Key prefix for KV entries. Default: 'otaip:kv:'. */
  readonly keyPrefix?: string;
  /** Key prefix for versioned aggregates. Default: 'otaip:agg:'. */
  readonly aggregatePrefix?: string;
  /** SCAN batch size hint for `list()`. Default: 100. */
  readonly scanCount?: number;
}
