/**
 * Minimal XmlElement helpers built on @otaip/aidm-xml's XXE-safe XML codec.
 *
 * Avoids any regex-based XML parsing or unsafe string interpolation.
 */

import type { XmlElement } from '@otaip/aidm-xml';

function splitName(fullName: string): { prefix?: string; localName: string } {
  const colon = fullName.indexOf(':');
  if (colon === -1) return { localName: fullName };
  return {
    prefix: fullName.slice(0, colon),
    localName: fullName.slice(colon + 1),
  };
}

export function xmlNode(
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

export function findChild(el: XmlElement | undefined, localName: string): XmlElement | undefined {
  return el?.children.find((c) => c.localName === localName);
}

export function findChildren(el: XmlElement | undefined, localName: string): XmlElement[] {
  return el?.children.filter((c) => c.localName === localName) ?? [];
}

export function findChildText(el: XmlElement | undefined, localName: string): string | undefined {
  const found = findChild(el, localName);
  if (!found) return undefined;
  const trimmed = found.text.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
