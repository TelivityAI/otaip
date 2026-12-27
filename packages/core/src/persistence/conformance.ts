/**
 * Shared conformance verifier for CompareAndSwapPersistenceAdapter and
 * VersionedAggregateStore implementations (DoD #2, #3, #6, and #8).
 *
 * Framework-agnostic (no vitest dependency): throws descriptive Errors on
 * failure so any persistence package or external adapter can call it.
 */

import { CasBoundApprovalTokenStore, consumeBoundApprovalToken, issueBoundApprovalToken } from '../approval/bound-approval.js';
import { FileEffectLedger } from '../effect-ledger/file-effect-ledger.js';
import { MoneyPathExecutor } from '../money-path/money-path-executor.js';
import type { CompareAndSwapPersistenceAdapter, VersionedAggregateStore } from './types.js';

function assert(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(`CAS conformance failure: ${message}`);
  }
}

export interface CasConformanceOptions {
  /** Create a fresh, isolated durable CAS persistence adapter per scenario. */
  readonly createPersistence: () => Promise<CompareAndSwapPersistenceAdapter>;
  /** Create a fresh, isolated versioned aggregate store backed by the same backend. */
  readonly createAggregateStore: () => Promise<VersionedAggregateStore>;
  /** Optional cleanup hook called after each scenario. */
  readonly cleanup?: () => Promise<void>;
  /** When true, assert `persistence.durability === 'durable'`. Default: true. */
  readonly expectDurable?: boolean;
}

export interface CasConformanceReport {
  readonly passed: readonly string[];
}

/**
 * Verify DoD #2 (idempotent money-path + crash replay), DoD #3 (durable CAS
 * contract + FileEffectLedger parity), DoD #6 (OCC aggregate conflict detection),
 * and DoD #8 (CasBoundApprovalTokenStore single-use replay protection).
 */
