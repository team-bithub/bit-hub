# BIT HUB

Verified-only Q&A platform for Bangalore Institute of Technology. See [PLAN.md](PLAN.md) for the architecture and work split.

## Layout

| Folder | What |
|---|---|
| `shared/` | Types, constants and zod schemas used by both server and client (`@bithub/shared`) |
| `server/` | Express + Mongoose API |
| `client/` | React + Vite + Tailwind app (`@bithub/client`) |

## Getting started

Requires Node 20.19+ or 22.9+ (the npm scripts use `node --env-file-if-exists`, which older versions reject). Deployments use Node 22.

```bash
npm install
npm run dev:server                   # http://localhost:4000/api/health (no setup needed, see below)
npm run dev:client                   # http://localhost:5173 (second terminal; /api is proxied to :4000)
npm test                             # first run downloads a MongoDB binary (~750 MB) for the in-memory test DB
```

**No setup needed for development.** Without a `server/.env`, the server starts an **in-memory database**, creates the demo accounts and prints them (password `Password123`):

| Role | E-mail |
|---|---|
| Admin | `admin@bit-bangalore.edu.in` |
| Student | `1bi24is901@bit-bangalore.edu.in` |
| Teacher | `teacher.demo@bit-bangalore.edu.in` |
| Alumni | `alumni.demo@example.com` |
| Pending student | `1bi24is903@bit-bangalore.edu.in` (for the approval queue) |

Data is lost when the server stops, and the demo accounts are recreated on every start. The first start downloads a MongoDB binary (~780 MB, cached afterwards; the tests use the same one). To keep data, copy `server/.env.example` to `server/.env`, set `MONGODB_URI` to an Atlas cluster and run `npm run seed` once. Production refuses to start without `MONGODB_URI`, a real `JWT_SECRET` and the Sightengine AI check.

`shared/` is compiled to `shared/dist`; the root scripts rebuild it first. After changing `shared/src`, run `npm run build -w shared` (or any root script).

## Deploying

One Vercel project serves the pages and runs the API as a function at `/api` (`vercel.json`, `api/index.mjs` → `server/src/serverless.ts`), with the database on MongoDB Atlas: see [DEPLOY.md](DEPLOY.md). `npm run create-admin` creates the first admin in any database, production included.

## Client structure

| Path | What |
|---|---|
| `client/src/App.tsx` | Route map |
| `client/src/lib/api.ts` | Axios instance (`/api`, token attached). Failed calls throw `ApiRequestError` with the server's `code`, `message` and `details` |
| `client/src/auth/` | `AuthProvider` / `useAuth()` (token in localStorage, user from `/auth/me`), `RequireAuth` (optionally by role) |
| `client/src/components/ui/` | Shared building blocks: `Button`, `Input`, `Select`, `Card`, `SectionHeader`, `RoleBadge`, `Alert`, `Spinner`, `TabNav` |
| `client/src/layout/` | `AppLayout` (top bar for signed-in pages), `AuthLayout` (login/register) |
| `client/src/pages/admin/AdminLayout.tsx` | Tabbed `/admin`: Approvals, Users, Restrictions (Part A), Events, Sponsor (Part B) |
| `client/src/pages/LoginPage.tsx`, `RegisterPage.tsx` | Sign-in (explains pending/rejected accounts) and the 3-step sign-up: role → details (validated with the shared zod schema) → ID card |
| `client/src/pages/admin/ApprovalsTab.tsx` | Sign-up queue: ID card next to the real details, AI score, approve (optionally as another role) or reject with a reason |
| `client/src/pages/admin/UsersTab.tsx`, `RestrictionsTab.tsx` | Member search with inline role changes; restricted members (lift/extend) and the blocked-post log |
| `client/src/pages/boards/` | `/boards` (list, board filter, search, ask form) and `/boards/:id` (answers, voting); `parts.tsx` has `VoteControl` and the sponsored strip |
| `client/src/pages/events/EventsPage.tsx` | `/events`: open / coming up / past, one-click register and cancel |
| `client/src/pages/admin/EventsTab.tsx`, `SponsorTab.tsx` | Create and delete events with live registration stats; edit the sponsored strip with a preview |
| `client/src/lib/posting.ts` | `usePostingBlock()` and error messages for timeouts, restrictions and blocked posts |
| `client/src/test/` | Vitest + Testing Library (`npm run test -w client`) |

Colours come from the `ink` (text/surfaces) and `accent` (actions) tokens in `client/src/index.css`; role colours live only in `RoleBadge`.

## Postman

`docs/postman/BIT-HUB.postman_collection.json` has every endpoint. Import it, start `npm run dev:server`, and **Run collection**: it signs in as the demo admin and student, saves tokens and ids into collection variables, and checks every status code. The *Not in a collection run* folder holds sign-up (pick an ID card file), reject, role change and the profanity example. To change it, edit `docs/postman/build.mjs` and run `node docs/postman/build.mjs --run`, which also checks every request against the local API.

## Part A API (identity, admin, safety)

