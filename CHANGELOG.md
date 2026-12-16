# Changelog

## Unreleased: moving around, seeing others

- Two joysticks on touch screens (walk, look), and flying: up to 9 m for a view from above, over the plates.
- Visitors start at a random spot, sometimes inside the corridors.
- Brush sizes closer to real ones: 0.5–12 cm, 2 cm by default. Migration `005_thinner_old_marks.sql` halves
  the width of marks made before the change.
- **Others** (off by default): other visitors show as small coloured glass spheres on a thin line to the floor, moving about four times a second. On the website only people who turn
  it on share where they are, under a random key per visit; positions are never stored.
- Walk and Draw are the main actions; Report and Remove are behind a small "…". Everyone can remove their
  own marks (not only the last one); moderators can hide anyone's. Reporting your own mark says so.
- Drawings at a more human scale: you draw from at most 2 m (was 3 m), and tapping a far wall stops 1 m from
  it. Migration `006_smaller_old_drawings.sql` shrinks earlier drawings to half size.
- Look almost straight down or up. Arrow keys now turn the head (← → and ↑ ↓); W A S D walk.
- The inner plates no longer cross near the top: all four twist the same way.
- Phones: the intro dialog fits the visible screen and scrolls; hints no longer sit under a thumb.
- A new intro, with a link to Kesha Bashinsky's essay in 98mag.
- Browser tests wait for conditions instead of fixed times; `E2E_SLOW=6` simulates a slow CI runner.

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

### Ready for many visitors

- First load from a cached snapshot (`api/snapshot.js`, a Vercel function); afterwards each visitor only
  asks for what changed. Polling slows to once a minute while Realtime works and pauses in background
  tabs. The full lists of removed marks and of profiles are no longer downloaded every 12 seconds.
- If anonymous sign-in is refused (rate limit, busy network), visitors can still look around, and the site
  retries in the background until drawing works.
- If a phone drops the 3D view, the site offers a reload instead of a frozen picture.

### Privacy

- Migration `004_scale_and_privacy.sql`: cities and comments are no longer public next to an anonymous ID.
- **Delete my data** (About & privacy → Your data) erases your marks, reports, city and comment.
- Your anonymous ID moved from the public Stats panel to About & privacy.
- The privacy text names the services involved (Supabase, Vercel, and Cloudflare when CAPTCHA is on).

### Easier to use

- On phones the header is one row.
- In Draw mode, tapping a wall that is too far walks you up to it; a hint explains how to draw.
- Escape closes dialogs and panels; keyboard focus moves into dialogs and back.
- Screen readers get dialog labels, pressed states of the tool buttons and colour names.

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
