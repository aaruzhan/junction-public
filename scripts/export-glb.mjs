// node scripts/export-glb.mjs  ->  dist/junction-after-serra.glb
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const r = await build({
  entryPoints: ['scripts/export-entry.js'],
  bundle: true,
  format: 'iife',
  write: false,
});
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
await page.addScriptTag({ content: r.outputFiles[0].text });
await page.waitForFunction(() => window.__glb || window.__glbError, null, { timeout: 30000 });
const b64 = await page.evaluate(() => window.__glb);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/junction-after-serra.glb', Buffer.from(b64, 'base64'));
console.log('wrote dist/junction-after-serra.glb');
await browser.close();
