# Contributing to Junction / Public

Thanks for your interest! This is a small art project, so contributions that keep it simple, fast on
phones and welcoming to first-time visitors are the most useful.

## Good places to start

- **Language review.** The interface (`src/i18n.js`) and the press text (`docs/press-kit.md`) are in
  Kazakh, Russian and English. Corrections from native speakers, especially of Kazakh, are very welcome.
- **Accessibility:** keyboard use, screen reader labels, contrast.
- **Performance** on older phones.
- Bugs labelled `good first issue`.

For bigger changes (new features, a different look, a new backend), please open an issue first so we can
agree on the direction. The project has an artistic intent, and not every good idea fits it.

## Setup

You need Node.js 22.9+ (see `.nvmrc`).

```sh
npm install
npm start                       # http://localhost:8080, offline mode
npx playwright install chromium # once, for the browser tests
```

To work against a real database, copy `.env.example` to `.env` and fill in a Supabase project of your own
(see [docs/deploy.md](docs/deploy.md)). Please don't test against the live project.

## Before you open a pull request

```sh
npm run lint
npm test
npm run test:e2e
```

The browser tests render WebGL in software. To see how they fare on a slow CI runner, slow the CPU down:
`E2E_SLOW=6 npm run test:e2e` runs Chromium six times slower. Tests should wait for conditions
(`waitForFunction`, `waitForSelector`), never for fixed times.

- Keep pull requests focused on one change, and explain *why* in the description.
- Add or update tests for behaviour changes. Pure logic belongs in a DOM-free module with a unit test in
  `test/unit/`; user-facing flows go in `test/e2e/`.
- Any new interface text must be added in **all three languages** in `src/i18n.js`. If you can't translate
  it, add the English text to all three and say so in the pull request.
- Database changes go in a **new** numbered file in `supabase/migrations/` (never edit one that has already
  been run), with checks in `supabase/tests/rules.sql`.
- Code style is enforced by Prettier and ESLint (`npm run format` fixes most of it).

## Code of Conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By taking part you agree to follow it.
