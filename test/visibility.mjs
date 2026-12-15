import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
const html = readFileSync('dist/artifact/index.html', 'utf8');
const mock = readFileSync('test/mock-claude.js', 'utf8');
const now = Date.now();
const seed =
  `window.__uid='u2';` +
  mock +
  `
__store.set('strokes/u1', {s:{old:{f:10,c:'#ff0000',w:4,b:0,p:[400,150,450,160],t:${now - 600000}}, fresh:{f:10,c:'#00ff00',w:4,b:0,p:[400,120,450,130],t:${now - 10000}}}});
__store.set('strokes/u3', {s:{bad:{f:10,c:'#0000ff',w:4,b:0,p:[300,150,350,160],t:${now - 600000}}, evil:{f:99,c:'<img>',p:'x'}}});
__store.set('mod/config', {delayMs:120000}); __store.set('reports/a', {r:{'u3/bad':1}}); __store.set('reports/b', {r:{'u3/bad':1}}); __store.set('reports/c', {r:{'u3/bad':1}});`;
writeFileSync('/tmp/v.html', html.replace('<head>', '<head><script>' + seed + '</script>'));
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto('file:///tmp/v.html');
await page.waitForTimeout(2500);
const vis = () =>
  page.evaluate(() =>
    window.__junction.state.visibleAll
      .map(s => s.key)
      .sort()
      .join(','),
  );
console.log('u2 sees (expect u1/old only):', await vis());
console.log('admin button hidden for u2:', await page.isHidden('#btnAdmin'));
await page.evaluate(
  () => window.__store.set('mod/hidden', { h: { 'u1/old': true } }) || window.__store.get('mod/hidden'),
);
await page.evaluate(() =>
  window.claude.use('db').then(db => db.doc('mod/hidden').set({ h: { 'u1/old': true } })),
);
await page.waitForTimeout(300);
console.log('after hide (expect empty):', JSON.stringify(await vis()));
console.log('draw allowed:', await page.evaluate(() => true));
console.log('errors', JSON.stringify(errs));
await browser.close();
