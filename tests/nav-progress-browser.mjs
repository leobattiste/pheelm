// The loading line: tapping a link to another page draws a white line along the top of the screen,
// from left to right, and it clears once the new page is in place. (The bottom tab bar it used to
// sit on was replaced by the header in #198.)
// Run against a started server: BASE_URL=http://localhost:3000 node tests/nav-progress-browser.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://localhost:3000';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${base}/films`, { waitUntil: 'networkidle' });
  const line = page.locator('.nav-progress.is-top').first();
  assert.equal(await line.count(), 1, 'the page has a loading line');
  const fit = await line.evaluate(el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return { display: s.display, position: s.position, top: r.top, width: Math.round(r.width), height: r.height, opacity: s.opacity }; });
  assert.equal(fit.display, 'block', 'shown on site pages');
  assert.equal(fit.position, 'fixed', 'pinned to the screen');
  assert.equal(fit.top, 0, 'along the top edge');
  assert.equal(fit.width, 390, 'edge to edge');
  assert.equal(fit.height, 1, 'a hairline');
  assert.equal(fit.opacity, '0', 'hidden while nothing loads');

  // Tapping a link to another page starts the line; the new page clears it.
  await page.evaluate(() => {
    window.__navStates = [];
    new MutationObserver(() => window.__navStates.push(document.documentElement.dataset.nav ?? '')).observe(document.documentElement, { attributes: true, attributeFilter: ['data-nav'] });
  });
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await page.locator('.menu-sections a[href="/directors"]').click();
  await page.waitForURL(`${base}/directors`);
  await page.waitForFunction(() => !document.documentElement.dataset.nav, null, { timeout: 5000 });
  const states = await page.evaluate(() => window.__navStates);
  assert(states.includes('loading'), `a tap starts the line (${states})`);
  assert(states.includes('done'), `the new page finishes it (${states})`);

  // While loading, the line shows and grows from the left.
  await page.evaluate(() => { document.documentElement.dataset.nav = 'loading'; });
  await page.waitForTimeout(800);
  const loading = await line.evaluate(el => { const s = getComputedStyle(el); return { opacity: s.opacity, p: parseFloat(s.getPropertyValue('--nav-p')), image: s.backgroundImage }; });
  assert.equal(loading.opacity, '1', 'visible while loading');
  assert(loading.p > 0 && loading.p < 88, `filled from the left, partway (${loading.p}%)`);
  assert.match(loading.image, /transparent|rgba\(0, 0, 0, 0\)/, 'soft ends, not a hard cut');
  if (process.env.NAV_SCREENSHOT) await page.screenshot({ path: process.env.NAV_SCREENSHOT });
  await page.evaluate(() => { delete document.documentElement.dataset.nav; });

  // Same page: nothing to load, no line.
  await page.evaluate(() => document.querySelector('.menu-sections a[href="/directors"]').click());
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.nav ?? ''), '', 'no line for the page you are on');

  // The landing page shows the same line along the top of the screen.
  await page.goto(`${base}/`, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('.nav-progress.is-top').first().evaluate(el => getComputedStyle(el).display), 'block', 'top line on the landing page');
  console.log('PASS: loading line runs along the top of the screen from the left and clears when the page arrives.');
} finally {
  await browser.close();
}
