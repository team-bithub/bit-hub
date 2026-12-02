import { createApp } from './app';
import { env } from './config/env';
import { connectDb, disconnectDb } from './db';

await connectDb();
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
