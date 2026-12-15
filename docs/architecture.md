# Architecture

## Overview

Junction / Public is a static, single-page app. `build.mjs` bundles the JavaScript with esbuild and inlines
it, together with the CSS, into `src/template.html`, so each build target is **one HTML file** with no other
assets (apart from the optional `og.png` preview image).

| Target | Entry | Storage | Output |
|---|---|---|---|
| Website | `src/entry-web.js` | Supabase (`src/storage/supabase.js`) | `dist/web/index.html` |
| Claude artifact | `src/entry-artifact.js` | artifact database (`src/storage/artifact.js`) | `dist/artifact/index.html` |

Both targets fall back to `src/storage/local.js` (the browser's localStorage) if their backend is not
available, for example when Supabase settings are missing.

## Modules

| File | Responsibility |
|---|---|
| `main.js` | Wires everything together: the Three.js scene, pointer and keyboard input, drawing, panels, time-lapse, presence |
| `sculpture.js` | Builds the 8 curved, leaning plates procedurally; each has 2 paintable faces (16 in total), with collision lines and procedural textures |
| `paint.js` | Draws marks on each face's canvas (marker, spray, chalk); validates marks coming from storage (`cleanStroke`) |
| `controls.js` | First-person walking, collision with the plates, touch joystick |
| `visibility.js` | Decides whether the current visitor sees a mark |
| `cities.js`, `format.js` | Stats and export helpers |
| `config.js` | Constants and the build-time `window.JUNCTION_CONFIG` |
| `i18n.js` | All interface text in Kazakh, Russian and English |

`visibility.js`, `cities.js`, `format.js` and the pure parts of `paint.js` don't touch the DOM, so they are
covered by fast unit tests in `test/unit/`. The rest is covered by browser tests in `test/e2e/`.

## Data model

A mark (stroke) is:

```js
{
  id: 'mxgapfejyd25ps',      // random, unique per author
  f: 10,                     // face 0–15 (plate × 2 + side)
  c: '#e23b2e',              // colour
  w: 4,                      // width in cm
  b: 0,                      // brush: 0 marker, 1 spray, 2 chalk
  p: [547, 169, 547, 188],   // points x0, y0, x1, y1, … in cm on the face (x along the plate, y up)
  t: 1796830868539,          // created, ms since epoch
}
```

Its key is `author/id`. Spray and chalk dots come from a random generator seeded with the mark's id, so
every visitor sees exactly the same mark.

## Storage adapters

Each adapter is an async factory `create…Adapter(config)` that resolves to `null` (not available) or to:

```js
{
  kind: 'supabase' | 'artifact' | 'local',
  me: { id, isAdmin, canWrite, hasProfile },   // may change later, e.g. after a sign-in retry
  start(handlers) → stop,   // calls handlers.strokes(Map), hidden(Set, restored), reports(Map, mine),
                            // people(list), participants(n), banned(Set), here(n), config({ delayMs }),
                            // status('ok'|'slow'|'error')
  addStroke(stroke), deleteMyStroke(id), report(key),
  setHidden(key, hidden), banAuthor(author), setConfig({ delayMs }),   // admin only
  saveProfile({ city, quote, lang }),
  deleteMyData(),           // erase this visitor's marks, reports and profile
  refreshPeople?(),         // optional: load profiles on demand (Stats panel) instead of pushing them
}
```

Profiles in `people(list)` have `{ city, quote, lang, t }`; adapters may add `id`, but the Supabase one
doesn't, so the public can't link a comment to a person or their marks.

The Supabase adapter loads everything once (from the cached `/api/snapshot` when available), then asks
only for what changed since (`updated_at > last seen`), using Realtime for instant updates and slower
polling as a safety net. See [deploy.md](deploy.md#how-much-traffic-each-visitor-makes).

```js
```

To add a backend, write a new adapter in `src/storage/` and a new entry file that passes it to `start()`.

## Security model (website)

The browser is not trusted. Supabase row-level security, defined in `supabase/migrations/`, enforces who
may read and write what: the review window, rate limit, auto-hide after reports, admin-only moderation and
bans. `supabase/tests/rules.sql` checks these rules in CI. The client-side checks in `visibility.js` only
mirror them so the interface reacts immediately. See [SECURITY.md](../SECURITY.md) for known limitations.
