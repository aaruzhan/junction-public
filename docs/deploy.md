# Deploying your own

The website needs two free services: **Supabase** (database) and a static host. These steps use
**Vercel**, which builds the site from this repository on every push.

## 1. Database (Supabase)

1. Create a project at [supabase.com](https://supabase.com).
2. In **SQL Editor**, run each file in [`supabase/migrations/`](../supabase/migrations) in order.
3. **Authentication → Providers**: enable **Anonymous sign-ins**.
4. Recommended before a public launch: enable **CAPTCHA** (Cloudflare Turnstile) in the same section, and
   set `TURNSTILE_SITE_KEY` (step 2).

## 2. Website (Vercel)

1. Import the repository into [Vercel](https://vercel.com). `vercel.json` already sets the build
   command (`npm run build`) and the output folder (`dist/web`).
2. **Settings → Environment Variables**: add the values from [`.env.example`](../.env.example). At least
   `SUPABASE_URL` and `SUPABASE_ANON_KEY` (Supabase → Project Settings → API).
3. Deploy. Optionally turn on **Analytics** in the Vercel project for cookie-free visit counts.

> If the Supabase variables are missing, the site still builds and loads, but in offline mode: visitors'
> marks are not shared.

## 3. Become an admin

Open your site, click **Stats**, copy **Your id**, and run in the Supabase SQL editor:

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
`dist/web/`. Set `SITE_URL` so link previews point at the right address.
