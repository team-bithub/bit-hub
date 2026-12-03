# BIT HUB: A Verified Community Q&A and Events Platform for BIT

**Phase II report: technical chapters (draft)**

> This draft covers the system's design, implementation, testing and deployment, written from the code as it stands. The front matter (certificate, declaration, acknowledgement, abstract), the literature survey from Phase I, and the conclusion and references need to be added in the department's template. Marked **[TODO]** where a decision or figure belongs to the team.

---

## 1. Introduction

### 1.1 Problem

BIT students ask the same questions every semester: hostel forms, electives, lab schedules, placement tips. The answers live in WhatsApp groups that are noisy, unsearchable and open to anyone with the link. Seniors, alumni and teachers who know the answers are spread across many groups, and nobody can tell who is really from the college.

### 1.2 Objective

Build a web platform where **only verified members of BIT** (students, teachers and alumni) can ask and answer questions, vote on the useful answers, and register for college events, while an admin keeps it civil and safe.

### 1.3 Scope

| In scope                                                               | Out of scope                                 |
| ---------------------------------------------------------------------- | -------------------------------------------- |
| Sign-up with college ID card, AI-image check and manual admin approval | Single sign-on with the college's systems    |
| Boards with audience tags (everyone / students / teachers)             | Private messages between members             |
| Anonymous up/down voting                                               | Reputation points and leaderboards           |
| Automatic profanity blocking with timeouts and restrictions            | Moderation of images or attachments in posts |
| Events with registration windows and live admin statistics             | Payments or ticketing                        |
| One sponsored strip managed by admins                                  | Ad targeting or analytics                    |

---

## 2. Requirements

### 2.1 Functional requirements

