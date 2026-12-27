import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'tck/index': 'src/tck/index.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
});