All errors look like `{ "error": { "code", "message", "details?" } }` (codes in `shared/src/types.ts`).

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register` | `multipart/form-data`: `role` (student/teacher/alumni), `realName`, `usn`, `phone`, `email`, `displayName`, `password`, file `idCard` (JPEG/PNG/WebP, ≤ 4 MB). Creates a **pending** account. |
| POST | `/api/auth/register/check` | `{ email, usn?, displayName }` → 204 if all are free, else the same 409 `CONFLICT` as sign-up: "An account with this USN/e-mail already exists" (`details.accountExists: true`) or "That display name is taken". Rejected sign-ups don't count. 60 per 15 min |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }`. 403 `ACCOUNT_PENDING` / `ACCOUNT_REJECTED`. |
| GET | `/api/auth/me` | Bearer token → `{ user }` |
| GET | `/api/admin/users` | `?status=&role=&restricted=true&q=&page=&limit=` (no PII) |
| GET | `/api/admin/users/:id/pii` | Real name, USN, phone, e-mail |
| GET | `/api/admin/users/:id/id-card` | The ID card image |
| POST | `/api/admin/users/:id/approve` | `{ role? }` |
| POST | `/api/admin/users/:id/reject` | `{ reason? }` — also deletes the stored ID card |
| POST | `/api/admin/users/:id/role` | `{ role }` |
| POST | `/api/admin/users/:id/restriction` | `{ action: "lift" }` or `{ action: "extend", days }` |
| POST | `/api/admin/users/:id/ban` | `{ reason? }`. Active non-admin accounts only. They are signed out at once; sign-in answers 403 `ACCOUNT_BANNED` with the reason. Posts stay |
| POST | `/api/admin/users/:id/unban` | Back to active. 409 if not banned |
| DELETE | `/api/admin/users/:id` | Remove an account for good: deletes the account, its ID card and event sign-ups. Questions, answers and votes stay, shown as "Deleted user". Not yourself or another admin (409 "Change their role from admin first") |
| GET | `/api/admin/warnings` | `?userId=&limit=` blocked-post log |

## Part B API (community content and events)

All routes need a signed-in, active user (`Authorization: Bearer <token>`). Types and zod schemas are in `shared/src/content.ts`.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/threads?tag=&q=&page=` | Newest first, 20 per page; only boards the user's role may see. `q` is a text search over title and body. 403 for a board the role cannot see |
| POST | `/api/threads` | `{ title (5-150), body (10-5000), tag? }` (`tag`: `all` default / `students` / `teachers`). 403 if the role cannot post on that board |
| GET | `/api/threads/:id` | `{ thread, answers }`: answers best first, with the user's own vote (`myVote`). 404 if hidden from the user's role |
| POST | `/api/threads/:id/answers` | `{ body (2-5000) }`. 404 if the thread is hidden or missing |
| DELETE | `/api/threads/:id` | Delete a question with its answers and all their votes. Admins any time; the author only while it has no answers (409 `CONFLICT` after that), 403 for anyone else |
| DELETE | `/api/threads/:id/answers/:answerId` | Delete an answer and its votes. Admins and the author any time, 403 for anyone else |
| POST | `/api/votes` | `{ targetType: "thread"\|"answer", targetId, value: 1\|-1\|0 }` → `{ targetType, targetId, score, myVote }`. `0` removes your vote. 404 for a post you cannot see, 403 on your own post |
| GET | `/api/events?status=&page=` | `{ items, hasMore }`: open first, then upcoming, then the 30 most recent past events (`hasMore`: older ones exist). With `status=upcoming`/`open`/`closed`, one page of that status (past: 30 per page, newest first). Each has `status`, `registrationCount` and your own `registered` |
| GET | `/api/events/:id` | One event, same shape |
| POST | `/api/events` | **Admin.** `{ title (3-150), description (10-5000), startDate, endDate }` (ISO dates; end after start) |
| POST | `/api/events/:id/register` | One-click registration. 409 `REGISTRATION_CLOSED` outside the window, 409 `CONFLICT` if already registered |
| DELETE | `/api/events/:id/register` | Cancel your registration; only while registration is open |
| GET | `/api/admin/events/:id/stats` | **Admin.** Live `{ total, byRole, byDay (IST), recent }`; registrants shown by display name and role only |
| DELETE | `/api/admin/events/:id` | **Admin.** Deletes the event and its registrations |
| GET | `/api/sponsor` | **Public.** The active sponsored strip `{ sponsor: { text, link, active, updatedAt } \| null }` |
| GET / PUT | `/api/admin/sponsor` | **Admin.** Read (even when switched off) or set `{ text (1-200), link? (http/https only), active? }`. There is only one strip |

**Who sees which board**

| Role | Reads and answers | Starts threads on |
|---|---|---|
| Student | `all`, `students` | `all`, `students` |
| Teacher | `all`, `teachers` | `all`, `teachers` |
| Alumni | `all`, `students` | `all` |
| Admin | every board | every board |

Answers and votes follow the "reads and answers" column; an answer belongs to its thread's board.

**Votes:** one per user per post (unique index); changing a vote moves the cached score by the difference with `$inc`, so concurrent clicks stay consistent. Who voted is never returned. You can't vote on your own post.

**Events:** an event's `startDate`/`endDate` is its **registration window** (both inclusive): before it the event is `upcoming`, during it `open`, after it `closed`. Registering and cancelling only work while `open`, and registering is blocked during a timeout or restriction. One registration per user per event (unique index), so simultaneous clicks register once.

Posting and voting are blocked with 429 `TIMEOUT` during a 1-minute timeout and 403 `RESTRICTED` during a restriction, and a profane post gets 422 `PROFANITY_BLOCKED` (see below). Access is checked first, so a post to a board you cannot use is a plain 403/404 and never costs a strike.

### For Part B: using the middleware

```ts
import { verifyJwt, checkRestriction, validateBody, profanityFilter, currentUser, requireRole } from '../middleware/index.js';
import { toPublicUser } from '../utils/serialize.js';

const auth = verifyJwt(config);
// Order matters: check access (403/404) before profanityFilter, so a post that was never
// allowed does not cost the user a strike.
router.post('/threads', auth, checkRestriction, validateBody(threadSchema), requireBoardAccess, profanityFilter(['title', 'body']), handler);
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
