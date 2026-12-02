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
npm run typecheck
```

## Auth during development
Until Part A ships real JWT auth, `server/src/middleware/auth.ts` is a dev stub: send the header
`x-dev-user-id: <a user's _id>` to act as that user. The stub refuses every request when `NODE_ENV=production`.

Files marked **PLACEHOLDER, owned by Part A** (`middleware/auth.ts`, `middleware/restriction.ts`,
`services/moderation.ts`) keep their exported signatures when replaced, so Part B's routes keep working.

## API so far
| Method | Path | Notes |
|---|---|---|
| GET | `/api/health` | |
| GET | `/api/threads?tag=&q=&page=` | Newest first; only tags the user's role may see |
| POST | `/api/threads` | `{ title, body, tag }` |
| GET | `/api/threads/:id` | Thread + answers (best first) + the user's own votes |
| POST | `/api/threads/:id/answers` | `{ body }` |
