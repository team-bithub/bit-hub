import { createApp } from './app';
import { env } from './config/env';
import { connectDb, disconnectDb } from './db';
import { printDemoUsers, seedDemoUsers } from './services/demoUsers';

const inMemory = await connectDb();
// A fresh in-memory database is empty; add demo accounts so someone can sign in and approve sign-ups.
if (inMemory) printDemoUsers(await seedDemoUsers());
const server = createApp().listen(env.PORT, () => {
  console.log(`BIT HUB API listening on http://localhost:${env.PORT}`);
});

async function shutdown() {
  server.close();
  await disconnectDb();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
