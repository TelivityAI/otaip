/**
 * Sanitized VCR HTTP fixture helpers for the OTAIP TCK.
 *
 * Strips secrets/PII from headers and JSON bodies before storing or replaying,
 * and tracks wire calls so money-path checks can prove "exactly one wire call."
 */

import type {
  VcrFixture,
  VcrInteraction,
  VcrRecordedCall,
  VcrResponse,
} from './types.js';

export const VCR_REDACTED = '[REDACTED]';

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'api-key',
  'apikey',
  'exp-api-key',
  'x-access-token',
  'x-musement-application',
  'x-fareharbor-api-app',
  'x-fareharbor-api-user',
  'x-bokun-accesskey',
  'x-bokun-signature',
  'access-key',
  'secret-key',
  'x-signature',
  'x-auth-token',
  'ocp-apim-subscription-key',
  'subscription-key',
]);

const SENSITIVE_NAME_PATTERN =
  'client_?secret|password|access_?token|refresh_?token|api_?key|subscription_?key|binary_?security_?token|security_?token|session_?token|auth_?token|bearer_?token|private_?key|signing_?key|shared_?secret|secret|token|x_?signature|signature|pan|card_?number|card_?security_?code|cvv2?|cvc2?|security_?code|track_?1|track_?2|passport_?number|document_?number|dob|date_?of_?birth|birth_?date|expiry_?date|expiration_?date|ssn|account_?number|routing_?number|iban';

const SENSITIVE_BODY_KEY = new RegExp(`^(?:${SENSITIVE_NAME_PATTERN})$`, 'i');

const XML_SENSITIVE_LOCAL_NAME_RE = new RegExp(`^(?:${SENSITIVE_NAME_PATTERN})$`, 'i');

const XML_SENSITIVE_ATTR_DQ_RE = new RegExp(
  `(\\b(?:[a-zA-Z0-9_-]+:)?(?:${SENSITIVE_NAME_PATTERN})\\s*=\\s*")([^"]*)(")`,
  'gi',
);

const XML_SENSITIVE_ATTR_SQ_RE = new RegExp(
  `(\\b(?:[a-zA-Z0-9_-]+:)?(?:${SENSITIVE_NAME_PATTERN})\\s*=\\s*')([^']*)(')`,
  'gi',
);

function localXmlName(tagName: string): string {
  const colon = tagName.indexOf(':');
  return colon >= 0 ? tagName.slice(colon + 1) : tagName;
}

function redactXmlAttributes(attrs: string): string {
  return attrs
    .replace(XML_SENSITIVE_ATTR_DQ_RE, `$1${VCR_REDACTED}$3`)
    .replace(XML_SENSITIVE_ATTR_SQ_RE, `$1${VCR_REDACTED}$3`);
}

