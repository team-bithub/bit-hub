import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error';
import { threadsRouter } from './routes/threads';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Part A mounts /api/auth and /api/admin/users here.
  app.use('/api/threads', threadsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
