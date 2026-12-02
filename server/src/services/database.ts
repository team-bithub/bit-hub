import mongoose from 'mongoose';
import type { Env } from '../config/env.js';

export interface DatabaseConnection {
  /** True when no MONGODB_URI was set and a throwaway in-memory database was started. */
  inMemory: boolean;
  close(): Promise<void>;
}

/**
 * Connects to MONGODB_URI. Outside production, with no URI set, starts an in-memory MongoDB
 * instead, so a fresh clone runs with no Atlas account (data is lost when the server stops).
 * The first in-memory start downloads a MongoDB binary (~780 MB), which is then cached.
 */
export async function connectDatabase(env: Env): Promise<DatabaseConnection> {
  if (env.MONGODB_URI) {
    await mongoose.connect(env.MONGODB_URI);
    return { inMemory: false, close: () => mongoose.disconnect() };
  }
  if (env.NODE_ENV === 'production') {
    throw new Error('MONGODB_URI is required in production');
  }
  // Dev dependency, loaded only here, so production installs never need it.
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  // Generous launch timeout: the default 10 s fails on a busy machine (same as tests/globalSetup.ts).
  const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  await mongoose.connect(server.getUri());
  return {
    inMemory: true,
    async close() {
      await mongoose.disconnect();
      await server.stop();
    },
  };
}
