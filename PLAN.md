# BIT HUB: Architecture, Requirements and Two-Person Work Split

Revision 2: incorporates the review in issue #1 (points 1-14).

## Context
BIT HUB is a verified-only, board-style Q&A platform for BIT (students, teachers, alumni, admins). The Phase I deck defines the scope. Two people build it, so this plan fixes the architecture and requirements first, then splits the work into two vertical slices. Each person owns frontend + backend for their slice, so neither blocks on the other and both practise full MERN.

## Architecture
- **Monorepo with npm workspaces**: `client/`, `server/` and `shared/` (shared TypeScript types and constants such as roles, tags and limits, imported by both; no copied types).
- **Client**: React + TypeScript + Vite + Tailwind + Lucide, React Router, Axios, a small auth context (JWT in localStorage; an httpOnly cookie is a possible later upgrade, noted in the report).
- **Server**: Node + Express (TypeScript), Mongoose, JWT, bcrypt, Multer, zod for validation.
- **DB**: MongoDB Atlas (free tier).
- **ID card images**: stored in a private Cloudinary bucket (or MongoDB GridFS), never on the server disk, because a hosted server has no lasting disk. Images are served only through an admin-guarded route.
- **AI image check**: external AI-image-detection API behind one wrapper `server/src/services/aiImageCheck.ts` returning an AI-likelihood %. Over 90% means reject. The key is read from `.env`.
- **Deploy**: one Vercel project serves the client and runs the API as a Vercel Function at `/api`; DB on Atlas. (Changed from "server on Render" on 3 Dec 2026: no cold-start sleep, one address, no CORS.)

### Middleware chains (per route group)
| Route group | Chain |
|---|---|
| Register | `multer → validate (zod) → emailRule → aiCheck → controller` (no JWT) |
| Login / me | `validate → controller` / `verifyJwt → controller` |
| Posting (threads, answers) | `verifyJwt → checkRestriction → validate → profanityFilter → controller` |
| Voting, event registration | `verifyJwt → checkRestriction → controller` |
| Admin | `verifyJwt → requireRole('admin') → controller` |

### Data models (Mongoose)
| Model | Key fields |
|---|---|
| User | realName, usn (optional: required for students and alumni only), phone, email, passwordHash, displayName, role (student/teacher/alumni/admin), status (pending/active/rejected), idCardRef, aiScore, strikes, lastStrikeAt, restrictedUntil, timeoutUntil |
| Thread | author, title, body, tag (all/students/teachers), score, createdAt |
| Answer | thread, author, body, score |
| Vote | user, targetType, targetId, value (+1/-1); unique index (user, targetType, targetId) |
| Event | title, description, startDate, endDate, createdBy |
| EventRegistration | event, user; unique index (event, user) |
| Sponsor | text, link, active |
| Warning | user, postSnippet, action, createdAt |

### REST API outline (prefix `/api`)
- Auth: `POST /auth/register`, `POST /auth/login`, `GET /auth/me`
- Admin users: `GET /admin/users?status=pending`, `POST /admin/users/:id/approve|reject`, `POST /admin/users/:id/role`, `GET /admin/users/:id/pii`, `POST /admin/users/:id/restriction`
- Threads: `GET/POST /threads`, `GET /threads/:id`, `POST /threads/:id/answers`
- Votes: `POST /votes` (upsert, so one per user per post)
- Events: `GET/POST /events`, `POST /events/:id/register`, `GET /admin/events/:id/stats`
- Sponsor: `GET /sponsor`, `PUT /admin/sponsor`

All responses expose only `displayName` + `role`; real name, USN, phone and ID card are reachable only via admin routes.

## Requirements
**Functional**
1. **Sign-up by role**:
   - Students: e-mail must be `USN@bit-bangalore.edu.in`; USN required.
   - Teachers: must use the college staff e-mail domain (set in `.env`); no USN.
   - Alumni: sign up with their old USN plus ID/degree proof; the college e-mail rule is skipped and the account always goes to manual admin review; the admin assigns the alumni badge.
   - All roles: real name, phone, display name, password, ID card upload, AI check (over 90% AI-likely is rejected), admin approval. Login issues a JWT only when status=active.
