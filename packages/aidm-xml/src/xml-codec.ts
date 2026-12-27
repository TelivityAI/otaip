/**
 * Zero-dependency, XXE-proof XML parser and deterministic serializer.
 *
 * Security invariants:
 *   - Rejects DTD declarations (<!DOCTYPE, <!ENTITY, <!ELEMENT, <!ATTLIST, <!NOTATION).
 *   - Rejects processing instructions other than the leading <?xml ...?> declaration.
 *   - Rejects all non-predefined named entities (only amp, lt, gt, quot, apos allowed).
 *   - Enforces max input byte length, max element nesting depth, and max node count.
 */

import { AidmXmlError } from './types.js';

export interface XmlElement {
  readonly name: string;
  readonly localName: string;
  readonly prefix?: string;
  readonly attributes: Record<string, string>;
  readonly children: XmlElement[];
  text: string;
}

export interface XmlParseLimits {
  readonly maxBytes?: number;
  readonly maxDepth?: number;
  readonly maxNodes?: number;
}

const DEFAULT_MAX_BYTES = 1_048_576;
const DEFAULT_MAX_DEPTH = 64;
const DEFAULT_MAX_NODES = 20_000;

const PREDEFINED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

const FORBIDDEN_DECLARATION_PATTERN = /<!(?:DOCTYPE|ENTITY|ELEMENT|ATTLIST|NOTATION)\b/i;

function splitName(fullName: string): { prefix?: string; localName: string } {
  const colon = fullName.indexOf(':');
  if (colon === -1) return { localName: fullName };
  return {
    prefix: fullName.slice(0, colon),
    localName: fullName.slice(colon + 1),
  };
}

function validateXmlName(name: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_.:-]*$/.test(name);
}

/** Decode only the 5 XML predefined entities and safe numeric character references in O(n) time. */
export function decodeXmlText(raw: string): string {
  if (!raw.includes('&')) return raw;

  const out: string[] = [];
  let cursor = 0;

  while (cursor < raw.length) {
    const amp = raw.indexOf('&', cursor);
    if (amp === -1) {
      out.push(raw.slice(cursor));
      break;
    }
    if (amp > cursor) {
      out.push(raw.slice(cursor, amp));
    }

    let end = -1;
    let i = amp + 1;
    while (i < raw.length) {
      const ch = raw.charCodeAt(i);
      if (ch === 0x3b /* ; */) {
        end = i;
        break;
      }
      if (ch === 0x26 /* & */ || ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) {
        break;
      }
      i++;
    }

    if (end === -1) {
      out.push(raw.slice(amp, i));
      cursor = i;
      continue;
    }

    const entity = raw.slice(amp + 1, end);
    if (entity.length === 0) {
      out.push('&;');
      cursor = end + 1;
      continue;
    }

    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) {
        throw new AidmXmlError('MALFORMED_XML', `Invalid hex character reference '&${entity};'`);
      }
      out.push(String.fromCodePoint(code));
    } else if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      if (!Number.isInteger(code) || code <= 0 || code > 0x10ffff) {
        throw new AidmXmlError(
          'MALFORMED_XML',
          `Invalid decimal character reference '&${entity};'`,
        );
      }
      out.push(String.fromCodePoint(code));
    } else {
      const resolved = PREDEFINED_ENTITIES[entity];
      if (resolved === undefined) {
        throw new AidmXmlError(
          'ENTITY_EXPANSION',
          `Forbidden entity reference '&${entity.slice(0, 32)};' — custom/external entities are rejected`,
        );
      }
      out.push(resolved);
    }

    cursor = end + 1;
  }

  return out.join('');
}

