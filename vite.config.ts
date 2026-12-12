import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relativa sökvägar: fungerar både på viktorvol.github.io/schnitzelrundan/ och på en egen domän.
  base: './',
  build: { chunkSizeWarningLimit: 800 },
  test: { include: ['src/**/*.test.ts'] },
});
