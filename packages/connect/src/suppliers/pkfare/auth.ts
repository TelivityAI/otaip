/**
 * PKFARE Signature V2 (`PK2-HMAC-SHA256`) authentication signer.
 *
 * Implements the exact specification from:
 *   https://apifox.pkfare.com/apidoc/docs-site/345083/doc-338259.md
 *
 * String to sign (8 lines joined with `\n`, no trailing newline):
 *   PK2-HMAC-SHA256
 *   {canonicalPath}
 *   {canonicalQuery}
 *   {partnerId}
 *   {keyId}
 *   {timestamp}
 *   {requestId}
 *   {payloadHash}
 *
 * Signature:
 *   Base64( HMAC-SHA256( key = Base64Decode(secret), message = UTF-8(stringToSign) ) )
 */

import { createHash, createHmac, randomBytes } from 'node:crypto';
import type { PkfareConfig } from './config.js';

export const PKFARE_AUTH_SCHEME = 'PK2-HMAC-SHA256';
export const PKFARE_AUTH_VERSION = '2';
export const PKFARE_EMPTY_PAYLOAD_SHA256 =
  'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

/** RFC 3986 percent-encoding: keep `A-Z a-z 0-9 - . _ ~`, upper-case hex escapes. */
export function rfc3986Encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function compareByCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Canonicalize a raw URL query string per PKFARE Signature V2 rules:
 *   - Empty string if no query
 *   - Split on `&`, split each part on first `=`
 *   - Percent-decode key & value (`+` stays a literal plus sign -> `%2B`)
 *   - Re-encode with RFC 3986
 *   - Sort by encoded key then encoded value (code-unit order)
 *   - Join with `&`
 */
export function canonicalizePkfareQuery(rawQuery: string): string {
  const trimmed = rawQuery.startsWith('?') ? rawQuery.slice(1) : rawQuery;
  if (!trimmed) return '';

  return trimmed
    .split('&')
    .filter((part) => part.length > 0)
    .map((part): [string, string] => {
      const idx = part.indexOf('=');
      const rawKey = idx < 0 ? part : part.slice(0, idx);
      const rawValue = idx < 0 ? '' : part.slice(idx + 1);
      return [
        rfc3986Encode(decodeURIComponent(rawKey)),
        rfc3986Encode(decodeURIComponent(rawValue)),
      ];
    })
    .sort((a, b) => compareByCodeUnit(a[0], b[0]) || compareByCodeUnit(a[1], b[1]))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
}

/** Canonicalize a URL path (percent-decoded once; rejects encoded slashes/traversal). */
export function canonicalizePkfarePath(rawPath: string): string {
  const decoded = decodeURIComponent(rawPath);
  if (
    rawPath.toLowerCase().includes('%2f') ||
    rawPath.toLowerCase().includes('%5c') ||
    decoded.includes('\\') ||
    decoded.split('/').some((seg) => seg === '.' || seg === '..')
  ) {
    throw new Error(`Invalid PKFARE canonical path: ${rawPath}`);
  }
  return decoded.startsWith('/') ? decoded : `/${decoded}`;
}

export function sha256Hex(payload: string | Uint8Array): string {
  return createHash('sha256').update(payload).digest('hex');
}

export interface PkfareSignatureInput {
  path: string;
  query?: string;
  body: string;
  partnerId: string;
  keyId: string;
  secret: string;
  timestamp?: string;
  requestId?: string;
}

export interface PkfareSignedHeaders {
  stringToSign: string;
  payloadHash: string;
  signature: string;
  headers: Record<string, string>;
}

/** Generate a PKFARE-compliant request ID (16-128 chars, `[A-Za-z0-9-]`). */
export function generatePkfareRequestId(nowMs: number = Date.now()): string {
  return `${nowMs}-${randomBytes(6).toString('hex')}`;
}

/** Compute PKFARE Signature V2 (`PK2-HMAC-SHA256`) and all six `X-PK-*` headers. */
export function signPkfareRequest(input: PkfareSignatureInput): PkfareSignedHeaders {
  const canonicalPath = canonicalizePkfarePath(input.path);
  const canonicalQuery = canonicalizePkfareQuery(input.query ?? '');
  const timestamp = input.timestamp ?? String(Math.floor(Date.now() / 1000));
  const requestId = input.requestId ?? generatePkfareRequestId();
  const payloadHash = input.body.length === 0 ? PKFARE_EMPTY_PAYLOAD_SHA256 : sha256Hex(input.body);

  const stringToSign = [
    PKFARE_AUTH_SCHEME,
    canonicalPath,
    canonicalQuery,
    input.partnerId,
    input.keyId,
    timestamp,
    requestId,
    payloadHash,
  ].join('\n');

  const keyBytes = Buffer.from(input.secret, 'base64');
  const signature = createHmac('sha256', keyBytes)
    .update(stringToSign, 'utf8')
    .digest('base64');

  return {
    stringToSign,
    payloadHash,
    signature,
    headers: {
      'X-PK-Auth-Version': PKFARE_AUTH_VERSION,
      'X-PK-Partner-Id': input.partnerId,
      'X-PK-Key-Id': input.keyId,
      'X-PK-Timestamp': timestamp,
      'X-PK-Request-Id': requestId,
      'X-PK-Signature': signature,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  };
}

/** Convenience wrapper building signed headers from `PkfareConfig`. */
export function buildPkfareHeaders(
  config: PkfareConfig,
  path: string,
  serializedBody: string,
  query: string = '',
): Record<string, string> {
  return signPkfareRequest({
    path,
    query,
    body: serializedBody,
    partnerId: config.partnerId,
    keyId: config.keyId,
    secret: config.secret,
  }).headers;
}
