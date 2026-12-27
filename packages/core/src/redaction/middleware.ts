/**
 * Middleware wrappers integrating PII/PCI redaction with TelemetryProvider,
 * HookRegistry, and AgentLoop ModelCallFn.
 */

import type { LoopMessage, ModelCallFn } from '../agent-loop/types.js';
import type { HookRegistry } from '../lifecycle/hook-registry.js';
import type { HookContext, HookHandler, LifecycleEvent } from '../lifecycle/types.js';
import type { TelemetryProvider, TelemetrySpan } from '../telemetry/types.js';
import { redactMessages, redactText, redactValue } from './redact.js';
import type { RedactionCategory, RedactionOptions, RedactionReport } from './types.js';

/**
 * TelemetryProvider wrapper that scrubs PII/PCI from span names, initial
 * attributes, `setAttribute(key, value)`, and `setError(message)`.
 */
export class RedactingTelemetryProvider implements TelemetryProvider {
  private readonly inner: TelemetryProvider;
  private readonly options?: RedactionOptions;

  constructor(inner: TelemetryProvider, options?: RedactionOptions) {
    this.inner = inner;
    this.options = options;
  }

  startSpan(
    name: string,
    attributes?: Record<string, string | number | boolean>,
  ): TelemetrySpan {
    const cleanName = redactText(name, this.options).value;
    const cleanAttrs = attributes
      ? (redactValue(attributes, this.options).value as Record<string, string | number | boolean>)
      : undefined;
    const span = this.inner.startSpan(cleanName, cleanAttrs);
    const options = this.options;

    return {
      setAttribute(key: string, value: string | number | boolean): void {
        if (typeof value === 'string') {
          const single = redactValue({ [key]: value }, options).value as Record<
            string,
            string | number | boolean
          >;
          span.setAttribute(key, single[key] ?? value);
          return;
        }
        const keyCheck = redactValue({ [key]: value }, options).value as Record<
          string,
          string | number | boolean
        >;
        span.setAttribute(key, keyCheck[key] ?? value);
      },
      setOk(): void {
        span.setOk();
      },
      setError(message: string): void {
        span.setError(redactText(message, options).value);
      },
      end(): void {
        span.end();
      },
    };
  }
}

export function createRedactingTelemetryProvider(
  inner: TelemetryProvider,
  options?: RedactionOptions,
): TelemetryProvider {
  return new RedactingTelemetryProvider(inner, options);
}

export interface RedactionHookOptions extends RedactionOptions {
  /**
   * Optional callback invoked with a PII/PCI-scrubbed HookContext copy and report.
   * Use this to emit audit logs or forward context to external observability sinks.
   */
  readonly onSanitizedContext?: (
    event: LifecycleEvent,
    sanitized: HookContext,
    report: RedactionReport,
  ) => void;
  /**
   * If set, `beforeToolCall` blocks tool execution when sensitive data in any
   * listed category is detected in `toolCall.input`.
   * Example: `['pan']` to fail closed if raw card numbers hit tool arguments.
   */
  readonly blockCategoriesOnToolCall?: readonly RedactionCategory[];
}

export interface SanitizedHookSnapshot {
  readonly context: HookContext;
  readonly report: RedactionReport;
}

/**
 * Produce a PII/PCI-redacted copy of a HookContext (state messages, toolCall,
 * toolResult, and error). Does not mutate the original context.
 */
