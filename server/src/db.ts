import mongoose from 'mongoose';
import { env, isProduction } from './config/env';

let memoryServer: { stop: () => Promise<boolean> } | undefined;

// Connects to MONGODB_URI. In development without a URI, starts a throwaway in-memory MongoDB
// so the server runs before anyone has set up Atlas. Data is lost when the server stops.
// Returns true when it fell back to the in-memory database.
export async function connectDb(): Promise<boolean> {
  let uri = env.MONGODB_URI;
  if (!uri) {
    if (isProduction) throw new Error('MONGODB_URI is required in production');
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const server = await MongoMemoryServer.create();
    memoryServer = server;
    uri = server.getUri();
    console.warn('MONGODB_URI not set: using an in-memory database (data is not saved).');
  }
  await mongoose.connect(uri);
  return memoryServer !== undefined;
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
  await memoryServer?.stop();
}
