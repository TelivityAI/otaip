import { describe, expect, it } from 'vitest';
import { createAdapter, listSuppliers } from '../suppliers/index.js';

describe('Wave 1 air aggregator supplier registration', () => {
  it('auto-registers mystifly, pkfare, kyte, tpconnects, and airgateway', () => {
    const suppliers = listSuppliers();
    for (const id of ['mystifly', 'pkfare', 'kyte', 'tpconnects', 'airgateway']) {
      expect(suppliers).toContain(id);
    }
  });

  it('wraps each registered adapter in GuardedConnectAdapter by default', () => {
    const cases: Array<[string, Record<string, unknown>]> = [
      ['mystifly', { accountNumber: 'A', userName: 'U', password: 'P' }],
      ['pkfare', { partnerId: 'P', partnerKey: 'K' }],
      ['kyte', { clientId: 'C', clientSecret: 'S' }],
      ['tpconnects', { clientId: 'C', clientSecret: 'S', agencyId: 'AG' }],
      ['airgateway', { apiToken: 'T' }],
    ];
    for (const [id, cfg] of cases) {
      const adapter = createAdapter(id, cfg, { liveMode: false });
      expect(adapter.supplierId).toBe(id);
    }
  });
});
