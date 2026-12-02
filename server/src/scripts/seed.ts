/**
 * Creates (or resets) the demo accounts in the database at MONGODB_URI: one per role, plus a
 * pending student for the approval queue. Refuses to run in production.
 *
 *   npm run seed            (from the repo root)
 *
 * Without MONGODB_URI there is nothing to seed: `npm run dev:server` starts an in-memory
 * database and creates these accounts itself.
 */
import { loadEnv } from '../config/env.js';
import { connectDatabase } from '../services/database.js';
import { printDemoUsers, seedDemoUsers } from '../services/demoUsers.js';

async function main() {
  const env = loadEnv();
  if (!env.MONGODB_URI) {
    console.log(
      'MONGODB_URI is not set. `npm run dev:server` uses an in-memory database and creates the demo accounts on start.',
    );
    return;
  }
  const password = process.env.SEED_PASSWORD || 'Password123';
  const db = await connectDatabase(env);
  try {
    printDemoUsers(await seedDemoUsers(env, password), password);
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
