/**
 * Creates the first admin (or promotes an existing account) in the database at MONGODB_URI.
 * Works against production: run it from your own computer with MONGODB_URI pointing at Atlas,
 * since the hosted API (a Vercel Function) has no shell.
 *
 *   npm run create-admin     (from the repo root)
 *
 * Details come from ADMIN_EMAIL, ADMIN_NAME, ADMIN_PHONE and ADMIN_DISPLAY_NAME (in server/.env or
 * the shell), or are asked for. The password is typed twice at a hidden prompt (re-asked if the
 * two differ), unless ADMIN_PASSWORD is set, so it never has to be written into a file.
 */
import { createInterface } from 'node:readline';
import { loadEnv } from '../config/env.js';
import { connectDatabase } from '../services/database.js';
import { adminAccountSchema, askNewPassword, upsertAdmin } from '../services/adminAccount.js';

function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Echo nothing while the password is typed.
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    }),
  );
}

const fromEnvOrAsk = async (name: string, question: string) =>
  process.env[name]?.trim() || (await ask(question));

async function main() {
  const env = loadEnv();
  if (!env.MONGODB_URI) {
    throw new Error(
      'Set MONGODB_URI (in server/.env) to the database to add the admin to. The in-memory dev database already has a demo admin.',
    );
  }

  const input = {
    email: await fromEnvOrAsk('ADMIN_EMAIL', 'Admin e-mail: '),
    realName: await fromEnvOrAsk('ADMIN_NAME', 'Real name: '),
    phone: await fromEnvOrAsk('ADMIN_PHONE', 'Phone (10 digits): '),
    displayName: await fromEnvOrAsk('ADMIN_DISPLAY_NAME', 'Display name: '),
    password:
      process.env.ADMIN_PASSWORD ||
      (await askNewPassword(
        (q) => ask(q, true),
        (m) => console.log(m),
      )),
  };
  const parsed = adminAccountSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n'));
  }

  const db = await connectDatabase(env);
  try {
    const { created } = await upsertAdmin(parsed.data);
    console.log(
      created
        ? `Created admin ${parsed.data.email}. Sign in with it to approve sign-ups.`
        : `${parsed.data.email} already existed: it is now an active admin with the new password.`,
    );
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
