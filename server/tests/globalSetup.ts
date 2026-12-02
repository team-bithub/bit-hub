import { MongoMemoryServer } from 'mongodb-memory-server';
import type { TestProject } from 'vitest/node';

/**
 * Starts ONE in-memory MongoDB for the whole test run; each test file gets its own database on
 * it (see useTestDb in helpers.ts).
 *
 * Previously every test file started its own mongod, all in parallel. On a slow or cold machine
 * (first launch, antivirus scanning the binary) that intermittently failed a whole file in
 * beforeAll: either a mongod missed mongodb-memory-server's default 10 s launch timeout, or two
 * worker processes picked the same "free" port. One startup, with a generous timeout, removes
 * both races.
 */
export default async function setup(project: TestProject) {
  const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  project.provide('mongoUri', server.getUri());
  return async () => {
    await server.stop();
  };
}

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
