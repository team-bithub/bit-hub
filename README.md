<div align="center">

<img src="docs/images/logo.png" alt="BIT HUB logo" width="88" />

# BIT HUB

**A Q&A community for Bangalore Institute of Technology, where every member is verified.**

Students, teachers and alumni ask and answer questions, vote on the best answers and sign up for college events. Everyone joins with a photo of their college ID card, which an admin checks before the account opens.

**[Open the live site](https://bit-hub-virid.vercel.app)** · [API reference](docs/API.md) · [Deployment guide](DEPLOY.md) · [Project plan](PLAN.md)

![React 19](https://img.shields.io/badge/React-19-347b23?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-347b23?logo=typescript&logoColor=white)
![Express 5](https://img.shields.io/badge/Express-5-347b23?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-347b23?logo=mongodb&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-347b23?logo=vercel&logoColor=white)

<img src="docs/images/02-boards.png" alt="The Boards page: a sponsored strip, board filters, search and a list of questions with votes and answer counts" width="860" />

</div>

## Why

College Q&A usually happens in crowded WhatsApp groups, where anyone can join, answers get buried and nobody knows who is speaking. BIT HUB keeps it to verified members of the college, shows each person's role next to their name, and keeps the most useful answers on top.

## Features

### Verified sign-up

<img src="docs/images/signup.gif" alt="Signing up: details, a password typed twice, the college ID card photo, then the request is sent for review" width="720" />

- **Three steps:** who you are (student, teacher or alumni), your details, then a photo of your college ID card.
- **Checks before anything is sent.** The USN format, a 10-digit mobile number, the password typed twice, and whether an account with that USN or e-mail already exists.
- **AI check on the ID card.** [Sightengine](https://sightengine.com) scores how likely the photo is AI-generated or edited. Above 90% the sign-up is refused straight away; otherwise the score goes to the admin.
- **Admin approval.** An admin sees the ID card next to the details and approves or rejects it. A rejected applicant sees the reason when they try to sign in, and can sign up again.
- **Privacy.** Real names, USNs, phone numbers and e-mails are only ever shown to admins. Other members see a display name and a role badge.

### Boards, answers and votes

<p align="center">
<img src="docs/images/03-thread.png" alt="A question with two answers, from an alumnus and a teacher, sorted by votes" width="600" />
&nbsp;
<img src="docs/images/05-mobile.png" alt="The Boards page on a phone" width="190" />
</p>

- **Three boards:** _Everyone_, _Students_ and _Teachers_. Students and alumni read the Students board (alumni can answer there to help juniors with placements); teachers have their own.
- **Anonymous voting.** One up or down vote per member per post, which can be changed. Only totals are shown, and you can't vote on your own posts.
- **Accepted answers.** Whoever asked can mark the answer that solved it: it's pinned to the top with a tick, and the question shows _Solved_ on the board.
- **Bookmarks.** Save any question with one click and find it later under _Saved_ on your profile (only you see it).
- **Search as you type** across titles and questions (partial words count), and a board filter.
- **Deleting.** Authors can delete their own answers at any time, and their own question while it has no answers. Admins can delete anything.
- **Light and dark mode.** A sun/moon button in the top bar (and on the sign-in page) switches theme; the choice is remembered, and until you pick one the site follows your device.
- **Works on phones.**

### Updates without reloading

<img src="docs/images/live.gif" alt="Two people side by side: a student asks a question, a teacher sees it appear and answers, and the answer appears on the student's screen" width="860" />

Open pages check for changes in the background: a question every 10 seconds, lists every 15–30 seconds. There's no spinner, nothing you're typing is touched, and a tab in the background stops checking.

### Keeping it civil

- **Profanity filter.** A post with offensive language is never published. The first offence gives a **1-minute timeout**; a repeat within 30 days restricts the member from posting for **1 day**.
- Admins see every blocked post and can **unfreeze** a member early or extend a restriction.

### Profiles

Every member has a profile page (click your picture in the top bar, or anyone's name on a post) with their role, branch, graduating year, a short bio, skills and interests, and their latest questions and answers with counts of accepted answers and votes received. On your own profile you can change all of these, your display name and your profile picture (cropped to a square in the browser and shown next to your posts). Admins can remove an unsuitable picture. Beside the boards, **Top contributors** ranks the members whose answers got the most upvotes in the last 30 days or of all time.

### Events

<img src="docs/images/04-events.png" alt="The Events page with open, upcoming and past events" width="860" />

Each event shows when and where it takes place, plus a registration window; events are grouped into _open_, _coming up_ and _past_, and admins can edit an event's details at any time. Members register or cancel with one click; the attendee list takes their name and college e-mail from their account, so there's no form to fill. Up to two events can be marked _sponsored_: they carry a “Sponsored by …” badge and are listed first. Admins watch live statistics (registrations by role, per day and the latest sign-ups), see the attendee list with a CSV download, and can register or unregister anyone at any time, even after registration has closed.

### Admin dashboard

<img src="docs/images/admin.gif" alt="An admin approves a sign-up after comparing the ID card, rejects another with a common reason, then bans a member with a reason" width="760" />

| Tab              | What admins do there                                                                                                                                                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Approvals**    | Compare each ID card with the details, see the AI score, approve (optionally as another role) or reject with a reason.                                                 |
| **Users**        | Search members, change roles, **unfreeze**, **ban** (signed out at once, can be undone) or **remove** an account for good (their posts stay, shown as "Deleted user"). |
| **Restrictions** | Members in a timeout or restriction, and the log of blocked posts.                                                                                                     |
| **Events**       | Create and delete events, mark up to two as sponsored, manage attendees (CSV, add/remove any time), live registration statistics.                                      |
| **Sponsor**      | The sponsored strip at the top of the boards, with a preview.                                                                                                          |

<details>
<summary><b>More screenshots</b></summary>

|                                                                                                                  |                                                                                              |
| ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| <img src="docs/images/06-approvals.png" alt="Admin Approvals with an ID card next to the applicant's details" /> | <img src="docs/images/07-users.png" alt="Admin Users with role, ban and remove actions" />   |
| **Approvals:** the ID card next to the details, with the AI score                                                | **Users:** roles, unfreeze, ban and remove                                                   |
| <img src="docs/images/08-restrictions.png" alt="Admin Restrictions with a timed-out member and blocked posts" /> | <img src="docs/images/09-event-stats.png" alt="Admin Events with registration statistics" /> |
| **Restrictions:** timeouts and blocked posts (profanity masked here)                                             | **Events:** live registration statistics                                                     |

The ID cards in these screenshots are drawn samples, not real cards.

</details>

## How it works

```mermaid
flowchart LR
  B["Browser<br/>React + Vite"] -- "/api (same address)" --> F["Vercel Function<br/>Express API"]
  B -- "pages" --> S["Vercel<br/>static files"]
  F --> M[("MongoDB Atlas<br/>data + ID cards in GridFS")]
  F -- "ID card photo" --> AI["Sightengine<br/>AI-image check"]
```

- **One Vercel project** serves the pages and runs the API as a function at `/api`, in the Mumbai region next to the Atlas cluster. See [DEPLOY.md](DEPLOY.md).
- **One set of rules for both sides.** The `shared/` package holds the zod schemas, types and permission rules (who may see, post on or delete what). The server enforces them, and the client uses the same code to validate forms and decide which buttons to show.
- **Sign-in** uses JWTs. The account is reloaded on every request, so a ban, role change or removal takes effect at once.
- **Passwords** are hashed with bcrypt. ID card photos are kept in GridFS and deleted when a sign-up is rejected or an account is removed.

| Layer    | Technology                                                                               |
| -------- | ---------------------------------------------------------------------------------------- |
| Client   | React 19, TypeScript, Vite, Tailwind CSS 4, React Router, Axios, lucide icons            |
| Server   | Node 22, Express 5, Mongoose 9, zod 4, JWT, bcryptjs, multer, express-rate-limit, helmet |
| Data     | MongoDB Atlas (M0), GridFS for ID card photos                                            |
| Services | Sightengine (AI-generated image detection)                                               |
| Tests    | Vitest, Supertest, mongodb-memory-server, Testing Library                                |
| Hosting  | Vercel (static pages + a Node function)                                                  |

## Run it locally

Requires **Node 20.19+ or 22.9+**.

```bash
git clone https://github.com/team-bithub/bit-hub.git
cd bit-hub
npm install
npm run dev:server     # API on http://localhost:4000
npm run dev:client     # in a second terminal: http://localhost:5173
```

**No setup needed.** Without a `server/.env`, the server starts an in-memory database and creates demo accounts, all with the password `Password123`:

| Role            | E-mail                                                            |
| --------------- | ----------------------------------------------------------------- |
| Admin           | `admin@bit-bangalore.edu.in`                                      |
| Student         | `1bi24is901@bit-bangalore.edu.in`                                 |
| Teacher         | `teacher.demo@bit-bangalore.edu.in`                               |
| Alumni          | `alumni.demo@example.com`                                         |
| Pending student | `1bi24is903@bit-bangalore.edu.in` (waiting in the approval queue) |

The data disappears when the server stops. The first start downloads a MongoDB binary (about 780 MB, cached afterwards). To keep data, copy `server/.env.example` to `server/.env`, set `MONGODB_URI` to an Atlas cluster and run `npm run seed` once.

| Command                | What it does                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------- |
| `npm test`             | All tests: server (API against an in-memory MongoDB) and client (pages with Testing Library) |
| `npm run typecheck`    | TypeScript across `shared`, `server` and `client`                                            |
| `npm run build`        | Production build of every package                                                            |
| `npm run create-admin` | Create (or promote) an admin in the database at `MONGODB_URI`, production included           |
| `npm run seed`         | Demo accounts in a real database (refused in production)                                     |

`shared/` is compiled to `shared/dist`, and the root scripts rebuild it first. After changing `shared/src` on its own, run `npm run build -w shared`.

## Deploying

Vercel, MongoDB Atlas and Sightengine, all on free plans. [DEPLOY.md](DEPLOY.md) walks through it in about 30 minutes. Every push to `main` deploys to production.

## Project structure

```
bit-hub/
├── shared/      zod schemas, types, constants and permission rules (@bithub/shared)
├── server/      Express API: routes, middleware, Mongoose models, services, tests
├── client/      React app: pages, components, auth, tests
├── api/         Vercel Function entry (re-exports server/src/serverless.ts)
└── docs/        API reference, Postman collection, Phase II report, README images
```

<details>
<summary><b>Where things are in the client</b></summary>

| Path                                                         | What                                                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/src/App.tsx`                                         | Route map                                                                                                                                   |
| `client/src/lib/api.ts`                                      | Axios instance (`/api`, token attached). Failed calls throw `ApiRequestError` with the server's `code`, `message` and `details`             |
| `client/src/auth/`                                           | `AuthProvider` / `useAuth()` (token in localStorage, user from `/auth/me`), `RequireAuth` (optionally by role)                              |
| `client/src/components/ui/`                                  | Shared building blocks: `Button`, `Input`, `Select`, `Card`, `SectionHeader`, `RoleBadge`, `Alert`, `Spinner`, `TabNav`                     |
| `client/src/layout/`                                         | `AppLayout` (top bar for signed-in pages), `AuthLayout` (login/register)                                                                    |
| `client/src/pages/admin/AdminLayout.tsx`                     | Tabbed `/admin`: Approvals, Users, Restrictions (Part A), Events, Sponsor (Part B)                                                          |
| `client/src/pages/LoginPage.tsx`, `RegisterPage.tsx`         | Sign-in (explains pending/rejected accounts) and the 3-step sign-up: role → details (validated with the shared zod schema) → ID card        |
| `client/src/pages/admin/ApprovalsTab.tsx`                    | Sign-up queue: ID card next to the real details, AI score, approve (optionally as another role) or reject with a reason                     |
| `client/src/pages/admin/UsersTab.tsx`, `RestrictionsTab.tsx` | Member search with inline role changes; restricted members (lift/extend) and the blocked-post log                                           |
| `client/src/pages/boards/`                                   | `/boards` (list, board filter, search, ask form) and `/boards/:id` (answers, voting); `parts.tsx` has `VoteControl` and the sponsored strip |
| `client/src/pages/events/EventsPage.tsx`                     | `/events`: open / coming up / past, one-click register and cancel                                                                           |
| `client/src/pages/admin/EventsTab.tsx`, `SponsorTab.tsx`     | Create and delete events with live registration stats, attendees (`eventParts.tsx`) and sponsors; edit the sponsored strip with a preview   |
| `client/src/lib/posting.ts`                                  | `usePostingBlock()` and error messages for timeouts, restrictions and blocked posts                                                         |
| `client/src/test/`                                           | Vitest + Testing Library (`npm run test -w client`)                                                                                         |

Colours come from the `ink` (text/surfaces) and `accent` (actions) tokens in `client/src/index.css`; role colours live only in `RoleBadge`.

</details>

## API

Every endpoint, error code and convention is in **[docs/API.md](docs/API.md)**. There is also a Postman collection in [`docs/postman/`](docs/postman/) that runs against the local API and checks every status code.

## Team

Built by **Arnav M** ([AlgoWanderer](https://github.com/AlgoWanderer)), **Atul Krishna R** ([KrishAtul](https://github.com/KrishAtul)), **Aryan Kumar** and **Shri Hari V** at Bangalore Institute of Technology, as our mini project.
