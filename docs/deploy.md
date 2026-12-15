# Deploying your own

The website needs two free services: **Supabase** (database) and a static host. These steps use
**Vercel**, which builds the site from this repository on every push.

## 1. Database (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in [`supabase/migrations/`](../supabase/migrations) in order.
3. **Authentication → Providers**: enable **Anonymous sign-ins**.
4. Recommended before a public launch: enable **CAPTCHA** (Cloudflare Turnstile) in the same section, and
   set `TURNSTILE_SITE_KEY` (step 2).
5. **Authentication → Rate Limits**: check the limit for anonymous sign-ins. It counts per IP address, and
   a school class or museum visitors on the same Wi-Fi share one address. The site keeps retrying in the
   background when sign-in is refused (visitors can look around meanwhile), but a limit that is too low
   means people wait to draw.
6. Check your plan's limits for **Realtime** connections and database egress against the crowd you expect
   (Project Settings → Usage). If Realtime is full, visitors still get new marks, by polling every 15 s.

## 2. Website (Vercel)

1. Import the repository into [Vercel](https://vercel.com). `vercel.json` already sets the build
   command (`npm run build`) and the output folder (`dist/web`).
2. **Settings → Environment Variables**: add the values from [`.env.example`](../.env.example). At least
   `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Supabase → Project Settings → API).
3. Deploy. Optionally turn on **Analytics** in the Vercel project for cookie-free visit counts.

On Vercel, the first load comes from `/api/snapshot` ([`api/snapshot.js`](../api/snapshot.js)): a small
function that reads the public marks and lets Vercel's CDN cache them for 30 seconds. A crowd arriving
at once then costs the database a few queries instead of a full download per visitor. It uses the same
`SUPABASE_URL` and `SUPABASE_ANON_KEY` variables; if it fails, visitors read from Supabase directly.

### How much traffic each visitor makes

| What | When |
|---|---|
| All public marks | once, from the cached snapshot |
| Marks changed or removed since last check | every 60 s while Realtime works, every 15 s otherwise; paused in background tabs |
| New marks | instantly, over Realtime |
| Cities and comments, participant count | only when someone opens Stats, at most once a minute |

> If the Supabase variables are missing, the site still builds and loads, but in offline mode: visitors'
> marks are not shared.

## 3. Become an admin

Open your site, open **About & privacy** (the link in the intro), copy **Your anonymous ID**, and run in the
Supabase SQL editor:

```sql
insert into admins values ('<your-id>');
```

Reload the page. You now have the **Moderate** panel and the **Remove** tool.

## Settings

| Where | Setting |
|---|---|
| `app_config` table (or the Moderate panel) | `delay_seconds` review window, `auto_hide_reports`, `max_strokes_per_10min` |
| Environment variables | see `.env.example` |
| `src/config.js` | drawing reach, colours |

## Other hosts

Any static host works: run `npm run build` with the environment variables set, and publish the contents of
`dist/web/`. Set `SITE_URL` so link previews point at the right address. Without the snapshot function,
each visitor loads all marks from Supabase directly; to use your own cache, set `SNAPSHOT_URL`.
