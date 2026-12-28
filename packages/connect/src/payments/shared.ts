/**
 * Shared low-level helpers for token-only PaymentProviderAdapter implementations.
 *
 * Uses native fetch, node:crypto, and decimal.js (zero extra dependencies).
 */

import { timingSafeEqual } from 'node:crypto';
import { Decimal } from 'decimal.js';
import { MoneyPathError } from '@otaip/core';
import { ConnectError } from '../base-adapter.js';
import type { MoneyAmount } from '../types.js';

/**
 * Strip trailing `/` characters in linear time (avoids regex backtracking).
 */
export function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

/**
 * ISO 4217 zero-decimal and three-decimal currencies commonly used by PSPs.
 *
 * TODO: DOMAIN_QUESTION: [Other] Confirm per-PSP minor-unit exceptions (e.g. Stripe special handling for HUF/ISK/TWD/UGX vs Adyen/Checkout.com ISO 4217 currency tables) before enabling multi-currency settlement outside standard 0/2/3-decimal currencies.
 */
const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

export function getCurrencyExponent(currency: string): number {
  const code = currency.toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

/**
 * Convert a decimal-string `MoneyAmount` to an integer minor-unit amount
 * using `decimal.js`. Throws `MoneyPathError` if the value is invalid,
 * non-positive, or has more fractional digits than the currency supports.
 */
export function toMinorUnits(
  money: MoneyAmount,
  exponent = getCurrencyExponent(money.currency),
): number {
  let value: Decimal;
  try {
    value = new Decimal(money.amount);
  } catch {
    throw new MoneyPathError(`Invalid decimal amount '${money.amount}'`);
  }
  if (!value.isFinite() || value.lt(0)) {
    throw new MoneyPathError(`Amount must be a non-negative finite number: '${money.amount}'`);
  }
  const factor = new Decimal(10).pow(exponent);
  const scaled = value.mul(factor);
  if (!scaled.isInteger()) {
    throw new MoneyPathError(
      `Amount '${money.amount}' exceeds ${exponent} fractional digit(s) for ${money.currency}`,
    );
  }
  const asNumber = scaled.toNumber();
  if (!Number.isSafeInteger(asNumber)) {
    throw new MoneyPathError(`Minor-unit amount overflows safe integer range: '${money.amount}'`);
  }
  return asNumber;
}

/**
 * Convert an integer minor-unit amount to a decimal-string `MoneyAmount`.
 */
export function fromMinorUnits(
  minorUnits: number,
  currency: string,
  exponent = getCurrencyExponent(currency),
): MoneyAmount {
  const factor = new Decimal(10).pow(exponent);
  const amount = new Decimal(minorUnits).div(factor).toFixed(exponent);
  return { amount, currency: currency.toUpperCase() };
}

/**
 * Constant-time UTF-8 string comparison using `crypto.timingSafeEqual`.
 */
export function safeEqualStrings(supplied: string, expected: string): boolean {
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Constant-time comparison of two hex strings (case-insensitive).
 */
export function safeEqualHex(suppliedHex: string, expectedHex: string): boolean {
  const cleanSupplied = suppliedHex.trim().toLowerCase();
  const cleanExpected = expectedHex.trim().toLowerCase();
  if (cleanSupplied.length !== cleanExpected.length) return false;
  if (!/^[0-9a-f]+$/.test(cleanSupplied) || !/^[0-9a-f]+$/.test(cleanExpected)) {
    return false;
  }
  const a = Buffer.from(cleanSupplied, 'hex');
  const b = Buffer.from(cleanExpected, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function fetchWithTimeout(
  supplierId: string,
  operation: string,
  url: string,
  init: RequestInit,
  timeoutMs = 30_000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    throw new ConnectError(
      `${operation} transport error: ${err instanceof Error ? err.message : String(err)}`,
      supplierId,
      operation,
      true,
      err,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function readJsonOrText(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status >= 500;
}
