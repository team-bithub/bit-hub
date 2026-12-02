import { z } from 'zod';
import { DEFAULT_STUDENT_EMAIL_DOMAIN } from '@bithub/shared';

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, { message: 'must be a bare domain like example.edu.in' });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z.string().min(1),
    JWT_SECRET: z.string().min(32, { message: 'JWT_SECRET must be at least 32 characters' }),
    JWT_EXPIRES_IN: z.string().default('7d'),
    CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
    STUDENT_EMAIL_DOMAIN: domain.default(DEFAULT_STUDENT_EMAIL_DOMAIN),
    STAFF_EMAIL_DOMAIN: domain,
    AI_CHECK_PROVIDER: z.enum(['mock', 'sightengine']).default('mock'),
    MOCK_AI_SCORE: z.coerce.number().min(0).max(100).default(0),
    SIGHTENGINE_API_USER: z.string().optional(),
    SIGHTENGINE_API_SECRET: z.string().optional(),
  })
  .superRefine((env, ctx) => {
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
  clientOrigin: string;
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
    clientOrigin: env.CLIENT_ORIGIN,
    studentEmailDomain: env.STUDENT_EMAIL_DOMAIN,
    staffEmailDomain: env.STAFF_EMAIL_DOMAIN,
    rateLimit: env.NODE_ENV !== 'test',
  };
}
