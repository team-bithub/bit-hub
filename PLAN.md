# BIT HUB: Architecture, Requirements and Two-Person Work Split

## Context
BIT HUB is a verified-only, board-style Q&A platform for BIT (students, teachers, alumni, admins). The Phase I deck defines the scope. No code exists yet (greenfield, new folder `E:/ClaudeCodeProjects/bithub`). Two people will build it, so the plan fixes the architecture and requirements first, then splits the work into two vertical slices. Each person owns frontend + backend for their slice, so neither blocks on the other and both practise full MERN.

## Architecture
- **Monorepo** (one GitHub repo, two folders): `client/` and `server/`.
- **Client**: React + TypeScript + Vite + Tailwind + Lucide, React Router, Axios, a small auth context (JWT in memory/localStorage).
- **Server**: Node + Express (TypeScript), Mongoose, JWT, bcrypt, Multer, zod for validation.
- **DB**: MongoDB Atlas (free tier). **Files**: ID card images on server disk under `server/uploads/ids/`, served only through an admin-guarded route.
- **AI image check**: external AI-image-detection API (e.g. Hive, Sightengine or similar free tier) behind one wrapper `server/src/services/aiImageCheck.ts` returning an AI-likelihood %. Over 90% means reject. The key is read from `.env`.
- **Middleware chain** (as on slide 10): `verifyJwt → requireRole → checkRestriction → upload (Multer) → profanityFilter → controller`.
- **Deploy** (later): client on Vercel, server on Render, DB on Atlas.

### Data models (Mongoose)
| Model | Key fields |
|---|---|
| User | realName, usn, phone, email, passwordHash, displayName, role (student/teacher/alumni/admin), status (pending/active/rejected), idCardPath, aiScore, restrictedUntil, strikes |
| Thread | author, title, body, tag (all/students/teachers), score, createdAt |
| Answer | thread, author, body, score |
| Vote | user, targetType, targetId, value (+1/-1); unique index (user, targetId) |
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
1. Sign-up: real name, USN, phone, display name, password; e-mail must be `USN@bit-bangalore.edu.in`; ID card upload; AI check; admin approval; JWT on login only when status=active.
2. Roles and badges; admin assigns the alumni badge.
3. Threads and answers with audience tags (all / students-only / teachers-only), enforced on the server for reads and writes.
4. Anonymous up/down voting, one vote record per user per post, only totals shown.
5. Auto-moderation: first offence → post blocked, warning, 1-minute timeout; repeat → 1-day restriction and offending post deleted; admin can lift or extend. The allowlist (crazy, mad, idiot) is not flagged.
6. Events: register only between start and end dates; admin live stats.
7. Sponsored strip managed by admins.

**Non-functional**: HTTPS in deployment, bcrypt hashing, input validation (zod), rate-limit auth routes, no PII in API responses to non-admins, responsive UI.

**Tooling**: Node 20+, VS Code, Git/GitHub (feature branches + PRs, each person owns their folders), Postman for API checks.

## Work split (vertical slices)

### Part A: Identity, Admin and Safety (Person A)
Backend: User model, register/login/me, e-mail domain check, Multer ID upload, AI image check service, JWT + role guard + restriction-check middleware, admin approve/reject/role/PII routes, **profanity filter + strike/timeout/restriction logic + Warning model**, admin restriction lift/extend.
Frontend: Register page (multi-step flow from slide 11), Login, auth context + protected routes, role badge component, Admin panel (pending approvals, user list, PII view, restrictions).
Deliverable the other person depends on: `verifyJwt`, `requireRole`, `checkRestriction`, `profanityFilter` middleware and `<RoleBadge/>`, plus a seed script creating test users of each role.

### Part B: Community Content and Events (Person B)
Backend: Thread/Answer/Vote models and routes, audience-tag enforcement, vote upsert and score aggregation, Event + EventRegistration + date-window logic, admin stats endpoint, Sponsor model/routes.
Frontend: App shell/layout, boards list, thread page with answers, ask/answer forms, vote buttons, audience-tag filter, Events page with register button and admin stats view, Sponsored strip, Tailwind design system and shared UI components.
Depends on Part A only for the middleware above; until it lands, Person B uses a stub `verifyJwt` that reads a fake user from a header.

### Shared (do together first, about half a day)
1. Create repo, scaffold `client/` + `server/`, ESLint/Prettier, `.env.example`, MongoDB Atlas cluster.
2. Agree the data models and API table above (this document is the contract); put shared TS types in `server/src/types` and mirror them in `client/src/types`.
3. Git rules: branch per feature, PR into `main`, the other person reviews.

### Suggested timeline
- Week 1: shared setup + models; A builds auth/register/login, B builds layout + threads CRUD (stub auth).
- Week 2: A: ID upload, AI check, admin approval; B: answers, votes, tag enforcement.
- Week 3: A: moderation + restrictions; B: events, sponsor strip, stats.
- Week 4: integrate, remove stubs, end-to-end testing, deploy, Phase II report/demo.

## Verification
- Postman collection per slice; manual checks of each rule: wrong e-mail domain rejected, AI score >90 rejected, pending user cannot log in, teacher-only thread hidden from students, double vote does not double count, profane post blocked + 1-min timeout, second offence → 1-day restriction and deleted post, event register outside dates refused, non-admin API responses contain no phone/USN/real name.
- Seed script + a final end-to-end walkthrough: register → admin approves → post → vote → profanity strike → event registration.
