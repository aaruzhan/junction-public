import { createRequire } from 'node:module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
await page.goto('file:///tmp/t.html');
await page.waitForTimeout(2500);
await page.screenshot({ path: 'test/m-1.png' });
await page.tap('#btnEnter');
await page.waitForTimeout(400);
await page.tap('[data-mode="draw"]');
await page.waitForTimeout(400);
await page.screenshot({ path: 'test/m-2.png' });
await browser.close();
