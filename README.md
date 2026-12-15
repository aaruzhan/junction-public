# Junction / Public

A collective, virtual wall after Richard Serra's *Junction* (2011) at the Almaty Museum of Arts.
Visitors walk through a simplified homage to the sculpture in the browser and leave marks on the steel.
Everyone's marks build up into one shared artwork.

> The 3D form is an abstracted "after Serra" labyrinth, not a replica. The project is non-commercial and
> not affiliated with the museum or the Serra estate. Before a public launch with the museum, get
> permission through them.

## What's included

| Step from the plan | Where |
|---|---|
| Model the plates (curved, torqued weathering steel) | `src/sculpture.js` (procedural); `npm run export-glb` writes `dist/junction-after-serra.glb` to open in Blender |
| Walk + draw in the browser (Three.js) | `src/main.js`, `src/controls.js`, `src/paint.js` |
| Shared storage | `src/storage/` — `artifact.js` (Claude artifact prototype), `supabase.js` (public site), `local.js` (offline fallback) |
| Moderation | Review window before marks go public, Report button, auto-hide after 3 reports, admin Remove tool, Moderate panel (hide/unhide, go to mark, change review window) |
| Pitch evidence | Stats panel (marks, participants, cities, quotes), time-lapse replay, view from above, PNG snapshot, CSV export (admin) |
| Launch text in Kazakh, Russian, English | UI: `src/i18n.js`; press text: `PRESS.md` |
| Hosting | `vercel.json` + `supabase/schema.sql` |

## Controls

- Move: WASD / arrow keys (Shift to walk faster), or the joystick on phones
- Look: drag
- Draw: press **Draw** (or `2`), walk within 3 m of a wall, drag on it. Marker, spray and chalk brushes; 9 colours; size slider.
- Undo your last mark: **Undo my last**, `u`, or Ctrl/Cmd+Z
- Report: press **Report** (or `3`) and tap a mark
- Admins: **Remove** tool and **Moderate** panel

## Two ways to run it

### 1. Closed test: the Claude artifact (already published)

`dist/artifact/index.html` is published as a Claude artifact with a shared database. Good for a first
round with friends and classmates:

- People in your organisation, and people you invite as **Contributor**, can draw.
- Viewers and outside visitors via a public link can walk and look, but not draw.
- You (owner) and Editors get the Moderate panel.

### 2. Public launch: your own site (Vercel + Supabase)

Anyone can draw without an account (anonymous sign-in).

1. Create a free project at supabase.com.
2. SQL editor → paste and run `supabase/schema.sql`.
3. Authentication → Providers → enable **Anonymous sign-ins**. Turn on CAPTCHA (Turnstile) there too
   before launch, to slow down bots.
4. Push this folder to GitHub, import it into Vercel, and set the environment variables from
   `.env.example` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `DELAY_MINUTES`). Vercel runs `npm run build`
   and serves `dist/web`.
5. Open the site, click **Stats**, copy "Your id", then in the SQL editor run
   `insert into admins values ('<your-id>');` and reload. You now see **Moderate** and **Remove**.

The server enforces the review window, a rate limit (60 marks per 10 minutes per person) and
auto-hiding after 3 reports. All three are editable in the `app_config` table.

Local build: `npm install && npm run build`, then open `dist/web/index.html` (without Supabase settings
it falls back to offline mode).

## Launch version (December 2026)

- **Near real-time:** new marks reach everyone instantly via Supabase Realtime (`supabase/migration-002-realtime.sql`, run once). The review window defaults to 0 and can be raised from the Moderate panel at any time.
- **Moderation for instant posting:** reports auto-hide after 3; admins can Hide, Restore, or **Ban** (two clicks: hides everything that person drew and blocks new marks).
- **About & privacy** panel in kk/ru/en (`#about` link). Set `CONTACT` at build time to show a contact line.
- **Share previews:** Open Graph tags + `og.png` (upload it next to `index.html`). Set `SITE_URL` if the domain changes.
- **Visit counts:** cookie-free Vercel Web Analytics (enable it in the Vercel project → Analytics).
- **Bots (optional):** set `TURNSTILE_SITE_KEY` and enable CAPTCHA (Turnstile) in Supabase → Authentication.
- **Sandbox simulation:** `node sim/server.mjs` then `node sim/run.mjs` runs 13 scripted visitors against a local copy.

## Data model

A mark is `{ id, f: face, c: colour, w: width cm, b: brush, p: [x0,y0,x1,y1,…] in cm on the face, t }`.
There are 16 paintable faces (8 plates × 2 sides). Marks are vectors, not pixels, so the wall can be
re-rendered at any resolution — for prints, a projection in the museum, or a later high-res version.

## Tests

`npm test` runs headless-browser tests against an in-memory mock of the artifact database: walking,
drawing, the profile prompt, stats, time-lapse, the review delay, auto-hide after reports, admin hiding,
and rejection of malformed marks.

## Before launch

- Have a native speaker check the Kazakh text (`src/i18n.js`, `PRESS.md`).
- Decide your moderation stance (the review window can be 0 for "everything shows, flag afterwards").
- Collect evidence for the museum: CSV export, time-lapse screen recordings, quotes from the Stats panel.