export function redactHookContext(
  context: HookContext,
  options?: RedactionOptions,
): SanitizedHookSnapshot {
  const msgResult = redactMessages(context.state.messages, options);
  const tcResult = context.toolCall
    ? redactValue(context.toolCall.input, options)
    : undefined;
  const trResult = context.toolResult
    ? redactValue(context.toolResult.output, options)
    : undefined;
  const errResult =
    context.error !== undefined ? redactValue(context.error, options) : undefined;

  const categories: Record<RedactionCategory, number> = {
    pan:
      msgResult.report.categories.pan +
      (tcResult?.report.categories.pan ?? 0) +
      (trResult?.report.categories.pan ?? 0) +
      (errResult?.report.categories.pan ?? 0),
    passport:
      msgResult.report.categories.passport +
      (tcResult?.report.categories.passport ?? 0) +
      (trResult?.report.categories.passport ?? 0) +
      (errResult?.report.categories.passport ?? 0),
    dob:
      msgResult.report.categories.dob +
      (tcResult?.report.categories.dob ?? 0) +
      (trResult?.report.categories.dob ?? 0) +
      (errResult?.report.categories.dob ?? 0),
    apis:
      msgResult.report.categories.apis +
      (tcResult?.report.categories.apis ?? 0) +
      (trResult?.report.categories.apis ?? 0) +
      (errResult?.report.categories.apis ?? 0),
    custom:
      msgResult.report.categories.custom +
      (tcResult?.report.categories.custom ?? 0) +
      (trResult?.report.categories.custom ?? 0) +
      (errResult?.report.categories.custom ?? 0),
  };

  const fields = [
    ...msgResult.report.fields,
    ...(tcResult?.report.fields.map((f) => `toolCall.input.${f}`) ?? []),
    ...(trResult?.report.fields.map((f) => `toolResult.output.${f}`) ?? []),
    ...(errResult?.report.fields.map((f) => `error.${f}`) ?? []),
  ];

  const redactedCount =
    msgResult.report.redactedCount +
    (tcResult?.report.redactedCount ?? 0) +
    (trResult?.report.redactedCount ?? 0) +
    (errResult?.report.redactedCount ?? 0);

  const sanitized: HookContext = {
    state: {
      ...context.state,
      messages: msgResult.value,
    },
    ...(context.toolCall && tcResult
      ? { toolCall: { ...context.toolCall, input: tcResult.value } }
      : {}),
    ...(context.toolResult && trResult
      ? { toolResult: { ...context.toolResult, output: trResult.value } }
      : {}),
    ...(context.error !== undefined && errResult ? { error: errResult.value } : {}),
  };

  return {
    context: sanitized,
    report: { redactedCount, categories, fields },
  };
}

/**
 * Create a lifecycle HookHandler that scrubs PII/PCI for a given event and
 * optionally blocks `beforeToolCall` when forbidden categories (e.g. raw PAN)
 * appear in tool arguments.
 */
export function createRedactionHook(
  event: LifecycleEvent,
  options?: RedactionHookOptions,
): HookHandler {
  const blockCategories =
    event === 'beforeToolCall' && options?.blockCategoriesOnToolCall
      ? new Set<RedactionCategory>(options.blockCategoriesOnToolCall)
      : null;

  return (context: HookContext) => {
    const { context: sanitized, report } = redactHookContext(context, options);
    options?.onSanitizedContext?.(event, sanitized, report);

    if (blockCategories && context.toolCall) {
      const inputReport = redactValue(context.toolCall.input, options).report;
      const blocked = [...blockCategories].filter((cat) => inputReport.categories[cat] > 0);
      if (blocked.length > 0) {
        return {
          block: true,
          reason: `Sensitive data detected in tool call '${context.toolCall.name}' (${blocked.join(', ')})`,
        };
      }
    }
    return undefined;
  };
}

const DEFAULT_HOOK_EVENTS: readonly LifecycleEvent[] = [
  'beforeToolCall',
  'afterToolCall',
  'onError',
  'onComplete',
];

/**
 * Register PII/PCI redaction hooks on a HookRegistry and return a single
 * unregister callback.
 */
export function registerRedactionHooks(
  registry: HookRegistry,
  options?: RedactionHookOptions & { readonly events?: readonly LifecycleEvent[] },
): () => void {
  const events = options?.events ?? DEFAULT_HOOK_EVENTS;
  const unregisters = events.map((event) =>
    registry.on(event, createRedactionHook(event, options)),
  );
  return () => {
    for (const off of unregisters) off();
  };
}

/**
 * Wrap an AgentLoop `ModelCallFn` so outbound LLM messages are scrubbed of
 * PII/PCI before leaving the process.
 */
export function wrapModelCallWithRedaction(
  modelCall: ModelCallFn,
  options?: RedactionOptions & {
    readonly onRedacted?: (report: RedactionReport) => void;
  },
): ModelCallFn {
  return async (messages: readonly LoopMessage[]): Promise<LoopMessage> => {
    const { value, report } = redactMessages(messages, options);
    if (report.redactedCount > 0) {
      options?.onRedacted?.(report);
    }
    return modelCall(value);
  };
}