2. Roles and badges.
3. Threads and answers with audience tags (all / students-only / teachers-only), enforced on the server for reads and writes.
4. Anonymous up/down voting, one vote record per user per post, only totals shown. On a vote change, the cached `score` is updated with `$inc: newValue - oldValue` in the same step as the vote upsert.
5. **Auto-moderation** (decided):
   - A post containing profanity is **blocked and never saved**; the user gets a warning.
   - 1st offence: 1-minute timeout (`timeoutUntil`).
   - Repeat offence: 1-day restriction (`restrictedUntil`) from asking or answering. "Offending post deleted" means the blocked post is simply discarded; earlier posts are untouched.
   - `strikes` reset to 0 after 30 days with no offence (`lastStrikeAt`).
   - Admin can lift the restriction or extend it by more days.
   - Allowlist: crazy, mad, idiot are not flagged.
6. Events: register only between start and end dates; admin live stats.
7. Sponsored strip managed by admins.

**Non-functional**: HTTPS in deployment, bcrypt hashing, input validation (zod), rate-limit auth routes, no PII in API responses to non-admins, responsive UI.

**Tooling**: Node 20+, VS Code, Git/GitHub (feature branches + PRs, the other person reviews), Postman, Supertest + Vitest/Jest for a small set of rule tests.

## Work split (vertical slices)

> **Update (2 Dec 2026): who does what.** Arnav now builds both parts. Atul reviews every PR, fixes any bugs or changes it needs himself, and merges it. The Part A / Part B slices below still describe how the code is organised, but no longer who writes it.

### Interface between the parts
- **Moderation**: Part A exposes `recordOffence(userId, snippet)`, which logs the Warning, updates strikes and timeouts, and returns the action to take (`block`, `timeout`, `restrict`). Part B's controllers call it and act on their own models; Part A never touches Thread or Answer.
- **Auth/guards**: Part A ships real `verifyJwt` and `requireRole` by day 2-3. Until then Part B may use a stub that reads a fake user from a header, guarded by `NODE_ENV !== 'production'` so it can never be deployed.
- **Profanity filter**: a pure function + middleware, shipped by Part A in week 1 so posting routes are tested with it from the start.

### Part A: Identity, Admin and Safety (Person A)
Backend: User model, register/login/me, per-role e-mail rules, Multer ID upload to Cloudinary/GridFS, AI image check service, `verifyJwt`, `requireRole`, `checkRestriction`, admin approve/reject/role/PII routes, profanity filter, `recordOffence` + strike/timeout/restriction logic, Warning model, admin restriction lift/extend.
Frontend: Register page (multi-step flow with per-role fields), Login, auth context + protected routes, admin tabs **Users / Approvals / Restrictions**.

### Part B: Community Content and Events (Person B)
Backend: Thread/Answer/Vote models and routes, audience-tag enforcement, vote upsert with `$inc` score update, Event + EventRegistration + date-window logic, admin stats endpoint, Sponsor model/routes.
Frontend: boards list, thread page with answers, ask/answer forms, vote buttons, audience-tag filter, Events page with register button, Sponsored strip, admin tabs **Events / Sponsor** (plugged into Part A's `/admin` tabbed shell).

### Shared (do together first, about half a day)
1. Create the workspaces monorepo (`client/`, `server/`, `shared/`), ESLint/Prettier, `.env.example`, MongoDB Atlas cluster, Cloudinary account.
2. **App shell and design system**: layout, Tailwind setup, and base components (Button, Input, Card, RoleBadge, tabbed admin shell), so both start on the same base.
3. Agree the data models and API table above as the contract; put types in `shared/`.
4. Git rules: branch per feature, PR into `main`, the other person reviews.

### Suggested timeline
- Day 1: shared setup, shell, base components, models.
- Week 1: A: auth, register/login, real `verifyJwt`/`requireRole` (day 2-3), profanity filter. B: threads CRUD, answers.
- Week 2: A: ID upload, AI check, admin approval. B: votes, tag enforcement.
- Week 3: A: `recordOffence`, restrictions, admin restriction UI. B: events, sponsor strip, stats.
- Week 4: integrate, remove stubs, end-to-end testing, deploy, Phase II report/demo.

## Verification
- Postman collection per slice plus a small Supertest suite for the core rules: pending user cannot log in, wrong e-mail domain rejected per role, AI score over 90 rejected, teacher-only thread hidden from students, double vote does not double count and a changed vote updates score by the difference, profane post blocked and not saved + 1-minute timeout, second offence leads to 1-day restriction, strikes reset after 30 days, event register outside dates refused, non-admin API responses contain no phone/USN/real name.
- Final end-to-end walkthrough: register → admin approves → post → vote → profanity strike → event registration.
