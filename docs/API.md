# BIT HUB API reference

Every endpoint, the error codes and the server conventions. For what the project is and how to run it, see the [README](../README.md).

All routes are under `/api`. Errors always look like `{ "error": { "code", "message", "details?" } }`.

## Postman collection

`docs/postman/BIT-HUB.postman_collection.json` has every endpoint. Import it, start `npm run dev:server`, and **Run collection**: it signs in as the demo admin and student, saves tokens and ids into collection variables, and checks every status code. The _Not in a collection run_ folder holds sign-up (pick an ID card file), reject, role change and the profanity example. To change it, edit `docs/postman/build.mjs` and run `node docs/postman/build.mjs --run`, which also checks every request against the local API.

## Part A API (identity, admin, safety)

All errors look like `{ "error": { "code", "message", "details?" } }` (codes in `shared/src/types.ts`).

| Method | Path                               | Notes                                                                                                                                                                                                                                                         |
| ------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/api/auth/register`               | `multipart/form-data`: `role` (student/teacher/alumni), `realName`, `usn`, `phone`, `email`, `displayName`, `password`, file `idCard` (JPEG/PNG/WebP, ≤ 4 MB). Creates a **pending** account.                                                                 |
| POST   | `/api/auth/register/check`         | `{ email, usn?, displayName }` → 204 if all are free, else the same 409 `CONFLICT` as sign-up: "An account with this USN/e-mail already exists" (`details.accountExists: true`) or "That display name is taken". Rejected sign-ups don't count. 60 per 15 min |
| POST   | `/api/auth/login`                  | `{ email, password }` → `{ token, user }`. 403 `ACCOUNT_PENDING` / `ACCOUNT_REJECTED`.                                                                                                                                                                        |
| GET    | `/api/auth/me`                     | Bearer token → `{ user }`                                                                                                                                                                                                                                     |
| GET    | `/api/admin/users`                 | `?status=&role=&restricted=true&q=&page=&limit=` (no PII)                                                                                                                                                                                                     |
| GET    | `/api/admin/users/:id/pii`         | Real name, USN, phone, e-mail                                                                                                                                                                                                                                 |
| GET    | `/api/admin/users/:id/id-card`     | The ID card image                                                                                                                                                                                                                                             |
| POST   | `/api/admin/users/:id/approve`     | `{ role? }`                                                                                                                                                                                                                                                   |
| POST   | `/api/admin/users/:id/reject`      | `{ reason? }` — also deletes the stored ID card                                                                                                                                                                                                               |
| POST   | `/api/admin/users/:id/role`        | `{ role }`                                                                                                                                                                                                                                                    |
| POST   | `/api/admin/users/:id/restriction` | `{ action: "lift" }` or `{ action: "extend", days }`                                                                                                                                                                                                          |
| POST   | `/api/admin/users/:id/ban`         | `{ reason? }`. Active non-admin accounts only. They are signed out at once; sign-in answers 403 `ACCOUNT_BANNED` with the reason. Posts stay                                                                                                                  |
| POST   | `/api/admin/users/:id/unban`       | Back to active. 409 if not banned                                                                                                                                                                                                                             |
| DELETE | `/api/admin/users/:id`             | Remove an account for good: deletes the account, its ID card and event sign-ups. Questions, answers and votes stay, shown as "Deleted user". Not yourself or another admin (409 "Change their role from admin first")                                         |
| GET    | `/api/admin/warnings`              | `?userId=&limit=` blocked-post log                                                                                                                                                                                                                            |

## Part B API (community content and events)

All routes need a signed-in, active user (`Authorization: Bearer <token>`). Types and zod schemas are in `shared/src/content.ts`.

| Method       | Path                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET          | `/api/threads?tag=&q=&page=`              | Newest first, 20 per page; only boards the user's role may see. `q`: every word must appear in the title or body, in any case and also as part of a longer word (`hos` finds "hostel"); the Boards page searches as you type. 403 for a board the role cannot see                                                                                                                                                                                 |
| POST         | `/api/threads`                            | `{ title (5-150), body (10-5000), tag? }` (`tag`: `all` default / `students` / `teachers`). 403 if the role cannot post on that board                                                                                                                                                                                                                                                                                                             |
| GET          | `/api/threads/:id`                        | `{ thread, answers }`: answers best first, with the user's own vote (`myVote`). 404 if hidden from the user's role                                                                                                                                                                                                                                                                                                                                |
| POST         | `/api/threads/:id/answers`                | `{ body (2-5000) }`. 404 if the thread is hidden or missing                                                                                                                                                                                                                                                                                                                                                                                       |
| DELETE       | `/api/threads/:id`                        | Delete a question with its answers and all their votes. Admins any time; the author only while it has no answers (409 `CONFLICT` after that), 403 for anyone else                                                                                                                                                                                                                                                                                 |
| DELETE       | `/api/threads/:id/answers/:answerId`      | Delete an answer and its votes. Admins and the author any time, 403 for anyone else                                                                                                                                                                                                                                                                                                                                                               |
| PUT          | `/api/threads/:id/accepted`               | `{ answerId \| null }`: **only the asker** marks the answer that solved the question (or clears it). The thread then has `solved: true` and `acceptedAnswerId`, and that answer is listed first. Deleting the answer clears the mark                                                                                                                                                                                                              |
| POST         | `/api/votes`                              | `{ targetType: "thread"\|"answer", targetId, value: 1\|-1\|0 }` → `{ targetType, targetId, score, myVote }`. `0` removes your vote. 404 for a post you cannot see, 403 on your own post                                                                                                                                                                                                                                                           |
| GET          | `/api/events?status=&page=`               | `{ items, hasMore }` (each event has `happensAt` and `venue` (null on older events), `sponsorName`, `null` if not sponsored; sponsored ones lead the open and upcoming groups): open first, then upcoming, then the 30 most recent past events (`hasMore`: older ones exist). With `status=upcoming`/`open`/`closed`, one page of that status (past: 30 per page, newest first). Each has `status`, `registrationCount` and your own `registered` |
| GET          | `/api/events/:id`                         | One event, same shape                                                                                                                                                                                                                                                                                                                                                                                                                             |
| POST         | `/api/events`                             | **Admin.** `{ title (3-150), description (10-5000), startDate, endDate, happensAt, venue (2-120), sponsorName? (≤80) }`. `startDate`/`endDate` are the registration window (end after start); `happensAt` is when the event takes place (not before registration opens). 409 if two events that haven't closed are already sponsored                                                                                                              |
| POST         | `/api/events/:id/register`                | One-click registration. 409 `REGISTRATION_CLOSED` outside the window, 409 `CONFLICT` if already registered                                                                                                                                                                                                                                                                                                                                        |
| DELETE       | `/api/events/:id/register`                | Cancel your registration; only while registration is open                                                                                                                                                                                                                                                                                                                                                                                         |
| GET          | `/api/admin/events/:id/stats`             | **Admin.** Live `{ total, byRole, byDay (IST), recent }`; registrants shown by display name and role only                                                                                                                                                                                                                                                                                                                                         |
| PUT          | `/api/admin/events/:id`                   | **Admin.** Edit `{ title, description, startDate, endDate, happensAt, venue }` (same rules as create); registrations stay. Returns the event                                                                                                                                                                                                                                                                                                      |
| GET          | `/api/admin/events/:id/attendees`         | **Admin.** `{ items: [{ user, realName, email, registeredAt, addedByAdmin }] }`: everyone registered, oldest first, with the name and college e-mail from their account                                                                                                                                                                                                                                                                           |
| POST         | `/api/admin/events/:id/attendees`         | **Admin.** `{ userId }`: register an active member at any time, also outside the window. 409 if already registered or not active                                                                                                                                                                                                                                                                                                                  |
| DELETE       | `/api/admin/events/:id/attendees/:userId` | **Admin.** Unregister a member at any time. 404 if they aren't registered                                                                                                                                                                                                                                                                                                                                                                         |
| PUT          | `/api/admin/events/:id/sponsor`           | **Admin.** `{ sponsorName \| null }`: mark, rename or unmark as sponsored. At most 2 events that haven't closed can be sponsored (409); a closed event can't gain a sponsor                                                                                                                                                                                                                                                                       |
| DELETE       | `/api/admin/events/:id`                   | **Admin.** Deletes the event and its registrations                                                                                                                                                                                                                                                                                                                                                                                                |
| GET          | `/api/users/top?period=month\|all`        | Top 10 members by upvotes on their answers, then accepted answers: `{ items: [{ user, votes, answers, accepted }] }`. `month` (default) counts the last 30 days; only boards the viewer can see count                                                                                                                                                                                                                                             |
| GET          | `/api/users/:id`                          | Public profile `{ user, joinedAt, bio, branch, batch, skills, questions, answers, acceptedAnswers, score, recent, recentAnswers }`. Everything follows board visibility: activity on boards the viewer can't see is left out. 404 unless the member is active                                                                                                                                                                                     |
| GET          | `/api/users/:id/avatar?v=`                | **No sign-in** (for `<img>` tags). The profile picture; `v` is `user.avatar`, which changes on each upload. 404 if none                                                                                                                                                                                                                                                                                                                           |
| PATCH        | `/api/me/profile`                         | Any of `{ displayName, bio (≤280), branch (≤60), batch (graduating year), skills (≤8, ≤24 chars each) }`; only the fields sent change, and blank clears one → `{ user }`. 409 if the display name is taken (case-insensitive), 400 for bad language                                                                                                                                                                                               |
| PUT / DELETE | `/api/me/avatar`                          | Multipart field `avatar` (JPEG/PNG/WebP, ≤ 2 MB, checked by file signature) sets the picture and deletes the old one; DELETE goes back to initials. → `{ user }`                                                                                                                                                                                                                                                                                  |
| DELETE       | `/api/admin/users/:id/avatar`             | **Admin.** Removes an unsuitable profile picture                                                                                                                                                                                                                                                                                                                                                                                                  |
| GET          | `/api/sponsor`                            | **Public.** The active sponsored strip `{ sponsor: { text, link, active, updatedAt } \| null }`                                                                                                                                                                                                                                                                                                                                                   |
| GET / PUT    | `/api/admin/sponsor`                      | **Admin.** Read (even when switched off) or set `{ text (1-200), link? (http/https only), active? }`. There is only one strip                                                                                                                                                                                                                                                                                                                     |

**Who sees which board**

| Role    | Reads and answers | Starts threads on |
| ------- | ----------------- | ----------------- |
| Student | `all`, `students` | `all`, `students` |
| Teacher | `all`, `teachers` | `all`, `teachers` |
| Alumni  | `all`, `students` | `all`             |
| Admin   | every board       | every board       |

Answers and votes follow the "reads and answers" column; an answer belongs to its thread's board.

**Votes:** one per user per post (unique index); changing a vote moves the cached score by the difference with `$inc`, so concurrent clicks stay consistent. Who voted is never returned. You can't vote on your own post.

**Events:** an event's `startDate`/`endDate` is its **registration window** (both inclusive): before it the event is `upcoming`, during it `open`, after it `closed`. Registering and cancelling only work while `open`, and registering is blocked during a timeout or restriction. One registration per user per event (unique index), so simultaneous clicks register once.

Posting and voting are blocked with 429 `TIMEOUT` during a 1-minute timeout and 403 `RESTRICTED` during a restriction, and a profane post gets 422 `PROFANITY_BLOCKED` (see below). Access is checked first, so a post to a board you cannot use is a plain 403/404 and never costs a strike.

### For Part B: using the middleware

```ts
import {
  verifyJwt,
  checkRestriction,
  validateBody,
  profanityFilter,
  currentUser,
  requireRole,
} from '../middleware/index.js';
import { toPublicUser } from '../utils/serialize.js';

const auth = verifyJwt(config);
// Order matters: check access (403/404) before profanityFilter, so a post that was never
// allowed does not cost the user a strike.
router.post(
  '/threads',
  auth,
  checkRestriction,
  validateBody(threadSchema),
  requireBoardAccess,
  profanityFilter(['title', 'body']),
  handler,
);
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
