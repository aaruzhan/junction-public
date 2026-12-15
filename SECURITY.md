# Security

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Use GitHub's
[private vulnerability reporting](https://github.com/aaruzhan/junction-public/security/advisories/new)
instead. Describe what you found and how to reproduce it. You'll get a reply as soon as possible.

Especially interesting: ways to change or delete other people's marks, bypass the review window, rate
limit or bans, read data that should be private, or run script in other visitors' browsers.

## How the site is protected

- The browser is not trusted. All rules are enforced by Supabase row-level security
  (`supabase/migrations/`) and checked by `supabase/tests/rules.sql` in CI.
- The Supabase URL and anon (publishable) key are built into the page **by design**. They identify the
  project, and all access goes through the row-level security rules.
- Marks from the database are validated again in the browser (`cleanStroke` in `src/paint.js`), and
  visitor text (city, quote) is only ever inserted as text, never as HTML.

## Known limitations

- **Anonymous accounts are cheap.** Anyone can create many anonymous sessions, so the rate limit and
  "auto-hide after 3 reports" can be gamed by one determined person: posting from several sessions, or
  hiding someone else's mark with three reports. Admins can restore and ban. Enabling CAPTCHA (Turnstile)
  for anonymous sign-ins in Supabase makes this much harder.
- **Profile quotes are public immediately** and aren't covered by the review window. Admins can ban
  authors, but can't yet hide a single quote from the interface.
- **Mark authors' anonymous IDs are public.** Each mark carries its author's random ID (that is how
  "undo" and moderation work), so someone could group marks by author. Since migration 004, cities and
  comments are not linked to these IDs in public.
