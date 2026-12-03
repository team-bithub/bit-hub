/**
 * Builds docs/postman/BIT-HUB.postman_collection.json from the request list below, and with
 * --run checks every request in order against a running API (default http://localhost:4000/api,
 * e.g. `npm run dev:server`, which has the demo accounts).
 *
 *   node docs/postman/build.mjs          write the collection
 *   node docs/postman/build.mjs --run    write it, then run it against the local API
 *
 * Edit the list here, not the JSON, so the collection and the check never drift apart.
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), 'BIT-HUB.postman_collection.json');

const variables = {
  baseUrl: 'http://localhost:4000/api',
  adminEmail: 'admin@bit-bangalore.edu.in',
  studentEmail: '1bi24is901@bit-bangalore.edu.in',
  demoPassword: 'Password123',
  adminToken: '',
  studentToken: '',
  pendingUserId: '',
  studentUserId: '',
  threadId: '',
  answerId: '',
  spareThreadId: '',
  eventId: '',
  opensAt: '',
  closesAt: '',
};

/**
 * One request. `as`: whose token to send. `expect`: status code the check requires.
 * `save`: { variable: 'path.in.response' } copied after the request (Postman test script too).
 */
const folders = [
  {
    name: 'Health',
    items: [{ name: 'Health check', method: 'GET', path: '/health', expect: 200 }],
  },
  {
    name: 'Auth',
    description:
      'Sign in as the demo admin and student (created by `npm run dev:server`). The tokens are saved to collection variables and used by every later request.',
    items: [
      {
        name: 'Sign in as admin',
        method: 'POST',
        path: '/auth/login',
        body: { email: '{{adminEmail}}', password: '{{demoPassword}}' },
        expect: 200,
        save: { adminToken: 'token' },
      },
      {
        name: 'Sign in as student',
        method: 'POST',
        path: '/auth/login',
        body: { email: '{{studentEmail}}', password: '{{demoPassword}}' },
        expect: 200,
        save: { studentToken: 'token', studentUserId: 'user.id' },
      },
      { name: 'Me', method: 'GET', path: '/auth/me', as: 'student', expect: 200 },
    ],
  },
  {
    name: 'Boards',
    items: [
      { name: 'List threads', method: 'GET', path: '/threads?page=1', as: 'student', expect: 200 },
      {
        name: 'Search threads',
        method: 'GET',
        path: '/threads?q=hostel&tag=students',
        as: 'student',
        expect: 200,
      },
      {
        name: 'Ask a question',
        method: 'POST',
        path: '/threads',
        as: 'student',
        body: {
          title: 'How do I apply for the college hostel?',
          body: 'First year here. Where is the hostel form, and what is the deadline?',
          tag: 'students',
        },
        expect: 201,
        save: { threadId: 'id' },
      },
      {
        name: 'Get a thread with its answers',
        method: 'GET',
        path: '/threads/{{threadId}}',
        as: 'student',
        expect: 200,
      },
      {
        name: 'Answer',
        method: 'POST',
        path: '/threads/{{threadId}}/answers',
        as: 'admin',
        body: { body: 'The hostel office near Gate 2 has the form. Deadline is the 15th.' },
        expect: 201,
        save: { answerId: 'id' },
      },
    ],
  },
  {
    name: 'Votes',
    items: [
      {
        name: 'Upvote a thread',
        method: 'POST',
        path: '/votes',
        as: 'admin',
        body: { targetType: 'thread', targetId: '{{threadId}}', value: 1 },
        expect: 200,
      },
      {
        name: 'Downvote an answer',
        method: 'POST',
        path: '/votes',
        as: 'student',
        body: { targetType: 'answer', targetId: '{{answerId}}', value: -1 },
        expect: 200,
      },
      {
        name: 'Remove a vote (value 0)',
        method: 'POST',
        path: '/votes',
        as: 'student',
        body: { targetType: 'answer', targetId: '{{answerId}}', value: 0 },
        expect: 200,
      },
      {
        name: 'Voting on your own post is refused (403)',
        method: 'POST',
        path: '/votes',
        as: 'student',
        body: { targetType: 'thread', targetId: '{{threadId}}', value: 1 },
        expect: 403,
      },
    ],
  },
  {
    name: 'Deleting posts',
    description:
      'Admins delete anything. Authors delete their own answers any time, and their own question only while it has no answers.',
    items: [
      {
        name: "Author can't delete an answered question (409)",
        method: 'DELETE',
        path: '/threads/{{threadId}}',
        as: 'student',
        expect: 409,
      },
      {
        name: 'Ask a question to delete',
        method: 'POST',
        path: '/threads',
        as: 'student',
        body: {
          title: 'Is the canteen open on Sundays?',
          body: 'Asking for the weekend lab sessions next month.',
        },
        expect: 201,
        save: { spareThreadId: 'id' },
      },
      {
        name: 'Author deletes their unanswered question',
        method: 'DELETE',
        path: '/threads/{{spareThreadId}}',
        as: 'student',
        expect: 204,
      },
      {
        name: 'Admin deletes an answer',
        method: 'DELETE',
        path: '/threads/{{threadId}}/answers/{{answerId}}',
        as: 'admin',
        expect: 204,
      },
    ],
  },
  {
    name: 'Events',
    description:
      'Create event sets its registration window from one hour ago to a week from now (pre-request script), so it is open.',
    items: [
      {
        name: 'Create event (admin)',
        method: 'POST',
        path: '/events',
        as: 'admin',
        prerequest: 'window',
        body: {
          title: 'Hackathon 2026',
          description: '24-hour hackathon in the ISE block. Teams of up to four.',
          startDate: '{{opensAt}}',
          endDate: '{{closesAt}}',
        },
        expect: 201,
        save: { eventId: 'id' },
      },
      { name: 'List events', method: 'GET', path: '/events', as: 'student', expect: 200 },
      {
        name: 'Past events, page 2',
        method: 'GET',
        path: '/events?status=closed&page=2',
        as: 'admin',
        expect: 200,
      },
      {
        name: 'Get one event',
        method: 'GET',
        path: '/events/{{eventId}}',
        as: 'student',
        expect: 200,
      },
      {
        name: 'Register',
        method: 'POST',
        path: '/events/{{eventId}}/register',
        as: 'student',
        expect: 201,
      },
      {
        name: 'Registering twice is refused (409)',
        method: 'POST',
        path: '/events/{{eventId}}/register',
        as: 'student',
        expect: 409,
      },
      {
        name: 'Live stats (admin)',
        method: 'GET',
        path: '/admin/events/{{eventId}}/stats',
        as: 'admin',
        expect: 200,
      },
      {
        name: 'Cancel registration',
        method: 'DELETE',
        path: '/events/{{eventId}}/register',
        as: 'student',
        expect: 200,
      },
      {
        name: 'Delete event (admin)',
        method: 'DELETE',
        path: '/admin/events/{{eventId}}',
        as: 'admin',
        expect: 204,
      },
    ],
  },
  {
    name: 'Sponsored strip',
    items: [
      {
        name: 'Set the strip (admin)',
        method: 'PUT',
        path: '/admin/sponsor',
        as: 'admin',
        body: {
          text: 'IEEE BIT presents Hackathon 2026: register on the Events page',
          link: 'https://example.com',
          active: true,
        },
        expect: 200,
      },
      { name: 'Read the strip (public)', method: 'GET', path: '/sponsor', expect: 200 },
      {
        name: 'Read the strip (admin)',
        method: 'GET',
        path: '/admin/sponsor',
        as: 'admin',
        expect: 200,
      },
    ],
  },
  {
    name: 'Admin: members',
    items: [
      {
        name: 'Pending sign-ups',
        method: 'GET',
        path: '/admin/users?status=pending',
        as: 'admin',
        expect: 200,
        save: { pendingUserId: 'items.0.id' },
      },
      {
        name: 'Real details (PII)',
        method: 'GET',
        path: '/admin/users/{{pendingUserId}}/pii',
        as: 'admin',
        expect: 200,
      },
      {
        name: 'ID card image',
        method: 'GET',
        path: '/admin/users/{{pendingUserId}}/id-card',
        as: 'admin',
        // Demo accounts have no ID card on file; a real sign-up returns the image (200).
        expect: 404,
      },
      {
        name: 'Approve',
        method: 'POST',
        path: '/admin/users/{{pendingUserId}}/approve',
        as: 'admin',
        body: {},
        expect: 200,
      },
      {
        name: 'Search members',
        method: 'GET',
        path: '/admin/users?q=student&page=1&limit=20',
        as: 'admin',
        expect: 200,
      },
      {
        name: 'Extend a restriction by 1 day',
        method: 'POST',
        path: '/admin/users/{{studentUserId}}/restriction',
        as: 'admin',
        body: { action: 'extend', days: 1 },
        expect: 200,
      },
      {
        name: 'Lift a restriction',
        method: 'POST',
        path: '/admin/users/{{studentUserId}}/restriction',
        as: 'admin',
        body: { action: 'lift' },
        expect: 200,
      },
      {
        name: 'Blocked-post log',
        method: 'GET',
        path: '/admin/warnings',
        as: 'admin',
        expect: 200,
      },
    ],
  },
  {
    name: 'Not in a collection run',
    description:
      'Requests that change data the run depends on, or need a file. Send them one at a time.',
    skipRun: true,
    items: [
      {
        name: 'Sign up (multipart, with ID card)',
        method: 'POST',
        path: '/auth/register',
        form: {
          role: 'student',
          realName: 'Asha Rao',
          usn: '1BI24IS077',
          phone: '9876543210',
          email: '1bi24is077@bit-bangalore.edu.in',
          displayName: 'asha_r',
          password: 'Secret123',
        },
        file: 'idCard',
        expect: 201,
      },
      {
        name: 'Reject a sign-up',
        method: 'POST',
        path: '/admin/users/{{pendingUserId}}/reject',
        as: 'admin',
        body: { reason: 'ID card photo is unreadable' },
        expect: 200,
      },
      {
        name: 'Change a role',
        method: 'POST',
        path: '/admin/users/{{pendingUserId}}/role',
        as: 'admin',
        body: { role: 'alumni' },
        expect: 200,
      },
      {
        name: 'Profanity is blocked (422, starts a 1-minute timeout)',
        method: 'POST',
        path: '/threads/{{threadId}}/answers',
        as: 'student',
        body: { body: 'this hostel is shit honestly' },
        expect: 422,
      },
    ],
  },
];

