import { z } from 'zod';
import { DEFAULT_STUDENT_EMAIL_DOMAIN } from '@bithub/shared';

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, { message: 'must be a bare domain like example.edu.in' });

/** Used only when JWT_SECRET is unset outside production, so a fresh clone runs with no .env. */
export const DEV_JWT_SECRET = 'dev-only-jwt-secret-never-use-in-production-000000';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    // Optional outside production: without it the server starts an in-memory database.
    MONGODB_URI: z.string().trim().min(1).optional(),
    JWT_SECRET: z
      .string()
      .min(32, { message: 'JWT_SECRET must be at least 32 characters' })
      .default(DEV_JWT_SECRET),
    JWT_EXPIRES_IN: z.string().default('7d'),
    // Only needed when the client is served from another address than the API. On Vercel both
    // share one address, so production leaves it unset and cross-origin requests are refused.
    CLIENT_ORIGIN: z.string().trim().min(1).optional(),
    STUDENT_EMAIL_DOMAIN: domain.default(DEFAULT_STUDENT_EMAIL_DOMAIN),
    // BIT staff and students share a domain; the teacher rule also refuses USN addresses.
    STAFF_EMAIL_DOMAIN: domain.default(DEFAULT_STUDENT_EMAIL_DOMAIN),
    AI_CHECK_PROVIDER: z.enum(['mock', 'sightengine']).default('mock'),
    MOCK_AI_SCORE: z.coerce.number().min(0).max(100).default(0),
    SIGHTENGINE_API_USER: z.string().optional(),
    SIGHTENGINE_API_SECRET: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.MONGODB_URI) {
      ctx.addIssue({
        code: 'custom',
        path: ['MONGODB_URI'],
        message: 'MONGODB_URI is required in production',
      });
    }
    if (env.NODE_ENV === 'production' && env.JWT_SECRET === DEV_JWT_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_SECRET'],
        message: 'Set a real JWT_SECRET in production',
      });
    }
    if (env.NODE_ENV === 'production' && env.AI_CHECK_PROVIDER === 'mock') {
      ctx.addIssue({
        code: 'custom',
        path: ['AI_CHECK_PROVIDER'],
        message: 'The mock AI check cannot be used in production',
      });
    }
    if (
      env.AI_CHECK_PROVIDER === 'sightengine' &&
      (!env.SIGHTENGINE_API_USER || !env.SIGHTENGINE_API_SECRET)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['SIGHTENGINE_API_USER'],
        message: 'SIGHTENGINE_API_USER and SIGHTENGINE_API_SECRET are required',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Settings the Express app needs. Tests build this directly instead of reading process.env. */
export interface AppConfig {
  nodeEnv: Env['NODE_ENV'];
  jwtSecret: string;
  jwtExpiresIn: string;
  /** Origin allowed to call the API from a browser, or false to allow none (same-origin only). */
  clientOrigin: string | false;
  studentEmailDomain: string;
  staffEmailDomain: string;
  /** Turn off for tests. */
  rateLimit: boolean;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

export function toAppConfig(env: Env): AppConfig {
  return {
    nodeEnv: env.NODE_ENV,
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN,
    clientOrigin:
      env.CLIENT_ORIGIN ?? (env.NODE_ENV === 'production' ? false : 'http://localhost:5173'),
    studentEmailDomain: env.STUDENT_EMAIL_DOMAIN,
    staffEmailDomain: env.STAFF_EMAIL_DOMAIN,
    rateLimit: env.NODE_ENV !== 'test',
  };
}
