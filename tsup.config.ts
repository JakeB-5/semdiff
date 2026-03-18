import { defineConfig } from 'tsup';

export default defineConfig([
  {
    // CLI entry — gets the shebang banner
    entry: ['src/cli/main.ts'],
    format: ['esm'],
    target: 'node20',
    outDir: 'dist',
    clean: true,
    sourcemap: true,
    dts: false,
    banner: {
      js: '#!/usr/bin/env node',
    },
  },
  {
    // Library entry — no shebang
    entry: ['src/index.ts'],
    format: ['esm'],
    target: 'node20',
    outDir: 'dist',
    clean: false,
    sourcemap: true,
    dts: false,
  },
]);
