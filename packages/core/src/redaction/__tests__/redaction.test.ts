import { describe, it, expect, vi } from 'vitest';
import {
  containsSensitiveData,
  createRedactingTelemetryProvider,
  createRedactionHook,
  isLuhnValid,
  redactHookContext,
  redactMessages,
  redactText,
  redactValue,
  registerRedactionHooks,
  wrapModelCallWithRedaction,
} from '../index.js';
import { HookRegistry } from '../../lifecycle/hook-registry.js';
import type { LoopMessage } from '../../agent-loop/types.js';
import type { TelemetryProvider, TelemetrySpan } from '../../telemetry/types.js';
import { traceAgentExecution } from '../../telemetry/noop-provider.js';

const TEST_VISA_PAN = '4111 1111 1111 1111';
const TEST_MC_PAN = '5555555555554444';
const NON_LUHN_NUMBER = '4111111111111112';

describe('isLuhnValid', () => {
  it('validates known test PANs and rejects invalid check digits or short/repeated strings', () => {
    expect(isLuhnValid(TEST_VISA_PAN)).toBe(true);
    expect(isLuhnValid(TEST_MC_PAN)).toBe(true);
    expect(isLuhnValid(NON_LUHN_NUMBER)).toBe(false);
    expect(isLuhnValid('123456')).toBe(false);
    expect(isLuhnValid('0000000000000000')).toBe(false);
  });
});

describe('redactText', () => {
  it('redacts PAN, CVV, passport, DOB, KTN, and SSN patterns without corrupting safe refs', () => {
    const input =
      `pnr=ABC123 card=${TEST_VISA_PAN} cvv=412 passport=X12345678 ` +
      `dob=1988-05-14 ktn=TT1234567 ssn=123-45-6789 nonluhn=${NON_LUHN_NUMBER}`;
    const { value, report } = redactText(input);

    expect(value).not.toContain('4111 1111 1111 1111');
    expect(value).not.toContain('412');
    expect(value).not.toContain('X12345678');
    expect(value).not.toContain('1988-05-14');
    expect(value).not.toContain('TT1234567');
    expect(value).not.toContain('123-45-6789');
    expect(value).toContain('pnr=ABC123');
    expect(value).toContain(`nonluhn=${NON_LUHN_NUMBER}`);
    expect(report.categories.pan).toBeGreaterThanOrEqual(2);
    expect(report.categories.passport).toBe(1);
    expect(report.categories.dob).toBe(1);
    expect(report.categories.apis).toBe(2);
  });

  it('supports custom rules and replacement text', () => {
    const { value, report } = redactText('ffn: DL99887766', {
      replacement: '***',
      additionalRules: [
        { name: 'ffn', category: 'custom', pattern: /ffn:\s*[A-Z0-9]+/i },
      ],
    });
    expect(value).toBe('***');
    expect(report.categories.custom).toBe(1);
  });
});

describe('redactValue', () => {
  it('redacts sensitive object keys while preserving PCI-safe card_last_four and token fields', () => {
    const input = {
      bookingId: 'BK-42',
      formOfPayment: {
        card_code: 'VI',
        card_last_four: '1111',
        paymentToken: 'tok_abc123',
        cardNumber: TEST_MC_PAN,
        cvv: '999',
      },
      traveler: {
        name: 'Jane Doe',
        date_of_birth: '1990-02-03',
        passportNumber: 'A1234567',
        apis: {
          redress_number: '123456',
          nationality: 'US',
        },
      },
    };

    const { value, report } = redactValue(input);
    // Input is not mutated
    expect(input.formOfPayment.cardNumber).toBe(TEST_MC_PAN);

    expect(value.bookingId).toBe('BK-42');
    expect(value.formOfPayment.card_code).toBe('VI');
    expect(value.formOfPayment.card_last_four).toBe('1111');
    expect(value.formOfPayment.paymentToken).toBe('tok_abc123');
    expect(value.formOfPayment.cardNumber).toBe('[REDACTED]');
    expect(value.formOfPayment.cvv).toBe('[REDACTED]');
    expect(value.traveler.name).toBe('Jane Doe');
    expect(value.traveler.date_of_birth).toBe('[REDACTED]');
    expect(value.traveler.passportNumber).toBe('[REDACTED]');
    expect(value.traveler.apis).toEqual({
      redress_number: '[REDACTED]',
      nationality: '[REDACTED]',
    });
    expect(report.redactedCount).toBeGreaterThanOrEqual(6);
  });

  it('handles circular references and Error objects safely', () => {
    const obj: Record<string, unknown> = { passport: 'P12345678' };
    obj['self'] = obj;
    const { value } = redactValue(obj);
    expect(value['passport']).toBe('[REDACTED]');
    expect(value['self']).toBe('[CIRCULAR]');

    const err = new Error(`Charge failed for card ${TEST_VISA_PAN}`);
    const redactedErr = redactValue(err).value;
    expect(redactedErr.message).not.toContain(TEST_VISA_PAN);
    expect(redactedErr.message).toContain('[REDACTED]');
  });

  it('respects category filters and allowKeys', () => {
    const input = { dob: '1990-01-01', cardNumber: TEST_VISA_PAN };
    const { value } = redactValue(input, {
      categories: ['pan'],
      allowKeys: ['cardNumber'],
    });
    expect(value.dob).toBe('1990-01-01');
    // Key allowed, though Luhn value rule still scrubs raw PAN text
    expect(value.cardNumber).toBe('[REDACTED]');
    expect(containsSensitiveData({ ok: true })).toBe(false);
    expect(containsSensitiveData(input)).toBe(true);
  });
});

