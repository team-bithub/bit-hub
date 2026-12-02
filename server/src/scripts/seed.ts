// npm run seed: creates (or resets) the demo accounts in the database at MONGODB_URI.
// The in-memory development database is seeded automatically, so this is for Atlas.
import { connectDb, disconnectDb } from '../db';
import { printDemoUsers, seedDemoUsers } from '../services/demoUsers';

try {
  await connectDb();
  printDemoUsers(await seedDemoUsers());
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await disconnectDb();
}
