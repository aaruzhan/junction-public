# Multi-visitor sandbox

Runs many scripted visitors at the same time against a local stand-in for the Claude artifact runtime
(shared database, presence, access rules), to see how the wall behaves with a crowd: concurrent drawing,
reports, moderation, late joiners and the time-lapse.

```sh
npm run build
npm run sim                 # terminal 1: sandbox server on http://localhost:8787
node sim/run.mjs            # terminal 2: 13 visitors draw, report and moderate for a few minutes
node sim/final.mjs          # optional: screenshots and a time-lapse video of the result
```

Screenshots, videos and a JSON report are written to `sim/out/` (ignored by git). This is a heavy job: each
visitor is a headless browser with software 3D rendering.

| File | Role |
|---|---|
| `server.mjs` | Serves `dist/artifact/index.html` plus the shared test database and presence room |
| `mock-client.js` | In-page stand-in for the artifact runtime, talking to `server.mjs` |
| `run.mjs` | The scripted visitors |
| `shapes.mjs` | Single-stroke lettering and drawings the visitors use |
| `final.mjs` | Final captures |

The visitors drive the app through `window.__junction.sim`, which `main.js` only installs when the page
sets `window.__JUNCTION_SIM` before loading.
