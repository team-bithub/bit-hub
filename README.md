# BIT HUB

Verified-only Q&A boards for BIT. See [PLAN.md](PLAN.md) for the architecture, requirements and work split.

## Layout
- `shared/`: types and constants used by both server and client (`@bithub/shared`)
- `server/`: Express + TypeScript + Mongoose API
- `client/`: React frontend (not started yet)

## Run the API
```bash
npm install
cp server/.env.example server/.env   # fill in MONGODB_URI, or leave it empty for an in-memory dev database
npm run dev                          # http://localhost:4000/api/health
npm test                             # Vitest + Supertest against an in-memory MongoDB
npm run seed                         # demo accounts in the MONGODB_URI database (Atlas)
npm run typecheck
```

## Signing in during development
With `MONGODB_URI` empty, the server starts an in-memory database and creates demo accounts
(printed in the server log; password `Password123`): `admin.demo@bit-bangalore.edu.in`, a student,
a teacher, an alumnus and one pending student. Against Atlas, run `npm run seed` once to create them.

`POST /api/auth/login` returns a JWT; send it as `Authorization: Bearer <token>`. In tests,
`makeUser()` in `server/test/helpers.ts` returns that header ready to use.

## Moderation and restrictions (Part A)
- `services/moderation.ts`: `containsProfanity(text)` and `recordOffence(userId, snippet)`, called by
  `services/moderatePost.ts`. 1st offence: 1-minute timeout; repeat: 1-day restriction; strikes reset
  after 30 days. The word list (English, Hindi, Kannada; crazy/mad/idiot allowed) is in `services/profanity.ts`.
- `checkRestriction` answers 403 with `details: { code: 'TIMEOUT' | 'RESTRICTED', until }`.
- Part A errors carry a machine-readable `details.code` (`AuthErrorCode` in `shared/src/auth.ts`).

## API so far
| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | |
| GET | `/api/threads?tag=&q=&page=` | Newest first; only tags the user's role may see |
| POST | `/api/threads` | `{ title, body, tag }` |
| GET | `/api/threads/:id` | Thread + answers (best first) + the user's own votes |
| POST | `/api/threads/:id/answers` | `{ body }` |
| POST | `/api/auth/register` | `multipart/form-data`: `role` (student/teacher/alumni), `realName`, `usn`, `phone`, `email`, `displayName`, `password`, file `idCard` (JPEG/PNG/WebP, max 5 MB). Creates a pending account |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }`; 403 while pending or after rejection |
| GET | `/api/auth/me` | The signed-in user (no PII), including any timeout/restriction |
| GET | `/api/admin/users?status=&role=&restricted=true&q=&page=` | Admin only, no PII |
| GET | `/api/admin/users/:id/pii` | Real name, USN, phone, e-mail |
| GET | `/api/admin/users/:id/id-card` | The ID card image |
| POST | `/api/admin/users/:id/approve` | `{ role? }` (e.g. grant the alumni badge) |
| POST | `/api/admin/users/:id/reject` | `{ reason? }`; also deletes the stored ID card |
| POST | `/api/admin/users/:id/role` | `{ role }` |
| POST | `/api/admin/users/:id/restriction` | `{ action: 'lift' }` or `{ action: 'extend', days }` |
| GET | `/api/admin/warnings?userId=&limit=` | Blocked-post log |
