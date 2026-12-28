/**
 * Shared check primitives for air and vertical OTAIP TCK suites.
 */

import type {
  MoneyAmount,
  VerticalChannelCapability,
  VerticalHealthStatus,
} from '@otaip/core';
import type {
  TckCheckName,
  TckCheckResult,
  TckReport,
  VcrFixture,
} from './types.js';
import { createVcrFetch, type VcrFetchController } from './vcr.js';

export const DECIMAL_PATTERN = /^-?\d+(\.\d+)?$/;
export const CURRENCY_PATTERN = /^[A-Z]{3}$/;
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}/;

export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

export function assertMoneyAmount(money: MoneyAmount | undefined, label: string): void {
  assert(money !== undefined, `${label} must be defined`);
  assert(
    typeof money.amount === 'string',
    `${label}.amount must be a decimal string (received ${typeof money.amount})`,
  );
  assert(
    DECIMAL_PATTERN.test(money.amount),
    `${label}.amount '${money.amount}' is not a decimal string`,
  );
  assert(
    typeof money.currency === 'string',
    `${label}.currency must be a string (received ${typeof money.currency})`,
  );
  assert(
    CURRENCY_PATTERN.test(money.currency),
    `${label}.currency '${money.currency}' is not ISO 4217`,
  );
}

// Serialize globalThis.fetch swaps across overlapping TCK runs so one run
// cannot restore real fetch or leak its VCR fixture into another.
let vcrFetchQueue: Promise<void> = Promise.resolve();

export async function withVcrFetch<T>(
  controller: VcrFetchController,
  fn: () => Promise<T>,
): Promise<T> {
  let release!: () => void;
  const previous = vcrFetchQueue;
  vcrFetchQueue = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = controller.fetch;
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
    release();
  }
}

export async function runCheck(
  name: TckCheckName,
  fn: () => Promise<string | void>,
): Promise<TckCheckResult> {
  const start = Date.now();
  try {
    const details = await fn();
    return {
      name,
      passed: true,
      durationMs: Date.now() - start,
      ...(details ? { details } : {}),
    };
  } catch (err) {
    return {
      name,
      passed: false,
      durationMs: Date.now() - start,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function skippedCheck(name: TckCheckName, details: string): TckCheckResult {
  return { name, passed: true, skipped: true, durationMs: 0, details };
}

export function buildTckReport(
  supplierId: string,
  checks: readonly TckCheckResult[],
): TckReport {
  const passed = checks.filter((c) => c.passed && !c.skipped).length;
  const failed = checks.filter((c) => !c.passed).length;
  const skipped = checks.filter((c) => c.skipped).length;

  return {
    supplierId,
    total: checks.length,
    passed,
    failed,
    skipped,
    allPassed: failed === 0,
    checks,
  };
}

export async function runVerticalCapabilityCheck(
  supplierId: string,
  capabilities?: VerticalChannelCapability,
): Promise<TckCheckResult> {
  if (!capabilities) {
    return skippedCheck('capability_manifest', 'no capability manifest provided');
  }
  return runCheck('capability_manifest', async () => {
    assert(
      capabilities.channelId === supplierId,
      `channelId '${capabilities.channelId}' does not match supplierId '${supplierId}'`,
    );
    assert(capabilities.supportedMarkets.length > 0, 'supportedMarkets must be non-empty');
    assert(
      capabilities.supportedFunctions.length > 0,
      'supportedFunctions must be non-empty',
    );
    assert(
      ISO_DATE_PATTERN.test(capabilities.updatedAt),
      `updatedAt '${capabilities.updatedAt}' must be an ISO date`,
    );
    return `channelKind=${capabilities.channelKind}, functions=${capabilities.supportedFunctions.length}`;
  });
}

export async function runVerticalHealthCheck(
  createAdapter: () => { healthCheck(): Promise<VerticalHealthStatus> },
  fixture: VcrFixture,
): Promise<TckCheckResult> {
  return runCheck('health_check', async () => {
    const okVcr = createVcrFetch(fixture);
    const adapter = createAdapter();
    const healthy = await withVcrFetch(okVcr, () => adapter.healthCheck());
    assert(typeof healthy.healthy === 'boolean', 'healthCheck().healthy must be boolean');
    assert(
      typeof healthy.latencyMs === 'number' && healthy.latencyMs >= 0,
      'healthCheck().latencyMs must be >= 0',
    );

    const failVcr = createVcrFetch(fixture, {
      override: () => {
        throw new Error('ECONNREFUSED');
      },
    });
    const unhealthy = await withVcrFetch(failVcr, () => adapter.healthCheck());
    assert(
      unhealthy.healthy === false,
      'healthCheck() must return healthy=false on network error',
    );
    return `healthy=${healthy.healthy}, offline=${unhealthy.healthy}`;
  });
}
