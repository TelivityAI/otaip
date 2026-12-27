/**
 * Pure PII / PCI redaction utilities for travel payloads, logs, spans, and LLM context.
 *
 * Covers PAN-like card numbers (Luhn-validated), CVV/CVC, passport numbers,
 * dates of birth, and APIS/traveler identity fields without mutating inputs.
 */

import type { LoopMessage, ToolCall, ToolResult } from '../agent-loop/types.js';
import type {
  RedactionCategory,
  RedactionOptions,
  RedactionResult,
  RedactionRule,
} from './types.js';

const DEFAULT_REPLACEMENT = '[REDACTED]';
const DEFAULT_MAX_DEPTH = 20;

const ALL_CATEGORIES: readonly RedactionCategory[] = [
  'pan',
  'passport',
  'dob',
  'apis',
  'custom',
];

const DEFAULT_SENSITIVE_KEYS: Readonly<Record<string, RedactionCategory>> = {
  // PCI / payment card fields (card_last_four / last4 intentionally excluded)
  pan: 'pan',
  cardnumber: 'pan',
  cardno: 'pan',
  primaryaccountnumber: 'pan',
  ccnumber: 'pan',
  creditcard: 'pan',
  creditcardnumber: 'pan',
  debitcardnumber: 'pan',
  cvv: 'pan',
  cvv2: 'pan',
  cvc: 'pan',
  cvc2: 'pan',
  securitycode: 'pan',
  pin: 'pan',
  track1: 'pan',
  track2: 'pan',

  // Passport / travel document fields
  passport: 'passport',
  passportnumber: 'passport',
  passportno: 'passport',
  passportnum: 'passport',
  traveldocumentnumber: 'passport',
  documentnumber: 'passport',
  docnumber: 'passport',
  docno: 'passport',

  // Date of birth
  dob: 'dob',
  dateofbirth: 'dob',
  birthdate: 'dob',
  birthday: 'dob',

  // APIS / government traveler identifiers
  apis: 'apis',
  knowntravelernumber: 'apis',
  ktn: 'apis',
  redressnumber: 'apis',
  redress: 'apis',
  nationalid: 'apis',
  nationalidnumber: 'apis',
  visanumber: 'apis',
  visano: 'apis',
  ssn: 'apis',
  socialsecuritynumber: 'apis',
  taxid: 'apis',
  documentexpiry: 'apis',
  documentexpirydate: 'apis',
  passportexpiry: 'apis',
  issuingcountry: 'apis',
  citizenship: 'apis',
  nationality: 'apis',
  placeofbirth: 'apis',
};

const SAFE_KEY_EXCEPTIONS = new Set([
  'cardlastfour',
  'lastfour',
  'last4',
  'cardcode',
  'cardbrand',
  'cardtype',
  'maskedpan',
  'paymenttoken',
  'tokenid',
]);

