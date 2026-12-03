import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import type { AppConfig } from './config/env.js';
import type { AiImageChecker } from './services/aiImageCheck.js';
import type { IdCardStore } from './services/idCardStore.js';
import { authRouter } from './routes/auth.js';
import { adminUsersRouter } from './routes/admin.js';
import { threadsRouter } from './routes/threads.js';
import { votesRouter } from './routes/votes.js';
import { eventsRouter } from './routes/events.js';
import { adminContentRouter, sponsorRouter } from './routes/adminContent.js';
import { profileRouter } from './routes/profile.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

/** Everything the app needs from outside, so tests can swap in fakes. */
export interface AppDeps {
  config: AppConfig;
  aiChecker: AiImageChecker;
  idCards: IdCardStore;
  /** Profile pictures; same interface as the ID card store, its own bucket. */
  avatars: IdCardStore;
}

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Vercel's proxy, so rate limiting sees the real client IP
  app.use(helmet());
  app.use(cors({ origin: deps.config.clientOrigin }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api/auth', authRouter(deps));
  // Part B's admin tabs (events, sponsor) first; it only claims /events and /sponsor.
  app.use('/api/admin', adminContentRouter(deps));
  app.use('/api/admin', adminUsersRouter(deps));
  app.use('/api/threads', threadsRouter(deps));
  app.use('/api/votes', votesRouter(deps));
  app.use('/api/events', eventsRouter(deps));
  app.use('/api/sponsor', sponsorRouter());
  app.use('/api', profileRouter(deps));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
