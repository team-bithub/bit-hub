# BIT HUB

Verified-only Q&A platform for Bangalore Institute of Technology. See [PLAN.md](PLAN.md) for the architecture and work split.

## Layout

| Folder | What |
|---|---|
| `shared/` | Types, constants and zod schemas used by both server and client (`@bithub/shared`) |
| `server/` | Express + Mongoose API |
| `client/` | React app (not scaffolded yet) |

## Getting started

Requires Node 20+.

```bash
npm install
cp server/.env.example server/.env   # then fill in MONGODB_URI, JWT_SECRET, STAFF_EMAIL_DOMAIN
npm run seed                         # test accounts: admin, student, teacher, alumni + one pending
npm run dev:server                   # http://localhost:4000/api/health
npm test                             # first run downloads a MongoDB binary (~750 MB) for the in-memory test DB
```

`shared/` is compiled to `shared/dist`; the root scripts rebuild it first. After changing `shared/src`, run `npm run build -w shared` (or any root script).

## Part A API (identity, admin, safety)

All errors look like `{ "error": { "code", "message", "details?" } }` (codes in `shared/src/types.ts`).

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register` | `multipart/form-data`: `role` (student/teacher/alumni), `realName`, `usn`, `phone`, `email`, `displayName`, `password`, file `idCard` (JPEG/PNG/WebP, ≤ 5 MB). Creates a **pending** account. |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }`. 403 `ACCOUNT_PENDING` / `ACCOUNT_REJECTED`. |
| GET | `/api/auth/me` | Bearer token → `{ user }` |
| GET | `/api/admin/users` | `?status=&role=&restricted=true&q=&page=&limit=` (no PII) |
| GET | `/api/admin/users/:id/pii` | Real name, USN, phone, e-mail |
| GET | `/api/admin/users/:id/id-card` | The ID card image |
| POST | `/api/admin/users/:id/approve` | `{ role? }` |
| POST | `/api/admin/users/:id/reject` | `{ reason? }` — also deletes the stored ID card |
| POST | `/api/admin/users/:id/role` | `{ role }` |
| POST | `/api/admin/users/:id/restriction` | `{ action: "lift" }` or `{ action: "extend", days }` |
| GET | `/api/admin/warnings` | `?userId=&limit=` blocked-post log |

### For Part B: using the middleware

```ts
import { verifyJwt, checkRestriction, validateBody, profanityFilter, currentUser, requireRole } from '../middleware/index.js';
import { toPublicUser } from '../utils/serialize.js';

const auth = verifyJwt(config);
router.post('/threads', auth, checkRestriction, validateBody(threadSchema), profanityFilter(['title', 'body']), handler);
router.post('/events', auth, requireRole('admin'), handler);
```

- `profanityFilter` stops a profane post with 422 `PROFANITY_BLOCKED` before your handler runs, records the strike and applies the timeout or restriction. Your handler needs no moderation code. `recordOffence()` (`services/moderation.ts`) is exported too if you need it directly.
- `checkRestriction` returns 429 `TIMEOUT` or 403 `RESTRICTED` with `details.until`.
- Only ever put `toPublicUser(user)` (id, displayName, role) in responses.

### Choices made in Part A

- **ID card storage: MongoDB GridFS** (`services/idCardStore.ts`), on the same Atlas cluster with no extra account. A Cloudinary store can implement the same `IdCardStore` interface later.
- **AI check:** Sightengine `genai` model (`AI_CHECK_PROVIDER=sightengine`), or `mock` in development (refused in production). A score over 90 rejects the sign-up. If the API is down, the score is stored as `null` and the admin decides.
- **Password hashing:** `bcryptjs` (same bcrypt algorithm, pure JS, so no native build on Windows).
- A rejected applicant can register again with the same e-mail/USN; the old record is replaced.

## Part B API (community content and events)

All routes need `Authorization: Bearer <token>`. Types and zod schemas are in `shared/src/content.ts`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/threads` | `?tag=all\|students\|teachers&q=&page=` newest first, only boards your role may see |
| POST | `/api/threads` | `{ title, body, tag }` — profanity-filtered, blocked during a timeout/restriction |
| GET | `/api/threads/:id` | `{ thread, answers }`, best answers first, with your own `myVote` on each |
| POST | `/api/threads/:id/answers` | `{ body }` — profanity-filtered |
| POST | `/api/votes` | `{ targetType: "thread"\|"answer", targetId, value: 1\|-1\|0 }` → `{ score, myVote }`. `0` removes your vote |

### Rules
- **Boards:** students see `all` + `students`, teachers see `all` + `teachers`, alumni see `all`, admins see everything. A thread on a board you can't see returns 404.
- **Votes:** one per user per post (unique index); changing a vote moves the cached score by the difference with `$inc`, so concurrent clicks stay consistent. Who voted is never returned. You can't vote on your own post.
