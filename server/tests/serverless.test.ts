import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest';

/** Settings as they would be in Vercel's project settings (fake keys: no real call is made). */
function productionEnv(uri: string) {
  return {
    MONGODB_URI: uri,
    JWT_SECRET: 'a-test-jwt-secret-that-is-longer-than-32-characters',
    AI_CHECK_PROVIDER: 'sightengine',
    SIGHTENGINE_API_USER: '123',
    SIGHTENGINE_API_SECRET: 'fake-secret',
  };
}

/** A fresh copy of the module each time, like a cold Vercel instance. */
async function coldHandler() {
  vi.resetModules();
  // Mongoose itself is not reloaded, so forget the models the previous copy registered.
  for (const name of mongoose.modelNames()) mongoose.deleteModel(name);
  const mod = await import('../src/serverless.js');
  return createServer((req, res) => void mod.default(req, res));
}

describe('Vercel serverless handler', () => {
  const dbUri = () => {
    const url = new URL(inject('mongoUri'));
    url.pathname = `/serverless_${randomUUID().slice(0, 8)}`;
    return url.toString();
  };

  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // NODE_ENV is "test" under Vitest; clear it so the handler applies its production default.
    vi.stubEnv('NODE_ENV', undefined as unknown as string);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase().catch(() => {});
      await mongoose.disconnect();
    }
  });
  afterAll(() => vi.resetModules());

  it('connects on the first request, serves the API and reuses the connection', async () => {
    for (const [k, v] of Object.entries(productionEnv(dbUri()))) vi.stubEnv(k, v);
    const server = await coldHandler();

    const health = await request(server).get('/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ ok: true });
    expect(mongoose.connection.readyState).toBe(1);

    const connect = vi.spyOn(mongoose, 'connect');
    const events = await request(server).get('/api/events');
    expect(events.status).toBe(401); // the real app answered (sign-in required)
    expect(connect).not.toHaveBeenCalled();

    const missing = await request(server).get('/api/nope');
    expect(missing.status).toBe(404);
  });

  it('applies production rules by default and allows no cross-origin browser calls', async () => {
    for (const [k, v] of Object.entries(productionEnv(dbUri()))) vi.stubEnv(k, v);
    const server = await coldHandler();
    const res = await request(server).get('/api/health').set('Origin', 'https://evil.example');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('answers 503 without leaking settings when misconfigured, then recovers once fixed', async () => {
    const env = productionEnv(dbUri());
    for (const [k, v] of Object.entries({ ...env, AI_CHECK_PROVIDER: 'mock' })) vi.stubEnv(k, v);
    const server = await coldHandler();

    const bad = await request(server).get('/api/health');
    expect(bad.status).toBe(503);
    expect(bad.body.error.code).toBe('INTERNAL');
    expect(JSON.stringify(bad.body)).not.toContain(env.MONGODB_URI);
    expect(console.error).toHaveBeenCalledWith(
      '[serverless] startup failed:',
      expect.stringContaining('AI_CHECK_PROVIDER'),
    );

    // Same warm instance: once the setting is fixed, the next request starts up properly.
    vi.stubEnv('AI_CHECK_PROVIDER', 'sightengine');
    const good = await request(server).get('/api/health');
    expect(good.status).toBe(200);
  });

  it('refuses to start without MONGODB_URI (no in-memory fallback)', async () => {
    const env: Record<string, string> = productionEnv('x');
    delete env.MONGODB_URI;
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    vi.stubEnv('MONGODB_URI', undefined as unknown as string);
    const server = await coldHandler();
    const res = await request(server).get('/api/health');
    expect(res.status).toBe(503);
    expect(mongoose.connection.readyState).toBe(0);
  });
});
