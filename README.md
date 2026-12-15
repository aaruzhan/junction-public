# Junction / Public

**A shared virtual wall after Richard Serra's *Junction* (2011). Walk through it in your browser and leave your mark.**

[![CI](https://github.com/aaruzhan/junction-public/actions/workflows/ci.yml/badge.svg)](https://github.com/aaruzhan/junction-public/actions/workflows/ci.yml)

**Live:** https://junction-public.vercel.app · Kazakh, Russian, English

![Visitors' marks on the steel walls](assets/og.png)

In September 2025, a week after the Almaty Museum of Arts opened, writing appeared on Richard Serra's
sculpture *Junction*. The city was outraged. This project asks a different question: what if everyone
had a wall?

*Junction / Public* is a first-person 3D space with curved, leaning steel plates. Visitors walk through it
on a phone or computer and draw on the walls with a marker, spray or chalk. Every mark is saved and shown
to everyone, so over time the walls become one collective artwork.

> The sculpture here is a simplified, abstracted homage, not a replica. This is an independent,
> non-commercial project, not affiliated with the Almaty Museum of Arts or the estate of Richard Serra.

## Features

- **Walk and draw** in 3D with WASD/arrows or a touch joystick. You have to walk up to a wall to draw on it.
- **Shared in real time.** New marks reach everyone instantly (Supabase Realtime), with a "N here now" counter.
- **No accounts.** Visitors get an anonymous ID so they can undo their own marks.
- **Moderation:** an optional review window, reports, auto-hide after 3 reports, and admin hide, restore
  and ban tools.
- **For exhibitions and pitches:** stats (marks, participants, cities, quotes), a time-lapse replay, a
  view from above, PNG snapshots and CSV export.
- **Three languages:** Kazakh, Russian and English.
- **Vector marks.** Strokes are stored as points, not pixels, so the wall can be re-rendered at any
  resolution for prints or projection.

## Controls

| | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys (Shift to go faster) | joystick, bottom left |
| Look | drag | drag |
| Draw | **Draw** or `2`, walk within 3 m of a wall, drag on it | same |
| Undo your last mark | **Undo my last**, `u`, or Ctrl/Cmd+Z | button |
| Report a mark | **Report** or `3`, then tap the mark | same |

## Quick start

You need [Node.js](https://nodejs.org) 22.9 or newer.

```sh
git clone https://github.com/aaruzhan/junction-public.git
cd junction-public
npm install
npm start          # builds and serves http://localhost:8080
```

Without database settings the site runs in **offline mode**: everything works, but marks stay in your
browser. To share marks, connect a Supabase project; see [Deploying your own](docs/deploy.md).

## Commands

| Command | What it does |
|---|---|
| `npm start` | Build and serve the web version on http://localhost:8080 |
| `npm run build` | Build `dist/web/index.html` (website) and `dist/artifact/index.html` (Claude artifact) |
| `npm test` | Unit tests (fast, no browser) |
| `npm run test:e2e` | Browser tests in headless Chromium (run `npx playwright install chromium` once) |
| `npm run lint` | ESLint and Prettier checks |
| `npm run format` | Format all files with Prettier |
| `npm run export-glb` | Export the sculpture to `dist/junction-after-serra.glb` for Blender |
| `npm run sim` | Start the multi-visitor sandbox (see [`sim/`](sim/README.md)) |

## How it works

```
src/
  main.js            app: scene, input, drawing, panels, time-lapse
  sculpture.js       the procedural plates, collision lines, rust and floor textures
  paint.js           rendering marks onto each wall, and validating marks from storage
  controls.js        first-person walking and the touch joystick
  visibility.js      who sees which mark (review window, reports, bans)
  cities.js          grouping visitors' cities for the stats
  i18n.js            all interface text in kk / ru / en
  storage/           one adapter per backend: supabase.js, artifact.js, local.js
api/snapshot.js      Vercel function: cached first load of all public marks
supabase/            database migrations and row-level security tests
test/                unit tests (node:test) and browser tests (Playwright)
sim/                 sandbox that runs many scripted visitors at once
```

The build bundles everything into a single self-contained HTML file. The storage backend is chosen at
build time: the website uses Supabase, and the Claude artifact build uses the artifact's shared database.
If neither is available, the app falls back to local storage. See [docs/architecture.md](docs/architecture.md)
for the data model and the storage adapter interface.

## Contributing

Contributions are welcome, especially **reviews of the Kazakh and Russian text**, accessibility fixes and
performance on low-end phones. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and please follow the
[Code of Conduct](CODE_OF_CONDUCT.md). To report a security problem, see [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE).

## Acknowledgements

- Richard Serra's *Junction* (2011) at the Almaty Museum of Arts, which this project responds to.
- [three.js](https://threejs.org) for 3D rendering and [Supabase](https://supabase.com) for the shared database.
- Press and social media text for the launch is in [docs/press-kit.md](docs/press-kit.md).
