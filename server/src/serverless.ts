import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express } from 'express';
import mongoose from 'mongoose';
import type { ApiError } from '@bithub/shared';
import { createApp } from './app.js';
import { loadEnv, toAppConfig } from './config/env.js';
import { aiImageCheckerFromEnv } from './services/aiImageCheck.js';
import { gridFsIdCardStore } from './services/idCardStore.js';

/**
 * Entry point for Vercel Functions (`api/index.mjs` re-exports it). Unlike `index.ts`, nothing
 * listens on a port: Vercel calls the handler once per request. A warm instance keeps the module,
 * so the app and its MongoDB connection are built on the first request and then reused.
 *
 * There is no in-memory database here: MONGODB_URI is required, whatever NODE_ENV says.
 */
let ready: Promise<Express> | undefined;

async function init(): Promise<Express> {
  // Production rules (real JWT secret, real AI check) unless NODE_ENV says otherwise.
  const env = loadEnv({ NODE_ENV: 'production', ...process.env });
  if (!env.MONGODB_URI) throw new Error('MONGODB_URI is required');
  if (mongoose.connection.readyState === 0) {
    // A small pool: each warm instance is one connection set, and Atlas M0 allows 500 in all.
    await mongoose.connect(env.MONGODB_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 10_000 });
  }
  return createApp({
    config: toAppConfig(env),
    aiChecker: aiImageCheckerFromEnv(env),
    idCards: gridFsIdCardStore(),
    avatars: gridFsIdCardStore('avatars'),
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  let app: Express;
  try {
    ready ??= init();
    app = await ready;
  } catch (err) {
    // Try again from scratch on the next request (e.g. Atlas was briefly unreachable).
    ready = undefined;
    // The message names missing settings only, never their values. It goes to Vercel's logs.
    console.error('[serverless] startup failed:', err instanceof Error ? err.message : err);
    const body: ApiError = {
      error: { code: 'INTERNAL', message: 'The server could not start. Please try again shortly.' },
    };
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(body));
    return;
  }
  app(req, res);
}