// ---------------------------------------------------------------------------------------------

const tokenVar = { admin: 'adminToken', student: 'studentToken' };

function testScript(req) {
  const lines = [
    `pm.test('status is ${req.expect}', () => pm.response.to.have.status(${req.expect}));`,
  ];
  if (req.save) {
    lines.push('const json = pm.response.json();');
    for (const [variable, path] of Object.entries(req.save)) {
      const access = path
        .split('.')
        .map((p) => (/^\d+$/.test(p) ? `[${p}]` : `?.${p}`))
        .join('')
        .replace(/^\?\./, '');
      lines.push(`pm.collectionVariables.set('${variable}', json.${access});`);
    }
  }
  return lines;
}

const WINDOW_SCRIPT = [
  'const hour = 60 * 60 * 1000;',
  "pm.collectionVariables.set('opensAt', new Date(Date.now() - hour).toISOString());",
  "pm.collectionVariables.set('closesAt', new Date(Date.now() + 7 * 24 * hour).toISOString());",
];

function toPostman(req) {
  const [pathPart, query = ''] = req.path.split('?');
  const item = {
    name: req.name,
    event: [{ listen: 'test', script: { type: 'text/javascript', exec: testScript(req) } }],
    request: {
      method: req.method,
      header: [],
      url: {
        raw: `{{baseUrl}}${req.path}`,
        host: ['{{baseUrl}}'],
        path: pathPart.split('/').filter(Boolean),
        ...(query && {
          query: query.split('&').map((kv) => {
            const [key, value = ''] = kv.split('=');
            return { key, value };
          }),
        }),
      },
    },
  };
  if (req.prerequest === 'window') {
    item.event.unshift({
      listen: 'prerequest',
      script: { type: 'text/javascript', exec: WINDOW_SCRIPT },
    });
  }
  if (req.as) {
    item.request.auth = {
      type: 'bearer',
      bearer: [{ key: 'token', value: `{{${tokenVar[req.as]}}}`, type: 'string' }],
    };
  } else {
    item.request.auth = { type: 'noauth' };
  }
  if (req.body) {
    item.request.header.push({ key: 'Content-Type', value: 'application/json' });
    item.request.body = {
      mode: 'raw',
      raw: JSON.stringify(req.body, null, 2),
      options: { raw: { language: 'json' } },
    };
  }
  if (req.form) {
    item.request.body = {
      mode: 'formdata',
      formdata: [
        ...Object.entries(req.form).map(([key, value]) => ({ key, value, type: 'text' })),
        {
          key: req.file,
          type: 'file',
          src: [],
          description: 'Pick a JPEG, PNG or WebP photo of the ID card (max 4 MB).',
        },
      ],
    };
  }
  return item;
}

