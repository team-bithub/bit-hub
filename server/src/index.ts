import { createApp } from './app.js';
import { DEV_JWT_SECRET, loadEnv, toAppConfig } from './config/env.js';
import { aiImageCheckerFromEnv } from './services/aiImageCheck.js';
import { connectDatabase } from './services/database.js';
import { printDemoUsers, seedDemoUsers } from './services/demoUsers.js';
import { gridFsIdCardStore } from './services/idCardStore.js';

async function main() {
  const env = loadEnv();
  const db = await connectDatabase(env);

  if (db.inMemory) {
    console.warn('MONGODB_URI not set: using an in-memory database (data is lost on restart).');
    // A fresh in-memory database is empty, so create accounts to sign in and approve with.
    const password = process.env.SEED_PASSWORD || 'Password123';
    printDemoUsers(await seedDemoUsers(env, password), password);
  } else {
    console.log('Connected to MongoDB');
  }
  if (env.JWT_SECRET === DEV_JWT_SECRET) {
    console.warn('JWT_SECRET not set: using the development secret.');
  }

  const app = createApp({
    config: toAppConfig(env),
    aiChecker: aiImageCheckerFromEnv(env),
    idCards: gridFsIdCardStore(),
    avatars: gridFsIdCardStore('avatars'),
  });
  const server = app.listen(env.PORT, () => {
    console.log(
      `BIT HUB API listening on http://localhost:${env.PORT} (AI check: ${env.AI_CHECK_PROVIDER})`,
    );
  });

  const shutdown = () => {
    server.close();
    void db.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
