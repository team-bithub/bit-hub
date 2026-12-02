import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/error';
import { adminUsersRouter } from './routes/adminUsers';
import { authRouter } from './routes/auth';
import { threadsRouter } from './routes/threads';
import { defaultAiImageChecker, type AiImageChecker } from './services/aiImageCheck';
import { gridFsIdCardStore, type IdCardStore } from './services/idCardStore';

// External services Part A uses; tests pass fakes.
export interface AppDeps {
  aiChecker: AiImageChecker;
  idCards: IdCardStore;
}

export function createApp(deps: Partial<AppDeps> = {}) {
  const { aiChecker = defaultAiImageChecker(), idCards = gridFsIdCardStore() } = deps;
  const app = express();

  // Behind Render's proxy, so rate limiting sees the real client IP.
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRouter({ aiChecker, idCards }));
  app.use('/api/admin', adminUsersRouter({ idCards }));
  app.use('/api/threads', threadsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