describe('RedactingTelemetryProvider', () => {
  it('scrubs span names, attributes, setAttribute, and setError messages', async () => {
    const spans: Array<{
      name: string;
      initialAttrs?: Record<string, string | number | boolean>;
      attrs: Record<string, string | number | boolean>;
      error?: string;
      ended: boolean;
    }> = [];

    const inner: TelemetryProvider = {
      startSpan(name, attributes) {
        const record: {
          name: string;
          initialAttrs?: Record<string, string | number | boolean>;
          attrs: Record<string, string | number | boolean>;
          error?: string;
          ended: boolean;
        } = { name, initialAttrs: attributes, attrs: {}, ended: false };
        spans.push(record);
        const span: TelemetrySpan = {
          setAttribute(key, value) {
            record.attrs[key] = value;
          },
          setOk() {},
          setError(msg) {
            record.error = msg;
          },
          end() {
            record.ended = true;
          },
        };
        return span;
      },
    };

    const provider = createRedactingTelemetryProvider(inner);
    await expect(
      traceAgentExecution(
        provider,
        `pay passport=AB123456`,
        {
          passportNumber: 'AB123456',
          route: 'JFK-LAX',
          'card.pan': TEST_VISA_PAN,
        },
        async () => {
          const span = provider.startSpan('nested');
          span.setAttribute('dob', '1985-07-04');
          span.setAttribute('traveler.passport_number', 'ZX112233');
          span.setAttribute('note', `holder ktn=KTN998877`);
          span.end();
          throw new Error(`declined card ${TEST_VISA_PAN}`);
        },
      ),
    ).rejects.toThrow();

    const root = spans[0]!;
    const nested = spans[1]!;
    expect(root.name).not.toContain('AB123456');
    expect(root.initialAttrs?.['passportNumber']).toBe('[REDACTED]');
    expect(root.initialAttrs?.['route']).toBe('JFK-LAX');
    expect(root.initialAttrs?.['card.pan']).toBe('[REDACTED]');
    expect(root.error).not.toContain(TEST_VISA_PAN);
    expect(root.ended).toBe(true);
    expect(nested.attrs['dob']).toBe('[REDACTED]');
    expect(nested.attrs['traveler.passport_number']).toBe('[REDACTED]');
    expect(nested.attrs['note']).not.toContain('KTN998877');
    expect(nested.ended).toBe(true);
  });
});

describe('HookRegistry redaction middleware & LLM context redaction', () => {
  it('scrubs context snapshot passed to onSanitizedContext and blocks raw PAN on beforeToolCall', async () => {
    const snapshots: Array<{ event: string; sanitized: unknown; count: number }> = [];
    const registry = new HookRegistry();
    const unregister = registerRedactionHooks(registry, {
      blockCategoriesOnToolCall: ['pan'],
      onSanitizedContext(event, sanitized, report) {
        snapshots.push({ event, sanitized, count: report.redactedCount });
      },
    });

    const blockResult = await registry.execute('beforeToolCall', {
      state: {
        phase: 'tool_call',
        iteration: 1,
        messages: [{ role: 'user', content: 'Book JFK to LAX, passport=ZX9988776' }],
      },
      toolCall: {
        id: 'tc-1',
        name: 'charge_card',
        input: { cardNumber: TEST_VISA_PAN, amount: 450 },
      },
    });

    expect(blockResult).toEqual({
      block: true,
      reason: "Sensitive data detected in tool call 'charge_card' (pan)",
    });
    expect(snapshots).toHaveLength(1);
    const snap = snapshots[0]!.sanitized as {
      state: { messages: LoopMessage[] };
      toolCall: { input: { cardNumber: string; amount: number } };
    };
    expect(snap.state.messages[0]!.content).not.toContain('ZX9988776');
    expect(snap.toolCall.input.cardNumber).toBe('[REDACTED]');
    expect(snap.toolCall.input.amount).toBe(450);

    // Non-blocking event still emits redacted copy
    const okHandler = createRedactionHook('afterToolCall');
    expect(
      okHandler({
        state: { phase: 'tool_result', iteration: 1, messages: [] },
        toolResult: { toolCallId: 'tc-1', output: { dob: '1991-01-01' }, isError: false },
      }),
    ).toBeUndefined();

    unregister();
    expect(registry.count('beforeToolCall')).toBe(0);
  });

  it('redactMessages and wrapModelCallWithRedaction scrub outbound LLM messages', async () => {
    const messages: LoopMessage[] = [
      { role: 'user', content: `My DOB is dob=1992-03-04 and card ${TEST_MC_PAN}` },
      {
        role: 'tool_result',
        content: '',
        toolResults: [
          {
            toolCallId: 't1',
            output: { passport_number: 'N9876543', route: 'SFO-LHR' },
            isError: false,
          },
        ],
      },
    ];

    const { value, report } = redactMessages(messages);
    expect(report.redactedCount).toBe(3);
    expect(value[0]!.content).not.toContain('1992-03-04');
    expect(value[0]!.content).not.toContain(TEST_MC_PAN);
    expect(value[1]!.toolResults![0]!.output).toEqual({
      passport_number: '[REDACTED]',
      route: 'SFO-LHR',
    });

    const innerModel = vi.fn(async (msgs: readonly LoopMessage[]): Promise<LoopMessage> => ({
      role: 'assistant',
      content: `saw ${msgs.length}`,
    }));
    const onRedacted = vi.fn();
    const wrapped = wrapModelCallWithRedaction(innerModel, { onRedacted });
    await wrapped(messages);

    expect(onRedacted).toHaveBeenCalledTimes(1);
    const sent = innerModel.mock.calls[0]![0];
    expect(sent[0]!.content).not.toContain(TEST_MC_PAN);
  });
});
