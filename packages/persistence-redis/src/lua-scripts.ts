/**
 * Atomic Lua scripts executed on Redis server for multi-node CAS and OCC.
 *
 * Each script executes atomically in Redis's single-threaded Lua VM, avoiding
 * race conditions between GET/check and SET/HSET across multiple app nodes.
 */

/** Sentinel passed in ARGV[1] when `compareAndSet` expects the key to be absent. */
export const REDIS_CAS_ABSENT_SENTINEL = '__OTAIP_ABSENT__';

/**
 * KEYS[1]: target key
 * ARGV[1]: expected canonical JSON string, or REDIS_CAS_ABSENT_SENTINEL
 * ARGV[2]: new canonical JSON string
 * ARGV[3]: optional TTL in milliseconds ('0' or '' for no expiration)
 *
 * Returns 1 if swapped, 0 on mismatch.
 */
export const REDIS_COMPARE_AND_SET_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if ARGV[1] == '${REDIS_CAS_ABSENT_SENTINEL}' then
  if current ~= false then
    return 0
  end
else
  if current == false or current ~= ARGV[1] then
    return 0
  end
end
local ttl = tonumber(ARGV[3])
if ttl and ttl > 0 then
  redis.call('SET', KEYS[1], ARGV[2], 'PX', ttl)
else
  redis.call('SET', KEYS[1], ARGV[2])
end
return 1
`.trim();

/**
 * KEYS[1]: target key
 * ARGV[1]: new canonical JSON string
 * ARGV[2]: optional TTL in milliseconds ('0' or '' for no expiration)
 *
 * Returns 1 if created, 0 if key already existed.
 */
export const REDIS_SET_IF_ABSENT_SCRIPT = `
local ttl = tonumber(ARGV[2])
local ok
if ttl and ttl > 0 then
  ok = redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ttl)
else
  ok = redis.call('SET', KEYS[1], ARGV[1], 'NX')
end
if ok then
  return 1
end
return 0
`.trim();

/**
 * KEYS[1]: aggregate hash key
 * ARGV[1]: serialized JSON data
 *
 * Returns 1 if created at version 1, 0 if aggregate already exists.
 */
export const REDIS_CREATE_AGGREGATE_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 1 then
  return 0
end
redis.call('HSET', KEYS[1], 'version', '1', 'data', ARGV[1])
return 1
`.trim();

/**
 * KEYS[1]: aggregate hash key
 * ARGV[1]: expected version (integer string)
 * ARGV[2]: new serialized JSON data
 *
 * Returns 1 if updated and version incremented, 0 on missing or conflict.
 */
export const REDIS_UPDATE_AGGREGATE_SCRIPT = `
local current = redis.call('HGET', KEYS[1], 'version')
if not current then
  return 0
end
if tonumber(current) ~= tonumber(ARGV[1]) then
  return 0
end
redis.call('HSET', KEYS[1], 'version', tostring(tonumber(ARGV[1]) + 1), 'data', ARGV[2])
return 1
`.trim();