export async function runCasConformanceSuite(
  options: CasConformanceOptions,
): Promise<CasConformanceReport> {
  const expectDurable = options.expectDurable ?? true;
  const passed: string[] = [];

  const withCleanup = async (name: string, fn: () => Promise<void>): Promise<void> => {
    try {
      await fn();
      passed.push(name);
    } finally {
      if (options.cleanup) await options.cleanup();
    }
  };

  // 1. Basic CRUD, prefix listing, and TTL expiry
  await withCleanup('crud-prefix-ttl', async () => {
    const p = await options.createPersistence();
    if (expectDurable) {
      assert(p.durability === 'durable', `expected durability 'durable', got '${p.durability}'`);
    }
    assert((await p.get('missing')) === null, 'missing key should return null');
    assert((await p.has('missing')) === false, 'missing key has() should return false');

    await p.set('ns:a', { v: 1 });
    await p.set('ns:b', { v: 2 });
    await p.set('other:c', { v: 3 });

    assert((await p.has('ns:a')) === true, 'ns:a should exist');
    assert(
      JSON.stringify(await p.get('ns:a')) === JSON.stringify({ v: 1 }),
      'ns:a value mismatch',
    );

    const listed = (await p.list('ns:')).sort();
    assert(
      JSON.stringify(listed) === JSON.stringify(['ns:a', 'ns:b']),
      `list('ns:') expected ['ns:a','ns:b'], got ${JSON.stringify(listed)}`,
    );

    assert((await p.delete('ns:b')) === true, 'delete existing key should return true');
    assert((await p.delete('ns:b')) === false, 'delete missing key should return false');
    assert((await p.get('ns:b')) === null, 'deleted key should return null');

    await p.set('ephemeral', 'temp', 25);
    await new Promise((r) => setTimeout(r, 40));
    assert((await p.get('ephemeral')) === null, 'expired key should return null');
    assert((await p.has('ephemeral')) === false, 'expired key has() should return false');
  });

  // 2. CAS atomicity under concurrency (DoD #3)
  await withCleanup('cas-concurrent-atomicity', async () => {
    const p = await options.createPersistence();
    const creates = await Promise.all(
      Array.from({ length: 30 }, (_, i) => p.setIfAbsent('once', i)),
    );
    const winners = creates.filter(Boolean).length;
    assert(winners === 1, `concurrent setIfAbsent expected 1 winner, got ${winners}`);

    assert(
      (await p.compareAndSet('cas-absent', undefined, { step: 1 })) === true,
      'compareAndSet from undefined should create absent key',
    );
    assert(
      (await p.compareAndSet('cas-absent', undefined, { step: 2 })) === false,
      'compareAndSet from undefined must fail once key exists',
    );
    assert(
      (await p.compareAndSet('cas-absent', { step: 99 }, { step: 3 })) === false,
      'compareAndSet must fail on mismatched expected value',
    );
    // Key-order independent object equality check
    await p.set('cas-order', { b: 2, a: 1 });
    assert(
      (await p.compareAndSet('cas-order', { a: 1, b: 2 }, { a: 3, b: 4 })) === true,
      'compareAndSet should treat objects with identical sorted keys as equal',
    );

    await p.set('counter', 0);
    const target = 15;
    await Promise.all(
      Array.from({ length: target }, async () => {
        for (let attempt = 0; attempt < 200; attempt++) {
          const cur = await p.get<number>('counter');
          assert(cur !== null, 'counter unexpectedly missing');
          if (await p.compareAndSet('counter', cur, cur + 1)) return;
        }
        throw new Error('CAS counter loop exhausted retries');
      }),
    );
    const finalCount = await p.get<number>('counter');
    assert(finalCount === target, `expected counter=${target}, got ${String(finalCount)}`);
  });

  // 3. VersionedAggregateStore OCC (DoD #2 / #6)
  await withCleanup('versioned-aggregate-occ', async () => {
    const store = await options.createAggregateStore();
    assert((await store.get('agg-missing')) === null, 'missing aggregate should return null');

    const creates = await Promise.all(
      Array.from({ length: 10 }, (_, i) => store.create('agg-1', { idx: i })),
    );
    assert(creates.filter(Boolean).length === 1, 'only one concurrent aggregate create may win');

    const initial = await store.get<{ idx: number }>('agg-1');
    assert(initial !== null && initial.version === 1, 'created aggregate must start at version 1');

    assert(
      (await store.update('agg-1', 2, { idx: 999 })) === false,
      'update with wrong expectedVersion must fail',
    );
    assert(
      (await store.update('agg-missing', 1, { idx: 1 })) === false,
      'update on missing aggregate must fail',
    );

    const race = await Promise.all([
      store.update('agg-1', 1, { idx: 100 }),
      store.update('agg-1', 1, { idx: 200 }),
    ]);
    assert(race.filter(Boolean).length === 1, 'only one concurrent OCC update at v1 may win');

    const after = await store.get<{ idx: number }>('agg-1');
    assert(after !== null && after.version === 2, 'winning update must increment version to 2');
  });

  // 4. FileEffectLedger parity + MoneyPathExecutor live-mode idempotency (DoD #2 / #3)
  await withCleanup('effect-ledger-parity-and-money-path', async () => {
    const p = await options.createPersistence();
    const ledger = new FileEffectLedger({ filePath: '', persistence: p });
    assert(ledger.durability === 'durable', 'ledger must report durable');

    let calls = 0;
    const executor = new MoneyPathExecutor({
      ledger,
      liveMode: true,
      mockAdapters: false,
    });

    const first = await executor.executeUnsafe({
      operation: 'createBooking',
      idempotencyKey: 'idem-book-1',
      request: { offerId: 'off_1' },
      supplierId: 'mock',
      fn: async () => {
        calls += 1;
        return { bookingId: 'BK-1' };
      },
    });
    assert(first.kind === 'succeeded' && !first.replayed, 'first execution should succeed fresh');

    const replay = await executor.executeUnsafe({
      operation: 'createBooking',
      idempotencyKey: 'idem-book-1',
      request: { offerId: 'off_1' },
      supplierId: 'mock',
      fn: async () => {
        calls += 1;
        return { bookingId: 'BK-2' };
      },
    });
    assert(
      replay.kind === 'succeeded' && replay.replayed && replay.value.bookingId === 'BK-1',
      'retry with same idempotency key must replay stored outcome',
    );
    assert(calls === 1, `supplier effect must execute once, ran ${calls} times`);

    // Conflicting payload under same key must fail closed
    const conflict = await executor.executeUnsafe({
      operation: 'createBooking',
      idempotencyKey: 'idem-book-1',
      request: { offerId: 'off_DIFFERENT' },
      supplierId: 'mock',
      fn: async () => ({ bookingId: 'BK-3' }),
    });
    assert(conflict.kind === 'failed', 'conflicting request hash must fail');

    // Crash-left pending and unknown effects are visible via listUnresolved
    const oldTime = new Date(Date.now() - 10_000);
    const agedLedger = new FileEffectLedger({
      filePath: '',
      persistence: p,
      now: (): Date => oldTime,
    });
    await agedLedger.begin({
      effectId: 'e-pending',
      effectType: 'ticket',
      idempotencyKey: 'idem-pending-1',
      requestHash: 'h-pending',
      supplierId: 'mock',
    });
    await ledger.begin({
      effectId: 'e-unknown',
      effectType: 'book',
      idempotencyKey: 'idem-unknown-1',
      requestHash: 'h-unknown',
      supplierId: 'mock',
    });
    await ledger.resolve('idem-unknown-1', 'unknown');

    const unresolved = await ledger.listUnresolved(0);
    const keys = unresolved.map((r) => r.idempotencyKey).sort();
    assert(
      keys.includes('idem-pending-1') && keys.includes('idem-unknown-1'),
      `expected pending and unknown effects in listUnresolved, got ${JSON.stringify(keys)}`,
    );
  });

  // 5. CasBoundApprovalTokenStore single-use replay protection (DoD #8)
  await withCleanup('approval-token-replay-protection', async () => {
    const p = await options.createPersistence();
    const store = new CasBoundApprovalTokenStore(p);
    if (expectDurable) {
      assert(store.durability === 'durable', 'approval store must inherit durable');
    }
    const secret = 'conformance-hmac-secret';
    const token = issueBoundApprovalToken({
      sessionId: 'sess-1',
      agentId: '4.1',
      input: { offerId: 'off-1' },
      secret,
    });

    const results = await Promise.all(
      Array.from({ length: 10 }, () => consumeBoundApprovalToken(token, secret, store)),
    );
    const okCount = results.filter((r) => r.ok).length;
    const replayCount = results.filter(
      (r) => !r.ok && r.issues.some((i) => i.code === 'APPROVAL_TOKEN_REPLAYED'),
    ).length;
    assert(okCount === 1, `expected exactly 1 approval consumption, got ${okCount}`);
    assert(replayCount === 9, `expected 9 replay rejections, got ${replayCount}`);
  });

  return { passed };
}
