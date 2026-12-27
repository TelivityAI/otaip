/**
 * PII / PCI redaction types for spans, logs, lifecycle hooks, and LLM context.
 */

export type RedactionCategory = 'pan' | 'passport' | 'dob' | 'apis' | 'custom';

export interface RedactionRule {
  readonly name: string;
  readonly category: RedactionCategory;
  /** Regex pattern matched against string values. Global flag is added if absent. */
  readonly pattern: RegExp;
  /** Optional post-match validator (e.g. Luhn check for PAN-like digit runs). */
  readonly validate?: (match: string) => boolean;
}

export interface RedactionOptions {
  /** Replacement string for redacted values. Default: '[REDACTED]'. */
  readonly replacement?: string;
  /** Additional object property names (case-insensitive, punctuation-insensitive) to redact. */
  readonly additionalKeys?: readonly string[];
  /** Keys to explicitly allow through even if they would match a default key matcher. */
  readonly allowKeys?: readonly string[];
  /** Additional regex rules applied to string values. */
  readonly additionalRules?: readonly RedactionRule[];
  /** Categories to enforce. Default: all built-in categories + custom. */
  readonly categories?: readonly RedactionCategory[];
  /** Maximum recursion depth for nested objects. Default: 20. */
  readonly maxDepth?: number;
}

export interface RedactionReport {
  readonly redactedCount: number;
  readonly categories: Readonly<Record<RedactionCategory, number>>;
  readonly fields: readonly string[];
}

export interface RedactionResult<T> {
  readonly value: T;
  readonly report: RedactionReport;
}
