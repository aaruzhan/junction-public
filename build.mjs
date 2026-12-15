// Bundles everything into ONE self-contained HTML file per target.
//   node build.mjs            -> dist/artifact/index.html and dist/web/index.html
// The web build reads SUPABASE_URL, SUPABASE_ANON_KEY, DELAY_MINUTES (default 0), CONTACT, TURNSTILE_SITE_KEY, SITE_URL.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';

const tpl = readFileSync('src/template.html', 'utf8');
const css = readFileSync('src/style.css', 'utf8');

async function bundle(entry) {
  const r = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2020',
    write: false,
    legalComments: 'none',
  });
  return r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
}

function page(js, config, meta = '') {
  const cfg = config
    ? `<script>window.JUNCTION_CONFIG=${JSON.stringify(config).replace(/</g, '\\u003c')};</script>`
    : '';
  return tpl
    .replace('/*CSS*/', () => css)
    .replace('<!--CONFIG-->', () => cfg)
    .replace('<!--META-->', () => meta)
    .replace('/*JS*/', () => js);
}
const esc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

mkdirSync('dist/artifact', { recursive: true });
mkdirSync('dist/web', { recursive: true });
writeFileSync('dist/artifact/index.html', page(await bundle('src/entry-artifact.js')));
const env = process.env;
const webCfg = {
  supabaseUrl: env.SUPABASE_URL || '',
  supabaseAnonKey: env.SUPABASE_ANON_KEY || '',
  delayMs: Number(env.DELAY_MINUTES || 0) * 60000,
  contact: env.CONTACT || '',
  turnstileSiteKey: env.TURNSTILE_SITE_KEY || '',
};
const site = (env.SITE_URL || 'https://junction-public.vercel.app').replace(/\/$/, '');
const title = 'Junction / Public';
const desc =
  'Оставьте свой след на виртуальной стене по мотивам скульптуры Ричарда Серры «Junction» — коллективное произведение жителей Алматы и не только. · Ричард Серраның «Junction» мүсіні негізіндегі ортақ қабырғаға өз ізіңізді қалдырыңыз.';
const meta = [
  `<meta property="og:type" content="website">`,
  `<meta property="og:title" content="${esc(title)}">`,
  `<meta property="og:description" content="${esc(desc)}">`,
  `<meta property="og:url" content="${esc(site)}/">`,
  `<meta property="og:image" content="${esc(site)}/og.png">`,
  `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">`,
  `<meta name="twitter:card" content="summary_large_image">`,
  `<meta name="theme-color" content="#e7e3dd">`,
  `<script defer src="/_vercel/insights/script.js"></script>`, // cookie-free visit counts (enable Web Analytics in Vercel)
].join('\n');
writeFileSync('dist/web/index.html', page(await bundle('src/entry-web.js'), webCfg, meta));
if (existsSync('assets/og.png')) copyFileSync('assets/og.png', 'dist/web/og.png');
console.log('built dist/artifact/index.html and dist/web/index.html');
