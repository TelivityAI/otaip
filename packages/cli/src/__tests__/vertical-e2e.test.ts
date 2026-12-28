import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoCommand, runVerticalsDemo, type VerticalsDemoResult } from '../commands/demo.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('verticals zero-key E2E (Activities 20.8 + Transfers 20.9 + Event Ticketing)', () => {
  it('runs search -> unapproved blocked -> cross-op blocked -> approved single-use -> replay blocked', async () => {
    const result = await runVerticalsDemo();

    expect(result.mode).toBe('zero-key-mock-verticals');
    expect(result.adapters).toEqual(['MockHotelbedsAdapter', 'MockTicketEvolutionAdapter']);
    expect(result.agents).toEqual(['ActivitySearchAgent (20.8)', 'TransferSearchAgent (20.9)']);
    expect(result.summary.unapproved_blocked).toBe(true);
    expect(result.summary.replay_blocked).toBe(true);
    expect(result.summary.cross_operation_blocked).toBe(true);
    expect(result.summary.blocked_steps).toBe(6);
    expect(result.summary.ok_steps).toBe(8);
    expect(result.summary.total_steps).toBe(14);
  });

  it('outputs clean JSON via demo --verticals --json', async () => {
    const lines: string[] = [];
    vi.spyOn(console, 'log').mockImplementation((...a) => void lines.push(a.join(' ')));
    await demoCommand.parseAsync(['--verticals', '--json'], { from: 'user' });
    const parsed = JSON.parse(lines.join('\n')) as VerticalsDemoResult;
    expect(parsed.mode).toBe('zero-key-mock-verticals');
    expect(parsed.summary.unapproved_blocked).toBe(true);
    expect(parsed.summary.cross_operation_blocked).toBe(true);
    expect(parsed.summary.replay_blocked).toBe(true);
  });
});