const collection = {
  info: {
    name: 'BIT HUB API',
    description:
      'Every BIT HUB endpoint, in an order that works as a collection run against `npm run dev:server` (in-memory database with demo accounts). For a deployed API, change `baseUrl` and the sign-in variables. Generated by docs/postman/build.mjs.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: Object.entries(variables).map(([key, value]) => ({ key, value })),
  item: folders.map((f) => ({
    name: f.name,
    ...(f.description && { description: f.description }),
    item: f.items.map(toPostman),
  })),
};

writeFileSync(OUT, JSON.stringify(collection, null, 2) + '\n');
console.log(`Wrote ${OUT}`);

// --- --run: send every request (except the "not in a run" folder) to a live API ----------------

if (process.argv.includes('--run')) {
  const vars = { ...variables, baseUrl: process.env.BASE_URL ?? variables.baseUrl };
  const fill = (v) =>
    typeof v === 'string'
      ? v.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '')
      : JSON.parse(fill(JSON.stringify(v)));
  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

  let failed = 0;
  for (const folder of folders.filter((f) => !f.skipRun)) {
    for (const req of folder.items) {
      if (req.prerequest === 'window') {
        vars.opensAt = new Date(Date.now() - 3_600_000).toISOString();
        vars.closesAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      }
      const headers = {};
      if (req.as) headers.authorization = `Bearer ${vars[tokenVar[req.as]]}`;
      if (req.body) headers['content-type'] = 'application/json';
      const res = await fetch(vars.baseUrl + fill(req.path), {
        method: req.method,
        headers,
        body: req.body ? JSON.stringify(fill(req.body)) : undefined,
      });
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        /* not JSON (e.g. an image) */
      }
      for (const [variable, path] of Object.entries(req.save ?? {}))
        vars[variable] = get(json, path);
      const ok = res.status === req.expect;
      if (!ok) failed += 1;
      console.log(
        `${ok ? 'ok  ' : 'FAIL'} ${res.status} ${req.method.padEnd(6)} ${folder.name} > ${req.name}` +
          (ok ? '' : `  (expected ${req.expect}) ${text.slice(0, 160)}`),
      );
    }
  }
  console.log(failed ? `${failed} failed` : 'All requests passed.');
  process.exit(failed ? 1 : 0);
}