/** Luhn mod-10 check to reduce false positives on booking refs / numeric IDs. */
export function isLuhnValid(digits: string): boolean {
  const clean = digits.replace(/\D/g, '');
  if (clean.length < 13 || clean.length > 19) return false;
  if (/^(\d)\1+$/.test(clean)) return false;

  let sum = 0;
  let shouldDouble = false;
  for (let i = clean.length - 1; i >= 0; i--) {
    let digit = clean.charCodeAt(i) - 48;
    if (digit < 0 || digit > 9) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

const DEFAULT_RULES: readonly RedactionRule[] = [
  {
    name: 'pan_luhn',
    category: 'pan',
    pattern: /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g,
    validate: isLuhnValid,
  },
  {
    name: 'cvv_labeled',
    category: 'pan',
    pattern: /\b(?:cvv2?|cvc2?|security[ _-]?code)\s*[:=#]\s*\d{3,4}\b/gi,
  },
  {
    name: 'passport_labeled',
    category: 'passport',
    pattern:
      /\b(?:passport(?:\s*(?:no|num|number|#))?|travel[ _-]?doc(?:ument)?(?:\s*(?:no|num|number|#))?)\s*[:=#]\s*[A-Z0-9]{5,15}\b/gi,
  },
  {
    name: 'dob_labeled',
    category: 'dob',
    pattern:
      /\b(?:dob|date[ _-]?of[ _-]?birth|birth[ _-]?date)\s*[:=#]\s*(?:\d{4}[-/]\d{2}[-/]\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})\b/gi,
  },
  {
    name: 'apis_labeled',
    category: 'apis',
    pattern:
      /\b(?:ktn|known[ _-]?traveler(?:\s*(?:no|num|number|#))?|redress(?:\s*(?:no|num|number|#))?|visa(?:\s*(?:no|num|number|#))?|national[ _-]?id|ssn)\s*[:=#]\s*[A-Z0-9-]{4,20}\b/gi,
  },
  {
    name: 'ssn_pattern',
    category: 'apis',
    pattern: /\b\d{3}-\d{2}-\d{4}\b/g,
  },
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function emptyCounts(): Record<RedactionCategory, number> {
  return { pan: 0, passport: 0, dob: 0, apis: 0, custom: 0 };
}

function ensureGlobalFlag(pattern: RegExp): RegExp {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return new RegExp(pattern.source, flags);
}

interface MutableTracker {
  redactedCount: number;
  categories: Record<RedactionCategory, number>;
  fields: Set<string>;
}

function recordHit(tracker: MutableTracker, category: RedactionCategory, path?: string): void {
  tracker.redactedCount += 1;
  tracker.categories[category] += 1;
  if (path) tracker.fields.add(path);
}

function buildConfig(options?: RedactionOptions): {
  replacement: string;
  maxDepth: number;
  enabledCategories: Set<RedactionCategory>;
  allowKeys: Set<string>;
  extraKeys: Set<string>;
  rules: RedactionRule[];
} {
  const enabledCategories = new Set<RedactionCategory>(options?.categories ?? ALL_CATEGORIES);
  const allowKeys = new Set<string>(SAFE_KEY_EXCEPTIONS);
  if (options?.allowKeys) {
    for (const k of options.allowKeys) allowKeys.add(normalizeKey(k));
  }
  const extraKeys = new Set<string>();
  if (options?.additionalKeys) {
    for (const k of options.additionalKeys) extraKeys.add(normalizeKey(k));
  }
  const rules: RedactionRule[] = [
    ...DEFAULT_RULES.filter((r) => enabledCategories.has(r.category)),
    ...(options?.additionalRules ?? []).filter((r) => enabledCategories.has(r.category)),
  ];

  return {
    replacement: options?.replacement ?? DEFAULT_REPLACEMENT,
    maxDepth: options?.maxDepth ?? DEFAULT_MAX_DEPTH,
    enabledCategories,
    allowKeys,
    extraKeys,
    rules,
  };
}

function matchSensitiveKey(
  key: string,
  config: ReturnType<typeof buildConfig>,
): RedactionCategory | null {
  const candidates = [key];
  const lastDot = key.lastIndexOf('.');
  if (lastDot !== -1 && lastDot < key.length - 1) {
    candidates.push(key.slice(lastDot + 1));
  }
  for (const candidate of candidates) {
    const norm = normalizeKey(candidate);
    if (config.allowKeys.has(norm)) return null;
  }
  for (const candidate of candidates) {
    const norm = normalizeKey(candidate);
    if (config.extraKeys.has(norm) && config.enabledCategories.has('custom')) {
      return 'custom';
    }
    const hit = DEFAULT_SENSITIVE_KEYS[norm];
    if (hit && config.enabledCategories.has(hit)) return hit;
  }
  return null;
}

function applyTextRules(
  text: string,
  config: ReturnType<typeof buildConfig>,
  tracker: MutableTracker,
  path?: string,
): string {
  let out = text;
  for (const rule of config.rules) {
    const regex = ensureGlobalFlag(rule.pattern);
    out = out.replace(regex, (match) => {
      if (rule.validate && !rule.validate(match)) return match;
      recordHit(tracker, rule.category, path);
      return config.replacement;
    });
  }
  return out;
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function redactInternal(
  value: unknown,
  config: ReturnType<typeof buildConfig>,
  tracker: MutableTracker,
  seen: WeakSet<object>,
  depth: number,
  path: string,
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return applyTextRules(value, config, tracker, path || undefined);
  }
  if (typeof value !== 'object') return value;
  if (depth >= config.maxDepth) return config.replacement;
  if (seen.has(value)) return '[CIRCULAR]';
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof Error) {
    const redactedMessage = applyTextRules(
      value.message,
      config,
      tracker,
      path ? `${path}.message` : 'message',
    );
    const out = new Error(redactedMessage);
    out.name = value.name;
    if (value.stack) {
      out.stack = applyTextRules(value.stack, config, tracker, path ? `${path}.stack` : 'stack');
    }
    return out;
  }

  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item, idx) =>
        redactInternal(item, config, tracker, seen, depth + 1, `${path}[${idx}]`),
      );
    }

    if (value instanceof Map) {
      const result = new Map<unknown, unknown>();
      for (const [k, v] of value.entries()) {
        const keyStr = String(k);
        const childPath = path ? `${path}.${keyStr}` : keyStr;
        const category = matchSensitiveKey(keyStr, config);
        if (category) {
          recordHit(tracker, category, childPath);
          result.set(k, config.replacement);
        } else {
          result.set(k, redactInternal(v, config, tracker, seen, depth + 1, childPath));
        }
      }
      return result;
    }

    if (value instanceof Set) {
      const result = new Set<unknown>();
      for (const item of value.values()) {
        result.add(redactInternal(item, config, tracker, seen, depth + 1, path));
      }
      return result;
    }

    if (!isPlainObject(value)) {
      return value;
    }

    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const childPath = path ? `${path}.${k}` : k;
      const category = matchSensitiveKey(k, config);
      if (category) {
        if (v === undefined || v === null) {
          out[k] = v;
        } else if (typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
          recordHit(tracker, category, childPath);
          out[k] = redactObjectLeaves(v, config, tracker, seen, depth + 1, childPath, category);
        } else {
          recordHit(tracker, category, childPath);
          out[k] = config.replacement;
        }
        continue;
      }
      out[k] = redactInternal(v, config, tracker, seen, depth + 1, childPath);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function redactObjectLeaves(
  value: object,
  config: ReturnType<typeof buildConfig>,
  tracker: MutableTracker,
  seen: WeakSet<object>,
  depth: number,
  path: string,
  category: RedactionCategory,
): unknown {
  if (depth >= config.maxDepth) return config.replacement;
  if (seen.has(value)) return '[CIRCULAR]';
  if (!isPlainObject(value)) return config.replacement;

  seen.add(value);
  try {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const childPath = `${path}.${k}`;
      if (v === undefined || v === null) {
        out[k] = v;
      } else if (typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
        out[k] = redactObjectLeaves(v, config, tracker, seen, depth + 1, childPath, category);
      } else {
        recordHit(tracker, category, childPath);
        out[k] = config.replacement;
      }
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

/**
 * Redact PII/PCI patterns in a plain string.
 */
export function redactText(text: string, options?: RedactionOptions): RedactionResult<string> {
  const config = buildConfig(options);
  const tracker: MutableTracker = {
    redactedCount: 0,
    categories: emptyCounts(),
    fields: new Set<string>(),
  };
  const value = applyTextRules(text, config, tracker);
  return {
    value,
    report: {
      redactedCount: tracker.redactedCount,
      categories: tracker.categories,
      fields: [...tracker.fields],
    },
  };
}

/**
 * Deeply redact PII/PCI fields and string patterns from any value without mutating input.
 */
export function redactValue<T>(value: T, options?: RedactionOptions): RedactionResult<T> {
  const config = buildConfig(options);
  const tracker: MutableTracker = {
    redactedCount: 0,
    categories: emptyCounts(),
    fields: new Set<string>(),
  };
  const redacted = redactInternal(value, config, tracker, new WeakSet<object>(), 0, '') as T;
  return {
    value: redacted,
    report: {
      redactedCount: tracker.redactedCount,
      categories: tracker.categories,
      fields: [...tracker.fields],
    },
  };
}

/**
 * Check whether a value contains any detectable PII/PCI field or pattern.
 */
export function containsSensitiveData(value: unknown, options?: RedactionOptions): boolean {
  return redactValue(value, options).report.redactedCount > 0;
}

/**
 * Redact PII/PCI from LLM conversation messages (content, toolCalls, toolResults).
 */
export function redactMessages(
  messages: readonly LoopMessage[],
  options?: RedactionOptions,
): RedactionResult<readonly LoopMessage[]> {
  const config = buildConfig(options);
  const tracker: MutableTracker = {
    redactedCount: 0,
    categories: emptyCounts(),
    fields: new Set<string>(),
  };
  const seen = new WeakSet<object>();

  const redacted = messages.map((msg, msgIdx): LoopMessage => {
    const content = applyTextRules(msg.content, config, tracker, `messages[${msgIdx}].content`);
    const toolCalls = msg.toolCalls?.map(
      (tc, tcIdx): ToolCall => ({
        ...tc,
        input: redactInternal(
          tc.input,
          config,
          tracker,
          seen,
          0,
          `messages[${msgIdx}].toolCalls[${tcIdx}].input`,
        ),
      }),
    );
    const toolResults = msg.toolResults?.map(
      (tr, trIdx): ToolResult => ({
        ...tr,
        output: redactInternal(
          tr.output,
          config,
          tracker,
          seen,
          0,
          `messages[${msgIdx}].toolResults[${trIdx}].output`,
        ),
      }),
    );
    return {
      role: msg.role,
      content,
      ...(toolCalls !== undefined ? { toolCalls } : {}),
      ...(toolResults !== undefined ? { toolResults } : {}),
    };
  });

  return {
    value: redacted,
    report: {
      redactedCount: tracker.redactedCount,
      categories: tracker.categories,
      fields: [...tracker.fields],
    },
  };
}
