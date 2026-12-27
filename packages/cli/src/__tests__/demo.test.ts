import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoCommand, runDemo, type DemoResult } from '../commands/demo.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('otaip demo (zero-key mock walkthrough)', () => {
  it('completes search -> price -> hallucination-blocked -> book -> ticket without API keys', async () => {
    const result = await runDemo();
    expect(result.mode).toBe('zero-key-mock');
    expect(result.adapters).toEqual(['MockDuffelAdapter', 'MockHotelbedsAdapter']);
    expect(result.summary.hallucinations_caught).toBe(3);
    expect(result.summary.replay_blocked).toBe(true);
    expect(result.summary.ok_steps).toBe(4);
    expect(result.summary.blocked_steps).toBe(4);

    const reasons = result.steps
      .filter((s) => s.status === 'blocked')
      .map((s) => s.reason);
    expect(reasons).toEqual([
      'cross_agent_inconsistent',
      'intent_lock',
      'action_class_blocked',
      'action_class_blocked',
    ]);
  });

  it('prints clean JSON output when invoked with --json', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => void lines.push(a.join(' ')));
    await demoCommand.parseAsync(['--json'], { from: 'user' });
    const parsed = JSON.parse(lines.join('\n')) as DemoResult;
    expect(parsed.mode).toBe('zero-key-mock');
    expect(parsed.steps).toHaveLength(8);
    expect(parsed.summary.replay_blocked).toBe(true);
  });

  it('prints readable walkthrough output without --json', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => void lines.push(a.join(' ')));
    await demoCommand.parseAsync([], { from: 'user' });
    const out = lines.join('\n');
    expect(out).toContain('OTAIP Zero-Key Demo');
    expect(out).toContain('BLOCKED');
    expect(out).toContain('MockDuffelAdapter');
    expect(out).toContain('MockHotelbedsAdapter');
    expect(out).toContain('No API keys used');
  });
});
