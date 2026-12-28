import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@otaip/core': resolve(__dirname, 'packages/core/src/index.ts'),
      '@otaip/agents-reference': resolve(__dirname, 'packages/agents/reference/src/index.ts'),
      '@otaip/agents-search': resolve(__dirname, 'packages/agents/search/src/index.ts'),
      '@otaip/agents-pricing': resolve(__dirname, 'packages/agents/pricing/src/index.ts'),
      '@otaip/agents-booking': resolve(__dirname, 'packages/agents/booking/src/index.ts'),
      '@otaip/agents-ticketing': resolve(__dirname, 'packages/agents/ticketing/src/index.ts'),
      '@otaip/agents-exchange': resolve(__dirname, 'packages/agents/exchange/src/index.ts'),
      '@otaip/agents-settlement': resolve(__dirname, 'packages/agents/settlement/src/index.ts'),
      '@otaip/agents-reconciliation': resolve(__dirname, 'packages/agents/reconciliation/src/index.ts'),
      '@otaip/agents-lodging': resolve(__dirname, 'packages/agents/lodging/src/index.ts'),
      '@otaip/agents-tmc': resolve(__dirname, 'packages/agents-tmc/src/index.ts'),
      '@otaip/agents-platform': resolve(__dirname, 'packages/agents-platform/src/index.ts'),
      '@otaip/connect/tck': resolve(__dirname, 'packages/connect/src/tck/index.ts'),
      '@otaip/connect': resolve(__dirname, 'packages/connect/src/index.ts'),
      '@otaip/adapter-duffel': resolve(__dirname, 'packages/adapters/duffel/src/index.ts'),
      '@otaip/adapter-hotelbeds': resolve(__dirname, 'packages/adapters/hotelbeds/src/index.ts'),
      '@otaip/adapter-expedia-rapid': resolve(__dirname, 'packages/adapters/expedia-rapid/src/index.ts'),
      '@otaip/adapter-booking-demand': resolve(__dirname, 'packages/adapters/booking-demand/src/index.ts'),
      '@otaip/adapter-ratehawk': resolve(__dirname, 'packages/adapters/ratehawk/src/index.ts'),
      '@otaip/adapter-opera-cloud': resolve(__dirname, 'packages/adapters/opera-cloud/src/index.ts'),
      '@otaip/adapter-cloudbeds': resolve(__dirname, 'packages/adapters/cloudbeds/src/index.ts'),
      '@otaip/adapter-nuitee-liteapi': resolve(__dirname, 'packages/adapters/nuitee-liteapi/src/index.ts'),
      '@otaip/adapter-channex': resolve(__dirname, 'packages/adapters/channex/src/index.ts'),
      '@otaip/persistence-postgres': resolve(__dirname, 'packages/persistence-postgres/src/index.ts'),
      '@otaip/persistence-redis': resolve(__dirname, 'packages/persistence-redis/src/index.ts'),
      '@otaip/aidm-xml': resolve(__dirname, 'packages/aidm-xml/src/index.ts'),
      '@otaip/evals': resolve(__dirname, 'packages/evals/src/index.ts'),
      '@otaip/ota-example': resolve(__dirname, 'examples/ota/src/server.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['packages/*/src/**/__tests__/**/*.test.ts', 'packages/agents/*/src/**/__tests__/**/*.test.ts', 'packages/adapters/*/src/**/__tests__/**/*.test.ts', 'examples/*/src/**/__tests__/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['packages/*/src/**/*.ts', 'packages/agents/*/src/**/*.ts', 'packages/adapters/*/src/**/*.ts'],
      exclude: ['**/__tests__/**', '**/index.ts'],
    },
    testTimeout: 10000,
  },
});
