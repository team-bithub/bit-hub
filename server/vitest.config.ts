import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // One shared in-memory MongoDB for the whole run; each file uses its own database.
    globalSetup: ['tests/globalSetup.ts'],
    // The first run downloads a MongoDB binary for mongodb-memory-server.
    hookTimeout: 180_000,
    testTimeout: 30_000,
  },
});
