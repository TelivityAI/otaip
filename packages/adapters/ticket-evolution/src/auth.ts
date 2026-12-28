/**
 * Deterministic Ticket Evolution v9 HMAC-SHA256 request signer.
 *
 * Official specification:
 *   https://victorylive.atlassian.net/wiki/spaces/API/pages/983115/Signing+requests+with+X-Signature
 *
 * Canonical string format:
 *   <METHOD> <hostname><path>?<sorted-query-or-raw-body>
 *
 * The `?` delimiter is ALWAYS included even when both query and body are empty.
 * For GET/HEAD requests, query parameters are sorted alphabetically by key.
 * For POST/PUT/DELETE requests with a body, the raw body replaces the query string.
 */

import { createHmac } from 'node:crypto';

export type TicketEvolutionHttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE';

export type TicketEvolutionQueryInput =
  | URLSearchParams
  | Readonly<Record<string, string | number | boolean | undefined>>;

const BODY_METHODS = new Set<string>(['POST', 'PUT', 'DELETE']);

/**
 * Extract bare hostname (no protocol, port, path, or query) for X-Signature.
 */
export function extractSigningHost(baseUrlOrHost: string): string {
  const trimmed = baseUrlOrHost.trim();
  const candidate = trimmed.includes('://') ? trimmed : `https://${trimmed}`;
  return new URL(candidate).hostname.toLowerCase();
}

/**
 * Serialize query parameters sorted alphabetically by key.
 * Using URLSearchParams ensures the signed string matches the wire query string.
 */
export function buildSortedQueryString(query?: TicketEvolutionQueryInput): string {
  if (!query) return '';

  const pairs: Array<[string, string]> = [];
  if (query instanceof URLSearchParams) {
    query.forEach((value, key) => {
      pairs.push([key, value]);
    });
  } else {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined) continue;
      pairs.push([key, String(value)]);
    }
  }

  if (pairs.length === 0) return '';

  pairs.sort(([aKey, aVal], [bKey, bVal]) => {
    if (aKey !== bKey) return aKey < bKey ? -1 : 1;
    if (aVal !== bVal) return aVal < bVal ? -1 : 1;
    return 0;
  });

  const params = new URLSearchParams();
  for (const [key, value] of pairs) {
    params.append(key, value);
  }
  return params.toString();
}

export interface CanonicalSignatureInput {
  readonly method: TicketEvolutionHttpMethod;
  /** Hostname or full URL; protocol and port are stripped automatically. */
  readonly host: string;
  /** Versioned API path (e.g. `/v9/listings`). */
  readonly path: string;
  readonly query?: TicketEvolutionQueryInput;
  /** Raw JSON body string for POST/PUT/DELETE requests. */
  readonly body?: string;
}

/**
 * Build the exact canonical string signed with HMAC-SHA256 for X-Signature.
 */
export function buildCanonicalSignatureString(input: CanonicalSignatureInput): string {
  const method = input.method.toUpperCase();
  const hostname = extractSigningHost(input.host);
  const path = input.path.startsWith('/') ? input.path : `/${input.path}`;

  let suffix = '';
  if (BODY_METHODS.has(method) && input.body !== undefined && input.body.length > 0) {
    suffix = input.body;
  } else {
    suffix = buildSortedQueryString(input.query);
  }

  return `${method} ${hostname}${path}?${suffix}`;
}

/**
 * Compute Base64-encoded HMAC-SHA256 digest for Ticket Evolution `X-Signature`.
 */
export function computeTicketEvolutionSignature(
  canonicalString: string,
  apiSecret: string,
): string {
  return createHmac('sha256', apiSecret).update(canonicalString, 'utf8').digest('base64');
}

export interface BuildAuthHeadersInput extends CanonicalSignatureInput {
  readonly apiToken: string;
  readonly apiSecret: string;
}

/**
 * Build signed HTTP headers for a Ticket Evolution v9 API request.
 */
export function buildTicketEvolutionAuthHeaders(
  input: BuildAuthHeadersInput,
): Record<string, string> {
  const canonical = buildCanonicalSignatureString(input);
  const signature = computeTicketEvolutionSignature(canonical, input.apiSecret);

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Token': input.apiToken,
    'X-Signature': signature,
  };

  if (BODY_METHODS.has(input.method.toUpperCase()) && input.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  return headers;
}
