# Changelog

## Unreleased: open-source release

- Repository restructured for open source: source code instead of build output, documentation, issue
  templates and CI.
- `main.js` split up: visibility rules, city grouping and CSV export are now separate, tested modules.
- Real tests: unit tests (`npm test`), browser tests with assertions (`npm run test:e2e`), and database
  rule checks (`supabase/tests/rules.sql`), all run in GitHub Actions.
- Database migration `003_harden.sql`: visitors can only delete their own marks (before, they could also
  change other columns of their own marks, including the timestamp, which got around the rate limit);
  banned visitors can no longer report marks or edit their profile.
- The build keeps the licence notices of bundled libraries, detects the site URL on Vercel, and only adds
  Vercel Analytics when deployed on Vercel.
- `npm start` serves the site locally.

## December 2026: public launch

- Near real-time: new marks reach everyone instantly via Supabase Realtime. The review window defaults
  to 0 and can be raised from the Moderate panel.
- Moderation for instant posting: reports auto-hide a mark after 3; admins can hide, restore or ban.
- About & privacy page in Kazakh, Russian and English.
- Link previews (Open Graph image), loading screen, message for browsers without 3D support, mobile fixes.
- Cookie-free visit counts (Vercel Web Analytics); optional CAPTCHA (Cloudflare Turnstile).
- Multi-visitor sandbox simulation (`sim/`).

## November 2026: first version

- Procedural "after Serra" labyrinth, first-person walking and drawing with marker, spray and chalk.
- Claude artifact prototype with a shared database; Supabase backend for the public website.
- Review window, reports, auto-hide, admin moderation, stats, time-lapse and CSV export.
- `.glb` export of the sculpture for Blender.