| #    | Requirement                                                                                                                                                                                                                            | Where it is enforced                                                            |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| FR1  | Sign-up by role. Students: e-mail must be `USN@bit-bangalore.edu.in`. Teachers: the college staff e-mail domain, and not a student's USN address. Alumni: any e-mail, old USN, always manual review                                    | `server/src/services/emailRules.ts`, register route                             |
| FR2  | Every sign-up uploads an ID card (JPEG/PNG/WebP, max 4 MB). An image judged over **90 %** likely to be AI-generated is refused                                                                                                         | `aiImageCheck.ts`, `AI_REJECT_THRESHOLD` in `shared`                            |
| FR3  | New accounts are **pending** until an admin approves them; pending or rejected accounts cannot sign in                                                                                                                                 | login route, Admin › Approvals                                                  |
| FR4  | Members are shown only by display name and role badge; real name, USN, phone, e-mail and ID card are visible to admins only                                                                                                            | response serialisers, `GET /admin/users/:id/pii`                                |
| FR5  | Threads and answers, each thread tagged _everyone_, _students_ or _teachers_; who may read and post on each board depends on role (table in 2.3)                                                                                       | `shared/src/audience.ts`, threads routes                                        |
| FR6  | One anonymous vote (+1/−1) per member per post, changeable or removable; only totals are shown; no voting on your own post                                                                                                             | votes route                                                                     |
| FR7  | A post containing profanity is **blocked and never saved**. 1st offence: 1-minute timeout. Repeat offence: 1-day restriction. Strikes reset after 30 days without an offence. Mild words (crazy, mad, idiot, stupid, dumb) are allowed | `profanity.ts`, `moderation.ts` (`recordOffence`)                               |
| FR8  | Admins can lift a restriction or extend it by days, and read the blocked-post log                                                                                                                                                      | Admin › Restrictions                                                            |
| FR8a | Admins can delete any question or answer. Members can delete their own answers any time, and their own question only while it has no answers. Deleting a question also removes its answers and votes                                   | threads routes, `canDeleteThread`/`canDeleteAnswer` in `shared`                 |
| FR8b | Admins can unfreeze a timed-out or restricted member, ban a member (signed out, can't sign in, reversible) and remove an account for good, keeping its posts as "Deleted user"                                                         | admin routes `/ban`, `/unban`, `DELETE /users/:id`; Users and Restrictions tabs |
| FR9  | Events: members register with one click, only while the registration window is open, once each; admins create and delete events and watch live statistics                                                                              | events routes, Admin › Events                                                   |
| FR10 | One sponsored strip at the top of the boards, set by admins, with an optional http/https link                                                                                                                                          | sponsor routes, Admin › Sponsor                                                 |

### 2.2 Non-functional requirements

| Requirement     | How it is met                                                                                                                                                                                                                |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Security        | bcrypt (12 rounds) password hashes, signed JWTs (7-day expiry), helmet security headers, CORS limited to the client's origin, rate limit of 20 attempts per 15 minutes on sign-in and sign-up, zod validation on every input |
| Privacy         | No personal data in any non-admin response (checked by tests); ID cards never on the server disk and only served through an admin-only route; a rejected sign-up's ID card is deleted                                        |
| Reliability     | The server refuses to start in production with missing or unsafe configuration (e.g. a short JWT secret)                                                                                                                     |
| Usability       | Responsive layout checked at phone width (390 px); accessible labels on all controls; clear error messages for every refusal                                                                                                 |
| Maintainability | TypeScript end to end, one shared package for types and rules, automated tests on both sides, Prettier formatting                                                                                                            |

### 2.3 Board access by role

| Role    | Reads and answers  | Starts threads on  |
| ------- | ------------------ | ------------------ |
| Student | everyone, students | everyone, students |
| Teacher | everyone, teachers | everyone, teachers |
| Alumni  | everyone, students | everyone           |
| Admin   | every board        | every board        |

A board a member cannot read behaves as if it does not exist: its threads return **404**, not 403, so they cannot even confirm that a hidden thread exists.

---

## 3. System design

### 3.1 Architecture

```
 Browser (React SPA, static files on Vercel)
        │  HTTPS, JSON, Authorization: Bearer <JWT>, same address under /api
        ▼
 Express API (Vercel Function, Node 22, Mumbai region)
   helmet → CORS → JSON parser → route group middleware → controller
        │                         │
        ▼                         ▼
 MongoDB Atlas              Sightengine API
 (data + GridFS ID cards)   (AI-generated image check)
```

The code is one repository with three npm workspaces:

| Workspace | Contents                                                                                                                                                  |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/` | TypeScript types, constants (roles, tags, limits) and pure rules such as board access, imported by both sides so the client and server can never disagree |
| `server/` | Express 5 API, Mongoose models, services, Vitest + Supertest tests                                                                                        |
| `client/` | React 19 + Vite + Tailwind CSS 4 single-page app, React Router, Axios, Testing Library tests                                                              |

### 3.2 Technology choices

| Layer          | Choice                                                    | Reason                                                                                  |
| -------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Front end      | React 19, TypeScript, Vite, Tailwind CSS 4, Lucide icons  | Fast builds, typed components, consistent design tokens                                 |
| Back end       | Node.js, Express 5, TypeScript (ES modules)               | The MERN stack the team is learning; Express 5 passes async errors to the error handler |
| Database       | MongoDB Atlas with Mongoose 9                             | Flexible documents, free tier, GridFS for images in the same cluster                    |
| Validation     | zod 4                                                     | One schema gives both runtime validation and the TypeScript type                        |
| Auth           | JWT + bcrypt                                              | Stateless sessions suit serverless functions                                            |
| Uploads        | Multer (memory storage) → GridFS                          | Serverless functions have no lasting disk                                               |
| AI image check | Sightengine _genai_ model behind an interface             | Swappable; a mock is used in development and tests                                      |
| Testing        | Vitest, Supertest, mongodb-memory-server, Testing Library | Real database in tests without an external server                                       |

### 3.3 Middleware chains

| Route group                | Chain                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------- |
| Sign-up                    | rate limit → Multer → image check → zod → e-mail rule → duplicate check → AI check → controller |
| Sign-in                    | rate limit → zod → controller                                                                   |
| Posting (threads, answers) | `verifyJwt` → `checkRestriction` → zod → board access → profanity filter → controller           |
| Voting, event registration | `verifyJwt` → `checkRestriction` → controller                                                   |
| Admin                      | `verifyJwt` → `requireRole('admin')` → controller                                               |

All errors leave the server in one shape, `{ error: { code, message, details } }`, so the client can show a specific message for each case (for example `ACCOUNT_PENDING`, `TIMEOUT`, `RESTRICTED`, `REGISTRATION_CLOSED`).

### 3.4 Data model

| Collection        | Key fields                                                                                                                                     | Indexes and notes                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| User              | realName, usn, phone, email, passwordHash, displayName, role, status, idCardRef, aiScore, strikes, lastStrikeAt, timeoutUntil, restrictedUntil | unique email, display name (ignoring case) and USN (when set)       |
| Thread            | author, title, body, tag, score, answerCount                                                                                                   | `{tag, createdAt}`; text index on title and body for search         |
| Answer            | thread, author, body, score                                                                                                                    | by thread, best first                                               |
| Vote              | user, targetType, targetId, value                                                                                                              | unique `{user, targetType, targetId}`: one vote per member per post |
| Event             | title, description, startDate, endDate, createdBy                                                                                              | sorted by dates for the list                                        |
| EventRegistration | event, user, createdAt                                                                                                                         | unique `{event, user}`: one registration each                       |
| Warning           | user, postSnippet, action                                                                                                                      | the blocked-post log                                                |
| Sponsor           | text, link, active                                                                                                                             | a single document                                                   |
| GridFS `idcards`  | the ID card images                                                                                                                             | read only through the admin route                                   |

**[TODO]** Add the ER diagram drawn from this table (User 1–n Thread, Thread 1–n Answer, User 1–n Vote, Event 1–n EventRegistration n–1 User, User 1–n Warning).

### 3.5 Key flows

**Sign-up and approval**

1. The member picks a role, fills in their details and uploads their ID card.
2. The server checks the e-mail rule for the role, sends the image to the AI check and refuses it above 90 %.
3. The account is saved as **pending** with the AI score; the image goes to GridFS.
4. An admin opens Approvals, compares the ID card with the details, and approves (optionally with a different role) or rejects with a reason. Rejecting deletes the image.
5. Only then can the member sign in and receive a token.

**Posting with moderation**

1. `checkRestriction` refuses a member who is in a timeout (429 `TIMEOUT`) or restricted (403 `RESTRICTED`).
2. Board access is checked next (403, or 404 for a hidden thread), before the profanity filter, so a post the member could never make does not cost them a strike.
3. The profanity filter normalises the text (case, repeated letters, letter-for-symbol swaps, spaced-out letters) and checks it against the word list, skipping the allowlist.
4. A clean post is saved. A profane one is **not saved**: `recordOffence` logs a Warning, resets strikes older than 30 days, adds a strike and returns _timeout_ (1 minute) or _restrict_ (1 day), and the member gets 422 with the reason.

**Voting**
A vote is an upsert on the unique `{user, target}` record. The post's cached score is updated in the same step by `$inc: newValue − oldValue`, so changing a vote from +1 to −1 moves the score by −2 and a double vote never double counts.

**Events**
An event is _upcoming_ before its start date, _open_ between start and end, and _closed_ after. Registration is accepted only while open; a duplicate is 409. The list returns open events first, then upcoming, then the 30 most recent past events, with `hasMore` and `?status=closed&page=N` for older ones. Admin statistics give the total, a breakdown by role, registrations per day (Indian time) and the latest registrants by display name only.

### 3.6 REST API

The full table is in the repository README (_Part A API_ and _Part B API_), and a Postman collection with every endpoint is in `docs/postman/`. Summary:

| Area           | Endpoints                                                                                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth           | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`                                                                                                                  |
| Admin: members | `GET /admin/users`, `GET /admin/users/:id/pii`, `GET /admin/users/:id/id-card`, `POST /admin/users/:id/approve` · `reject` · `role` · `restriction`, `GET /admin/warnings` |
| Boards         | `GET/POST /threads`, `GET /threads/:id`, `POST /threads/:id/answers`, `DELETE /threads/:id`, `DELETE /threads/:id/answers/:answerId`, `POST /votes`                        |
| Events         | `GET /events`, `GET /events/:id`, `POST /events`, `POST/DELETE /events/:id/register`, `GET /admin/events/:id/stats`, `DELETE /admin/events/:id`                            |
| Sponsor        | `GET /sponsor`, `GET/PUT /admin/sponsor`                                                                                                                                   |
| Health         | `GET /health`                                                                                                                                                              |

---

## 4. Implementation

### 4.1 Screens

| Figure                                                 | Screen                                                                                 |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| ![Sign in](screenshots/01-login.jpg)                   | **Fig 4.1** Sign in                                                                    |
| ![Sign up](screenshots/02-register.jpg)                | **Fig 4.2** Sign-up, step 1 of 3 (role, details, ID card)                              |
| ![Boards](screenshots/03-boards.jpg)                   | **Fig 4.3** Boards with the sponsored strip, board filter and search                   |
| ![Ask](screenshots/04-ask.jpg)                         | **Fig 4.4** Asking a question; the board list shows only boards the role may post on   |
| ![Thread](screenshots/05-thread.jpg)                   | **Fig 4.5** A thread with answers from an alumnus and a teacher, ordered by votes      |
| ![Events](screenshots/06-events.jpg)                   | **Fig 4.6** Events grouped into open, coming up and past                               |
| ![Approvals](screenshots/07-admin-approvals.jpg)       | **Fig 4.7** Admin › Approvals: ID card beside the details, AI score, approve or reject |
| ![Users](screenshots/08-admin-users.jpg)               | **Fig 4.8** Admin › Users: search, status, strikes and role changes                    |
| ![Restrictions](screenshots/09-admin-restrictions.jpg) | **Fig 4.9** Admin › Restrictions and the blocked-post log                              |
| ![Event stats](screenshots/10-admin-event-stats.jpg)   | **Fig 4.10** Admin › Events with live registration statistics                          |
| ![Sponsor](screenshots/11-admin-sponsor.jpg)           | **Fig 4.11** Admin › Sponsor with a live preview                                       |

The sample data in these screenshots is from the local demo database.

### 4.2 Notable implementation details

- **One source of rules.** Board access (`canAccess`, `postableTags`), limits and error codes live in `shared/`. The server enforces them and the client uses the same functions to hide boards and buttons, so the UI never offers something the server will refuse.
- **No personal data leaks.** Every public response goes through a serialiser that emits only `id`, `displayName` and `role` for people. Tests assert that no USN, phone, real name or e-mail appears in thread, answer, vote, event or stats responses.
- **No account probing by timing.** A sign-in for an unknown e-mail still runs bcrypt against a dummy hash, so it takes about as long as a wrong password and response time does not reveal which e-mails are registered.
- **Restriction awareness in the client.** After a refusal the client shows the reason and the remaining time and disables posting until it ends, instead of letting the member retry.
- **Production guard.** On start-up in production the server validates its configuration with zod and exits with a clear message if, for example, `MONGODB_URI` is missing or `JWT_SECRET` is too short. Development without a `.env` starts an in-memory database with demo accounts instead.
- **First admin.** `npm run create-admin` creates or promotes an admin account directly in the database, prompting for the password without echoing it, so no admin password is ever stored in the repository.

---

## 5. Testing

### 5.1 Approach

| Level              | Tool                                       | What it covers                                                                                                       |
| ------------------ | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Unit               | Vitest                                     | profanity normalisation and allowlist, e-mail rules per role, event status from dates, strike reset                  |
| API integration    | Vitest + Supertest + mongodb-memory-server | every route against a real (in-memory) MongoDB, including all refusal codes                                          |
| End-to-end journey | Supertest                                  | the whole story in one test: sign-up → approval → post → vote → profanity → restriction → event registration → stats |
| Client components  | Vitest + Testing Library + jsdom           | sign-in and sign-up forms, boards, thread page, posting blocks, events, every admin tab                              |
| API collection     | Postman / `docs/postman/build.mjs --run`   | 33 requests in order against the running server, each with its expected status                                       |
| Manual             | Browser at desktop and 390 px phone width  | layout, navigation and every flow by hand                                                                            |

**Result: 84 server tests and 53 client tests pass; the 33-request Postman run passes.** **[TODO]** Re-run `npm test` before submission and update these counts.

### 5.2 Test cases for the core rules

| ID  | Case                                 | Input                            | Expected                                             | Result |
| --- | ------------------------------------ | -------------------------------- | ---------------------------------------------------- | ------ |
| T1  | Pending member signs in              | correct password, status pending | 403 `ACCOUNT_PENDING`                                | Pass   |
| T2  | Student uses a personal e-mail       | `someone@gmail.com` as student   | 400 `EMAIL_RULE`                                     | Pass   |
| T3  | AI-generated ID card                 | AI score 91 %                    | 400 `AI_GENERATED_ID`, no account saved              | Pass   |
| T4  | Student opens a teachers-only thread | thread tagged teachers           | 404                                                  | Pass   |
| T5  | Double vote                          | same +1 twice                    | score rises by 1 only                                | Pass   |
| T6  | Changed vote                         | +1 then −1                       | score falls by 2                                     | Pass   |
| T7  | Vote on own post                     | author votes                     | 403                                                  | Pass   |
| T8  | Profane answer                       | body with a swear word           | 422, nothing saved, 1-minute timeout                 | Pass   |
| T9  | Mild word                            | "this is crazy"                  | saved normally                                       | Pass   |
| T10 | Second offence                       | another profane post             | 1-day restriction, posting refused with `RESTRICTED` | Pass   |
| T11 | Strike reset                         | last strike over 30 days ago     | counts as a first offence again                      | Pass   |
| T12 | Register before the window           | upcoming event                   | 409 `REGISTRATION_CLOSED`                            | Pass   |
| T13 | Register twice                       | open event                       | 409 `CONFLICT`                                       | Pass   |
| T14 | No personal data                     | any non-admin response           | no USN, phone, real name or e-mail                   | Pass   |
| T15 | Admin route as student               | `GET /admin/users`               | 403                                                  | Pass   |
| T16 | Past events beyond one page          | 65 past events                   | pages of 30, `hasMore` true, true, false             | Pass   |

---

## 6. Deployment

| Part     | Host                                                                          | Notes                                                                                                                                                                  |
| -------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages    | Vercel, static files from `client/dist`                                       | every path that isn't a file or `/api` rewrites to `index.html`, so deep links work                                                                                    |
| API      | Vercel Function (`api/index.mjs` → `server/src/serverless.ts`), Mumbai region | the Express app and its database connection are created on the first request and reused while the function stays warm; same address as the pages, so no CORS is needed |
| Database | MongoDB Atlas (free M0), AWS Mumbai                                           | network access 0.0.0.0/0 because Vercel Functions have no fixed IP; a dedicated database user                                                                          |
| AI check | Sightengine                                                                   | API user and secret set only in Vercel's environment variables                                                                                                         |

The step-by-step guide is `DEPLOY.md`. **[TODO]** Add the live URLs once deployed.

---

## 7. Results and discussion

- Every functional requirement in section 2.1 is implemented and covered by automated tests.
- The privacy requirement is enforced in one place (the serialisers) and checked by tests, rather than relying on each route.
- Blocking profanity before it is saved means nothing offensive is ever shown, at the cost of occasional false positives, which the allowlist reduces.

### 7.1 Limitations

- The AI-image check is probabilistic; a real-looking forged ID still needs the admin's eye, which is why every account is approved by hand.
- The JWT is kept in `localStorage`; an httpOnly cookie would protect it better against cross-site scripting.
- Vercel Functions refuse request bodies over 4.5 MB, so ID card photos are limited to 4 MB, and the sign-in rate limit is counted per running copy of the function, so it is looser at busy times.
- The profanity filter covers English and romanised Hindi and Kannada (e.g. typed as _chutiya_ or _sule_), but text in Devanagari or Kannada script is not checked at all, and the word lists are short.

### 7.2 Future work

- httpOnly cookie sessions and password reset by e-mail.
- Notifications when a question is answered.
- Accepted answers and simple reputation for helpful members.
- Profanity checking for Devanagari and Kannada script, and longer Hindi and Kannada word lists.
- Event capacity limits and reminders.

---

## 8. Conclusion and references

**[TODO]** Conclusion paragraph and references in the department's format (Phase I papers, MongoDB, Express, React and Sightengine documentation).
