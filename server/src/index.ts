import mongoose from 'mongoose';
import { createApp } from './app.js';
import { loadEnv, toAppConfig } from './config/env.js';
import { aiImageCheckerFromEnv } from './services/aiImageCheck.js';
import { gridFsIdCardStore } from './services/idCardStore.js';

async function main() {
  const env = loadEnv();
  await mongoose.connect(env.MONGODB_URI);
  console.log('Connected to MongoDB');

  const app = createApp({
    config: toAppConfig(env),
    aiChecker: aiImageCheckerFromEnv(env),
    idCards: gridFsIdCardStore(),
  });
  app.listen(env.PORT, () => {
    console.log(
      `BIT HUB API listening on http://localhost:${env.PORT} (AI check: ${env.AI_CHECK_PROVIDER})`,
    );
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
