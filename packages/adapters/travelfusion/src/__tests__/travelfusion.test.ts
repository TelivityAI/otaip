import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AidmXmlError } from '@otaip/aidm-xml';
import { runAdapterTck, type VcrFixture } from '@otaip/connect';
import { describe, expect, it } from 'vitest';
import { TravelfusionAdapter, travelfusionCapabilities } from '../index.js';
import { parseStartRoutingXml } from '../mapper.js';

const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'vcr.json');
const TF_FIXTURE = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as VcrFixture;

const CONFIG = {
  environment: 'sandbox' as const,
  loginId: 'tf-login-placeholder',
  defaultCurrency: 'GBP',
};

describe('TravelfusionAdapter', () => {
  it('declares conservative aggregator capabilities without invented NDC level', () => {
    expect(travelfusionCapabilities.channelId).toBe('travelfusion');
    expect(travelfusionCapabilities.channelType).toBe('aggregator');
    expect(travelfusionCapabilities.supportsNdcLevel).toBeUndefined();
  });

  it('rejects XXE/DTD XML payloads via @otaip/aidm-xml safe parser', () => {
    const xxePayload =
      '<?xml version="1.0"?><!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><CommandList><StartRouting>&xxe;</StartRouting></CommandList>';
    expect(() => parseStartRoutingXml(xxePayload, 'GBP', { adults: 1 })).toThrow(AidmXmlError);
  });

  it('passes all 9 applicable OTAIP TCK checks (1 skipped: OrderOperations)', async () => {
    const report = await runAdapterTck({
      supplierId: 'travelfusion',
      createAdapter: (opts) => new TravelfusionAdapter(CONFIG, opts?.resilience),
      fixture: TF_FIXTURE,
      capabilities: travelfusionCapabilities,
      priceOfferId: 'TF-RTG-1:G1',
      bookingId: 'TF-BK-4001',
      mutationUrlPattern: /command=(StartBooking|CancelBooking)/,
      searchUrlPattern: /command=StartRouting/,
      supportsCancel: true,
    });

    expect(report.failed).toBe(0);
    expect(report.allPassed).toBe(true);
    expect(report.passed).toBe(9);
    expect(report.skipped).toBe(1);
  });
});
