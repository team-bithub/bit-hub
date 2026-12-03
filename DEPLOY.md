# Deploying BIT HUB

Everything runs on **one Vercel project**: the React pages are static files, and the API runs as a Vercel Function at `/api` on the same address. The database is **MongoDB Atlas** and the AI ID-card check is **Sightengine**. All are on free plans. Budget about 30 minutes the first time, and do the steps in order.

| Piece             | Where                                                   | Config in this repo                       |
| ----------------- | ------------------------------------------------------- | ----------------------------------------- |
| Pages (`client/`) | Vercel, static files                                    | `vercel.json`                             |
| API (`server/`)   | Vercel Function `api/index.mjs`, Mumbai region (`bom1`) | `vercel.json`, `server/src/serverless.ts` |
| Database          | MongoDB Atlas (M0 free cluster)                         | none                                      |
| AI ID-card check  | Sightengine                                             | none                                      |

Keep every secret (database password, JWT secret, Sightengine secret) out of Git, chats and screenshots. Paste them only into the Atlas and Vercel dashboards and your local `server/.env`, which Git ignores.

## 1. Database: MongoDB Atlas

1. Sign in at [cloud.mongodb.com](https://cloud.mongodb.com) and create a project, e.g. `BIT-HUB`. Each project gets one free cluster.
2. **Create a cluster**: choose **Free (M0)**, provider **AWS**, region **Mumbai (ap-south-1)**. That's next to the API's Vercel region, so each database call is quick. If you pick another region, change `regions` in `vercel.json` to the nearest [Vercel region](https://vercel.com/docs/regions).
3. Create the **database user** Atlas offers (or **Database Access** › Add New Database User). Copy the password now.
4. **Database & Network Access** › **IP Access List** › Add IP Address › **Allow access from anywhere** (`0.0.0.0/0`), not temporary. Vercel Functions have no fixed IP address, so Atlas cannot list them; the database password protects it instead.
5. **Connect** › Drivers › Node.js › copy the connection string. Put the password in (no `<` `>`), and add the database name `bithub` before the `?`:

   ```
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/bithub?retryWrites=true&w=majority
   ```

   This is your **`MONGODB_URI`**. If the password contains `@ : / ? # %`, generate a new one without them.

## 2. AI check: Sightengine

1. Create a free account at [sightengine.com](https://sightengine.com). If asked which models you want, tick **AI & deepfake detection** (the API calls it `genai`).
2. Dashboard › **API keys**: copy the **API user** and **API secret**.

The free plan has a monthly limit on checks. If a check fails or the limit is reached, sign-up still goes through with "AI check unavailable" on the admin's approval card, and the admin judges the ID card alone.

## 3. A JWT secret

Sign-in tokens are signed with a secret of at least 32 characters. Generate one on your computer:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copy the output. Changing it later signs everyone out.

## 4. Vercel

1. Sign in at [vercel.com](https://vercel.com) with GitHub. **Add New** › **Project** › import `team-bithub/bit-hub`. If it isn't listed, use **Adjust GitHub App Permissions** to give Vercel the `team-bithub` organisation's `bit-hub` repository.
2. **Framework Preset: Other**. Leave **Root Directory** as the repo root, and leave the build and output settings alone: `vercel.json` sets them.
3. **Environment Variables**: add these five. If Vercel lets you choose environments, tick **Production** only, so preview deployments of pull requests can't reach the real database.

   | Key                      | Value         |
   | ------------------------ | ------------- |
   | `MONGODB_URI`            | from step 1   |
   | `JWT_SECRET`             | from step 3   |
   | `AI_CHECK_PROVIDER`      | `sightengine` |
   | `SIGHTENGINE_API_USER`   | from step 2   |
   | `SIGHTENGINE_API_SECRET` | from step 2   |

   Don't set `VITE_API_URL` or `CLIENT_ORIGIN`: the pages and the API share one address, so neither is needed. The API applies production rules by itself.

4. **Deploy**. The first build takes 2–3 minutes. You get an address like `https://bit-hub.vercel.app`.
5. Open `https://<your-address>/api/health`. It should say `{"ok":true}`. If it says _The server could not start_, open the project's **Logs**: a missing or wrong setting is named there, e.g. `JWT_SECRET: JWT_SECRET must be at least 32 characters`. Fix it under **Settings › Environment Variables**, then **Deployments › ⋯ › Redeploy**.

## 5. Create the first admin

Sign-ups need an admin to approve them, and the demo accounts never exist in production. Create the admin from your own computer against Atlas:

1. In `server/.env` (create it from `server/.env.example`), set `MONGODB_URI` to the Atlas string from step 1.
2. From the repo root:

   ```bash
   npm run create-admin
   ```

   It asks for e-mail, real name, phone and display name, then the password twice at a hidden prompt (it asks again if the two differ). The password needs at least 8 characters, with a letter and a digit. Running it again with the same e-mail resets that account to an active admin with the new password.

3. With `MONGODB_URI` set, `npm run dev:server` also uses Atlas instead of the in-memory database with demo accounts. Put `#` in front of that line when you want the demo database back.

## 6. Check it end to end

On the live site:

1. Sign in as the admin. **Admin › Sponsor**: save a strip, and check that it shows on **Boards**.
2. In a private window, **sign up** as a student with a real-looking ID card photo (4 MB at most). The admin's **Approvals** tab shows it with an AI score, or "AI check unavailable".
3. Approve it, sign in as the student, ask a question and vote. Try a rude word: the post is blocked and a one-minute timeout starts.
4. **Admin › Events**: create an event that's open now, register as the student, and watch the stats.

## Good to know

- **Updates**: every push to `main` deploys to production. Each pull request gets a preview address; with the variables set for Production only, its pages load but its API answers 503.
- **No sleeping**: unlike an always-on free server, a function that hasn't run for a while starts in about a second, then connects to Atlas once and reuses the connection.
- **ID card photos** are limited to 4 MB, because Vercel Functions refuse request bodies over 4.5 MB.
- **Rate limiting** of sign-in counts attempts per running copy of the API. Vercel may run a few copies at busy times, so the limit is looser than 20 per 15 minutes; password hashing still slows guessing down.