function findTagEnd(xml: string, start: number): number {
  let quote: '"' | "'" | null = null;
  for (let i = start; i < xml.length; i++) {
    const ch = xml[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

function findMatchingCloseTag(xml: string, fromIndex: number, targetTagLower: string): {
  contentEnd: number;
  closeEnd: number;
} {
  let depth = 1;
  let pos = fromIndex;
  while (pos < xml.length) {
    const lt = xml.indexOf('<', pos);
    if (lt < 0) {
      throw new Error(`Malformed XML: unclosed sensitive element <${targetTagLower}>`);
    }
    if (xml.startsWith('<![CDATA[', lt)) {
      const cdataEnd = xml.indexOf(']]>', lt + 9);
      if (cdataEnd < 0) {
        throw new Error(`Malformed XML: unclosed CDATA inside <${targetTagLower}>`);
      }
      pos = cdataEnd + 3;
      continue;
    }
    if (xml.startsWith('<!--', lt)) {
      const commentEnd = xml.indexOf('-->', lt + 4);
      if (commentEnd < 0) {
        throw new Error(`Malformed XML: unclosed comment inside <${targetTagLower}>`);
      }
      pos = commentEnd + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const piEnd = xml.indexOf('?>', lt + 2);
      if (piEnd < 0) {
        throw new Error(`Malformed XML: unclosed processing instruction inside <${targetTagLower}>`);
      }
      pos = piEnd + 2;
      continue;
    }
    const gt = findTagEnd(xml, lt + 1);
    if (gt < 0) {
      throw new Error(`Malformed XML: unclosed tag inside <${targetTagLower}>`);
    }
    const token = xml.slice(lt + 1, gt).trim();
    if (token.startsWith('/')) {
      const closeName = token.slice(1).trim().toLowerCase();
      if (closeName === targetTagLower) {
        depth -= 1;
        if (depth === 0) {
          return { contentEnd: lt, closeEnd: gt + 1 };
        }
      }
    } else if (!token.endsWith('/') && !token.startsWith('!')) {
      const openNameMatch = token.match(/^([a-zA-Z0-9_.:-]+)/);
      if (openNameMatch && openNameMatch[1]!.toLowerCase() === targetTagLower) {
        depth += 1;
      }
    }
    pos = gt + 1;
  }
  throw new Error(`Malformed XML: unclosed sensitive element <${targetTagLower}>`);
}

function looksLikeXml(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith('<') && trimmed.endsWith('>');
}

/**
 * Redact sensitive element subtrees (including nested nodes, CDATA, and comments)
 * and attribute values in XML payloads (SOAP / NDC / OTA XML fixtures) without
 * external parser dependencies. Fails closed by throwing on malformed sensitive XML.
 */
export function sanitizeXml(xml: string): string {
  const parts: string[] = [];
  let pos = 0;

  while (pos < xml.length) {
    const lt = xml.indexOf('<', pos);
    if (lt < 0) {
      parts.push(xml.slice(pos));
      break;
    }
    parts.push(xml.slice(pos, lt));

    if (xml.startsWith('<![CDATA[', lt)) {
      const cdataEnd = xml.indexOf(']]>', lt + 9);
      if (cdataEnd < 0) {
        throw new Error('Malformed XML: unclosed CDATA section');
      }
      parts.push(xml.slice(lt, cdataEnd + 3));
      pos = cdataEnd + 3;
      continue;
    }
    if (xml.startsWith('<!--', lt)) {
      const commentEnd = xml.indexOf('-->', lt + 4);
      if (commentEnd < 0) {
        throw new Error('Malformed XML: unclosed comment');
      }
      parts.push(xml.slice(lt, commentEnd + 3));
      pos = commentEnd + 3;
      continue;
    }
    if (xml.startsWith('<?', lt)) {
      const piEnd = xml.indexOf('?>', lt + 2);
      if (piEnd < 0) {
        throw new Error('Malformed XML: unclosed processing instruction');
      }
      parts.push(redactXmlAttributes(xml.slice(lt, piEnd + 2)));
      pos = piEnd + 2;
      continue;
    }

    const gt = findTagEnd(xml, lt + 1);
    if (gt < 0) {
      throw new Error('Malformed XML: unclosed tag');
    }

    const inner = xml.slice(lt + 1, gt);
    const trimmed = inner.trim();
    if (trimmed.startsWith('/') || trimmed.startsWith('!')) {
      parts.push(xml.slice(lt, gt + 1));
      pos = gt + 1;
      continue;
    }

    const nameMatch = inner.match(/^([a-zA-Z0-9_.:-]+)/);
    if (!nameMatch) {
      parts.push(xml.slice(lt, gt + 1));
      pos = gt + 1;
      continue;
    }

    const fullTagName = nameMatch[1]!;
    const isSelfClosing = trimmed.endsWith('/');
    const redactedOpen = `<${redactXmlAttributes(inner)}>`;

    if (!XML_SENSITIVE_LOCAL_NAME_RE.test(localXmlName(fullTagName)) || isSelfClosing) {
      parts.push(redactedOpen);
      pos = gt + 1;
      continue;
    }

    const { contentEnd, closeEnd } = findMatchingCloseTag(
      xml,
      gt + 1,
      fullTagName.toLowerCase(),
    );
    parts.push(redactedOpen, VCR_REDACTED, xml.slice(contentEnd, closeEnd));
    pos = closeEnd;
  }

  return parts.join('');
}

/** Return a copy of HTTP headers with credential/session headers redacted. */
export function sanitizeHeaders(
  headers?: Readonly<Record<string, string>>,
): Record<string, string> {
  if (!headers) return {};
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    clean[key] = SENSITIVE_HEADER_NAMES.has(key.toLowerCase()) ? VCR_REDACTED : value;
  }
  return clean;
}

/** Recursively redact credential and sensitive token/PII/PCI fields from JSON or XML values. */
export function sanitizeBody(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return looksLikeXml(value) ? sanitizeXml(value) : value;
  if (Array.isArray(value)) return value.map(sanitizeBody);
  if (typeof value !== 'object') return value;

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    out[key] = SENSITIVE_BODY_KEY.test(key) ? VCR_REDACTED : sanitizeBody(entry);
  }
  return out;
}

/** Produce a sanitized copy of a VCR fixture safe for committing to version control. */
export function sanitizeVcrFixture(fixture: VcrFixture): VcrFixture {
  return {
    ...fixture,
    sanitized: true,
    interactions: fixture.interactions.map((interaction) => ({
      ...interaction,
      request: {
        ...interaction.request,
        ...(interaction.request.headers
          ? { headers: sanitizeHeaders(interaction.request.headers) }
          : {}),
        ...(interaction.request.body !== undefined
          ? { body: sanitizeBody(interaction.request.body) }
          : {}),
      },
      response: {
        ...interaction.response,
        ...(interaction.response.headers
          ? { headers: sanitizeHeaders(interaction.response.headers) }
          : {}),
        body: sanitizeBody(interaction.response.body),
      },
    })),
  };
}

function normalizeRequestHeaders(headers?: RequestInit['headers']): Record<string, string> {
  if (!headers) return {};
  const out: Record<string, string> = {};
  if (headers instanceof Headers) {
    headers.forEach((value, key) => {
      out[key] = value;
    });
  } else if (Array.isArray(headers)) {
    for (const pair of headers) {
      const key = pair[0];
      const value = pair[1];
      if (key !== undefined && value !== undefined) {
        out[key] = value;
      }
    }
  } else {
    Object.assign(out, headers);
  }
  return sanitizeHeaders(out);
}

function matchesInteraction(
  interaction: VcrInteraction,
  method: string,
  url: string,
): boolean {
  if (interaction.request.method.toUpperCase() !== method.toUpperCase()) {
    return false;
  }
  if (
    interaction.request.urlIncludes &&
    !url.includes(interaction.request.urlIncludes)
  ) {
    return false;
  }
  if (interaction.request.urlPattern) {
    const regex = new RegExp(interaction.request.urlPattern);
    if (!regex.test(url)) return false;
  }
  return true;
}

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

function toHttpResponse(vcr: VcrResponse): Response {
  const isNullBody = NULL_BODY_STATUSES.has(vcr.status);
  const headers: Record<string, string> = isNullBody
    ? { ...vcr.headers }
    : {
        'Content-Type': 'application/json',
        ...vcr.headers,
      };
  const payload = isNullBody
    ? null
    : typeof vcr.body === 'string'
      ? vcr.body
      : JSON.stringify(vcr.body ?? {});
  return new Response(payload, {
    status: vcr.status,
    ...(vcr.statusText ? { statusText: vcr.statusText } : {}),
    headers,
  });
}

export interface VcrFetchOptions {
  /**
   * Optional fault/override hook invoked before matching VCR interactions.
   * Return a `VcrResponse` to synthesize a response, or throw an Error to
   * simulate a transport failure (e.g. timeout / ECONNRESET).
   */
  readonly override?: (
    method: string,
    url: string,
    callNumber: number,
  ) => VcrResponse | undefined;
}

export interface VcrFetchController {
  readonly fetch: typeof globalThis.fetch;
  getCalls(): readonly VcrRecordedCall[];
  countCalls(urlPattern: RegExp, method?: string): number;
  reset(): void;
}

/**
 * Create a deterministic `fetch` replacement backed by a VCR fixture.
 * Unmatched requests return 404 with a diagnostic JSON payload.
 */
export function createVcrFetch(
  fixture: VcrFixture,
  options?: VcrFetchOptions,
): VcrFetchController {
  const calls: VcrRecordedCall[] = [];

  const mockFetch: typeof globalThis.fetch = async (input, init) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (
      init?.method ??
      (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();
    const body =
      typeof init?.body === 'string' ? init.body : undefined;
    const headers = normalizeRequestHeaders(init?.headers);
    const callNumber = calls.length + 1;

    if (options?.override) {
      let overridden: VcrResponse | undefined;
      try {
        overridden = options.override(method, url, callNumber);
      } catch (err) {
        calls.push({
          method,
          url,
          headers,
          ...(body !== undefined ? { body } : {}),
          matchedInteraction: 'override:throw',
          status: 0,
        });
        throw err;
      }
      if (overridden) {
        calls.push({
          method,
          url,
          headers,
          ...(body !== undefined ? { body } : {}),
          matchedInteraction: 'override',
          status: overridden.status,
        });
        return toHttpResponse(overridden);
      }
    }

    const match = fixture.interactions.find((interaction) =>
      matchesInteraction(interaction, method, url),
    );

    if (!match) {
      calls.push({
        method,
        url,
        headers,
        ...(body !== undefined ? { body } : {}),
        status: 404,
      });
      return new Response(
        JSON.stringify({
          error: 'VCR_UNMATCHED_INTERACTION',
          supplierId: fixture.supplierId,
          method,
          url,
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      );
    }

    calls.push({
      method,
      url,
      headers,
      ...(body !== undefined ? { body } : {}),
      matchedInteraction: match.name,
      status: match.response.status,
    });
    return toHttpResponse(match.response);
  };

  return {
    fetch: mockFetch,
    getCalls: () => [...calls],
    countCalls: (urlPattern, method) =>
      calls.filter(
        (call) =>
          urlPattern.test(call.url) &&
          (!method || call.method.toUpperCase() === method.toUpperCase()),
      ).length,
    reset: (): void => {
      calls.length = 0;
    },
  };
}