/** Escape special XML characters for safe element text and attribute values. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function skipWhitespace(input: string, pos: number): number {
  let i = pos;
  while (i < input.length) {
    const ch = input.charCodeAt(i);
    if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d) {
      i += 1;
    } else {
      break;
    }
  }
  return i;
}

function parseAttributes(
  input: string,
  start: number,
): { attributes: Record<string, string>; nextPos: number; selfClosing: boolean } {
  const attributes: Record<string, string> = {};
  let pos = skipWhitespace(input, start);

  while (pos < input.length) {
    if (input.startsWith('/>', pos)) {
      return { attributes, nextPos: pos + 2, selfClosing: true };
    }
    if (input[pos] === '>') {
      return { attributes, nextPos: pos + 1, selfClosing: false };
    }

    const eqPos = input.indexOf('=', pos);
    if (eqPos === -1) {
      throw new AidmXmlError('MALFORMED_XML', `Expected '=' in attribute near offset ${pos}`);
    }
    const attrName = input.slice(pos, eqPos).trim();
    if (!validateXmlName(attrName)) {
      throw new AidmXmlError('MALFORMED_XML', `Invalid attribute name '${attrName}'`);
    }
    if (Object.prototype.hasOwnProperty.call(attributes, attrName)) {
      throw new AidmXmlError('MALFORMED_XML', `Duplicate attribute '${attrName}'`);
    }

    pos = skipWhitespace(input, eqPos + 1);
    const quote = input[pos];
    if (quote !== '"' && quote !== "'") {
      throw new AidmXmlError('MALFORMED_XML', `Expected quoted attribute value for '${attrName}'`);
    }
    const closeQuote = input.indexOf(quote, pos + 1);
    if (closeQuote === -1) {
      throw new AidmXmlError('MALFORMED_XML', `Unterminated attribute '${attrName}'`);
    }
    const rawVal = input.slice(pos + 1, closeQuote);
    if (rawVal.includes('<')) {
      throw new AidmXmlError('MALFORMED_XML', `Unescaped '<' in attribute '${attrName}'`);
    }
    attributes[attrName] = decodeXmlText(rawVal);
    pos = skipWhitespace(input, closeQuote + 1);
  }

  throw new AidmXmlError('MALFORMED_XML', 'Unterminated start tag');
}

/**
 * Parse XML strictly without supporting DTDs, external entities, or entity expansion.
 */
