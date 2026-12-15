// Bundles the app into ONE self-contained HTML file per target:
//
//   dist/web/index.html       public website, stores marks in Supabase
//   dist/artifact/index.html  Claude artifact, stores marks in the artifact's shared database
//
// The web build is configured with environment variables (see .env.example).
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';

const env = process.env;

// ---------- site metadata (used for link previews on the web build) ----------
const TITLE = 'Junction / Public';
const DESCRIPTION =
  'Оставьте свой след на виртуальной стене по мотивам скульптуры Ричарда Серры «Junction» — коллективное произведение жителей Алматы и не только. · Ричард Серраның «Junction» мүсіні негізіндегі ортақ қабырғаға өз ізіңізді қалдырыңыз.';
// Absolute site URL for preview images. On Vercel it is detected automatically.
const SITE_URL = (
  env.SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '')
).replace(/\/$/, '');

// ---------- helpers ----------
const template = readFileSync('src/template.html', 'utf8');
const css = readFileSync('src/style.css', 'utf8');
const escapeAttr = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

async function bundle(entry) {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    legalComments: 'eof', // keep the licence notices of bundled libraries (three.js, supabase-js)
  });
  return result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}

function page(js, { config, meta = '' } = {}) {
  const cfg = config
    ? `<script>window.JUNCTION_CONFIG=${JSON.stringify(config).replace(/</g, '\\u003c')};</script>`
    : '';
  return template
    .replace('/*CSS*/', () => css)
    .replace('<!--CONFIG-->', () => cfg)
    .replace('<!--META-->', () => meta)
    .replace('/*JS*/', () => js);
}

function webMeta() {
  const tags = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escapeAttr(TITLE)}">`,
    `<meta property="og:description" content="${escapeAttr(DESCRIPTION)}">`,
    `<meta name="theme-color" content="#e7e3dd">`,
  ];
  if (SITE_URL) {
    tags.push(
      `<meta property="og:url" content="${escapeAttr(SITE_URL)}/">`,
      `<meta property="og:image" content="${escapeAttr(SITE_URL)}/og.png">`,
      `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
      `<meta name="twitter:card" content="summary_large_image">`,
    );
  }
  // Cookie-free visit counts, only when deployed on Vercel (enable Web Analytics in the Vercel project).
  if (env.VERCEL || env.VERCEL_ANALYTICS)
    tags.push(`<script defer src="/_vercel/insights/script.js"></script>`);
  return tags.join('\n');
}

// ---------- build ----------
mkdirSync('dist/artifact', { recursive: true });
mkdirSync('dist/web', { recursive: true });

writeFileSync('dist/artifact/index.html', page(await bundle('src/entry-artifact.js')));

const webConfig = {
  supabaseUrl: env.SUPABASE_URL || '',
  supabaseAnonKey: env.SUPABASE_ANON_KEY || '',
  delayMs: Number(env.DELAY_MINUTES || 0) * 60000,
  contact: env.CONTACT || '',
  turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
  // cached first load (api/snapshot.js); only where that function runs
  snapshotUrl: env.SNAPSHOT_URL || (env.VERCEL && env.SUPABASE_URL ? '/api/snapshot' : ''),
};
writeFileSync(
  'dist/web/index.html',
  page(await bundle('src/entry-web.js'), { config: webConfig, meta: webMeta() }),
);
if (existsSync('assets/og.png')) copyFileSync('assets/og.png', 'dist/web/og.png');

if (!webConfig.supabaseUrl)
  console.log('note: SUPABASE_URL is not set, so the web build runs in offline mode');
console.log('built dist/web/index.html and dist/artifact/index.html');
