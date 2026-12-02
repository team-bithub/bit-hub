import 'dotenv/config';
import { z } from 'zod';
import { DEFAULT_STUDENT_EMAIL_DOMAIN } from '@bithub/shared';

// Development and tests run without a .env file; production must set real values.
const DEV_JWT_SECRET = 'dev-only-jwt-secret-do-not-use-in-production-0000';

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, { message: 'must be a bare domain like example.edu.in' });

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
    MONGODB_URI: z.string().optional(),

    // --- Part A ---
    JWT_SECRET: z.string().min(32, { message: 'must be at least 32 characters' }).default(DEV_JWT_SECRET),
    JWT_EXPIRES_IN: z.string().default('7d'),
    STUDENT_EMAIL_DOMAIN: domain.default(DEFAULT_STUDENT_EMAIL_DOMAIN),
    // BIT staff use the same domain as students unless set otherwise.
    STAFF_EMAIL_DOMAIN: domain.default(DEFAULT_STUDENT_EMAIL_DOMAIN),
    AI_CHECK_PROVIDER: z.enum(['mock', 'sightengine']).default('mock'),
    MOCK_AI_SCORE: z.coerce.number().min(0).max(100).default(0),
    SIGHTENGINE_API_USER: z.string().optional(),
    SIGHTENGINE_API_SECRET: z.string().optional(),
  })
  .superRefine((e, ctx) => {
    if (e.NODE_ENV === 'production') {
      if (e.JWT_SECRET === DEV_JWT_SECRET) {
        ctx.addIssue({ code: 'custom', path: ['JWT_SECRET'], message: 'set a real secret in production' });
      }
      if (e.AI_CHECK_PROVIDER === 'mock') {
        ctx.addIssue({ code: 'custom', path: ['AI_CHECK_PROVIDER'], message: 'mock cannot be used in production' });
      }
    }
    if (e.AI_CHECK_PROVIDER === 'sightengine' && (!e.SIGHTENGINE_API_USER || !e.SIGHTENGINE_API_SECRET)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SIGHTENGINE_API_USER'],
        message: 'SIGHTENGINE_API_USER and SIGHTENGINE_API_SECRET are required',
      });
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', z.treeifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