export function parseXmlSafe(xml: string, limits?: XmlParseLimits): XmlElement {
  const maxBytes = limits?.maxBytes ?? DEFAULT_MAX_BYTES;
  const maxDepth = limits?.maxDepth ?? DEFAULT_MAX_DEPTH;
  const maxNodes = limits?.maxNodes ?? DEFAULT_MAX_NODES;

  const byteLength = Buffer.byteLength(xml, 'utf8');
  if (byteLength > maxBytes) {
    throw new AidmXmlError(
      'LIMIT_EXCEEDED',
      `XML payload size ${byteLength} bytes exceeds limit ${maxBytes}`,
    );
  }

  // Strip optional UTF-8 BOM.
  const input = xml.startsWith('\uFEFF') ? xml.slice(1) : xml;

  if (FORBIDDEN_DECLARATION_PATTERN.test(input)) {
    throw new AidmXmlError(
      'XXE_FORBIDDEN',
      'DTD and entity declarations (DOCTYPE/ENTITY/ELEMENT/ATTLIST/NOTATION) are forbidden',
    );
  }

  let pos = skipWhitespace(input, 0);
  if (input.startsWith('<?xml', pos)) {
    const endDecl = input.indexOf('?>', pos);
    if (endDecl === -1) {
      throw new AidmXmlError('MALFORMED_XML', 'Unterminated XML declaration');
    }
    pos = skipWhitespace(input, endDecl + 2);
  }

  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let nodeCount = 0;

  while (pos < input.length) {
    const lt = input.indexOf('<', pos);
    if (lt === -1) {
      const trailing = input.slice(pos).trim();
      if (trailing.length > 0) {
        if (stack.length === 0) {
          throw new AidmXmlError('MALFORMED_XML', `Unexpected text outside root element`);
        }
        stack[stack.length - 1]!.text += decodeXmlText(input.slice(pos));
      }
      break;
    }

    if (lt > pos) {
      const textChunk = input.slice(pos, lt);
      if (stack.length === 0) {
        if (textChunk.trim().length > 0) {
          throw new AidmXmlError('MALFORMED_XML', 'Unexpected text before root element');
        }
      } else {
        stack[stack.length - 1]!.text += decodeXmlText(textChunk);
      }
    }

    if (input.startsWith('<!--', lt)) {
      const endComment = input.indexOf('-->', lt + 4);
      if (endComment === -1) {
        throw new AidmXmlError('MALFORMED_XML', 'Unterminated XML comment');
      }
      pos = endComment + 3;
      continue;
    }

    if (input.startsWith('<![CDATA[', lt)) {
      const endCdata = input.indexOf(']]>', lt + 9);
      if (endCdata === -1) {
        throw new AidmXmlError('MALFORMED_XML', 'Unterminated CDATA section');
      }
      if (stack.length === 0) {
        throw new AidmXmlError('MALFORMED_XML', 'CDATA outside root element');
      }
      stack[stack.length - 1]!.text += input.slice(lt + 9, endCdata);
      pos = endCdata + 3;
      continue;
    }

    if (input.startsWith('<?', lt)) {
      throw new AidmXmlError(
        'XXE_FORBIDDEN',
        'Processing instructions are forbidden outside the leading XML declaration',
      );
    }

    if (input.startsWith('<!', lt)) {
      throw new AidmXmlError('XXE_FORBIDDEN', 'Markup declarations are forbidden');
    }

    if (input.startsWith('</', lt)) {
      const gt = input.indexOf('>', lt + 2);
      if (gt === -1) {
        throw new AidmXmlError('MALFORMED_XML', 'Unterminated closing tag');
      }
      const closeName = input.slice(lt + 2, gt).trim();
      const top = stack.pop();
      if (!top || top.name !== closeName) {
        throw new AidmXmlError(
          'MALFORMED_XML',
          `Mismatched closing tag '</${closeName}>' (expected '</${top?.name ?? 'EOF'}>')`,
        );
      }
      pos = gt + 1;
      continue;
    }

    // Start tag
    let nameEnd = lt + 1;
    while (nameEnd < input.length) {
      const ch = input[nameEnd]!;
      if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '>' || ch === '/') {
        break;
      }
      nameEnd += 1;
    }
    const name = input.slice(lt + 1, nameEnd);
    if (!validateXmlName(name)) {
      throw new AidmXmlError('MALFORMED_XML', `Invalid element name '${name}'`);
    }

    const { attributes, nextPos, selfClosing } = parseAttributes(input, nameEnd);
    nodeCount += 1;
    if (nodeCount > maxNodes) {
      throw new AidmXmlError('LIMIT_EXCEEDED', `XML node count exceeded limit ${maxNodes}`);
    }

    const { prefix, localName } = splitName(name);
    const el: XmlElement = {
      name,
      localName,
      ...(prefix !== undefined ? { prefix } : {}),
      attributes,
      children: [],
      text: '',
    };

    if (stack.length === 0) {
      if (root !== null) {
        throw new AidmXmlError('MALFORMED_XML', 'Multiple root elements are not permitted');
      }
      root = el;
    } else {
      stack[stack.length - 1]!.children.push(el);
    }

    if (!selfClosing) {
      stack.push(el);
      if (stack.length > maxDepth) {
        throw new AidmXmlError('LIMIT_EXCEEDED', `XML nesting depth exceeded limit ${maxDepth}`);
      }
    }

    pos = nextPos;
  }

  if (stack.length > 0) {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Unclosed element '<${stack[stack.length - 1]!.name}>'`,
    );
  }
  if (!root) {
    throw new AidmXmlError('MALFORMED_XML', 'Empty XML document');
  }
  return root;
}

export interface SerializeXmlOptions {
  readonly includeDeclaration?: boolean;
  readonly indent?: string;
}

function renderElement(el: XmlElement, depth: number, indentUnit: string): string {
  const pad = indentUnit.repeat(depth);
  const attrs = Object.entries(el.attributes)
    .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
    .join('');
  const trimmedText = el.text.trim();

  if (el.children.length === 0 && trimmedText.length === 0) {
    return `${pad}<${el.name}${attrs}/>`;
  }
  if (el.children.length === 0) {
    return `${pad}<${el.name}${attrs}>${escapeXml(el.text)}</${el.name}>`;
  }
  const inner = el.children.map((c) => renderElement(c, depth + 1, indentUnit)).join('\n');
  return `${pad}<${el.name}${attrs}>\n${inner}\n${pad}</${el.name}>`;
}

/** Deterministically serialize an XmlElement tree into UTF-8 XML. */
export function serializeXml(root: XmlElement, options?: SerializeXmlOptions): string {
  const includeDeclaration = options?.includeDeclaration ?? true;
  const indent = options?.indent ?? '  ';
  const body = renderElement(root, 0, indent);
  return includeDeclaration ? `<?xml version="1.0" encoding="UTF-8"?>\n${body}` : body;
}

/** Helper to construct an XmlElement concisely. */
export function elem(
  name: string,
  options?: {
    attrs?: Record<string, string | undefined>;
    text?: string;
    children?: Array<XmlElement | undefined>;
  },
): XmlElement {
  const attributes: Record<string, string> = {};
  if (options?.attrs) {
    for (const [key, val] of Object.entries(options.attrs)) {
      if (val !== undefined) attributes[key] = val;
    }
  }
  const { prefix, localName } = splitName(name);
  return {
    name,
    localName,
    ...(prefix !== undefined ? { prefix } : {}),
    attributes,
    children: (options?.children ?? []).filter((c): c is XmlElement => c !== undefined),
    text: options?.text ?? '',
  };
}

/** Find first direct child matching `localName`. */
export function child(el: XmlElement, localName: string): XmlElement | undefined {
  return el.children.find((c) => c.localName === localName);
}

/** Find all direct children matching `localName`. */
export function children(el: XmlElement, localName: string): XmlElement[] {
  return el.children.filter((c) => c.localName === localName);
}

/** Extract trimmed text of first direct child matching `localName`. */
export function childText(el: XmlElement, localName: string): string | undefined {
  const found = child(el, localName);
  if (!found) return undefined;
  const val = found.text.trim();
  return val.length > 0 ? val : undefined;
}
