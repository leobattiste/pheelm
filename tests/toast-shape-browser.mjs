// Toasts: one line of text is a pill; wrapped text gets the rounded corners of cards and modals.
// Search occupies the fourth main tab; visitors sign in through the expanded menu.
// Run against a started server: BASE_URL=http://localhost:3000 node tests/toast-shape-browser.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const base = process.env.BASE_URL || 'http://localhost:3000';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${base}/films`, { waitUntil: 'networkidle' });
  const show = (message) => page.evaluate((m) => window.dispatchEvent(new CustomEvent('pheelm:toast', { detail: { message: m, kind: 'success', duration: 20000 } })), message);
  const radius = async () => {
    await page.waitForTimeout(400);
    return page.locator('.toast').last().evaluate(el => ({ radius: parseFloat(getComputedStyle(el).borderTopLeftRadius), height: el.getBoundingClientRect().height, multi: el.classList.contains('is-multiline') }));
  };
  await show('Saved.');
  const one = await radius();
  assert(!one.multi && one.radius > 100, `one line is a pill ${JSON.stringify(one)}`);
  await show('This watchlist was saved, and everyone who follows it will see the films you added in their feed tomorrow.');
  const many = await radius();
  assert(many.multi && many.radius === 20, `wrapped text gets card corners ${JSON.stringify(many)}`);

  // The header menu lists Explore, Films, Watchlists and Directors; signed out, it offers Sign in.
  await page.getByRole('button', { name: 'Open menu', exact: true }).click();
  await page.waitForSelector('.menu-sheet[open]');
  for (const href of ['/explore', '/films', '/watchlists', '/directors']) assert.equal(await page.locator(`.menu-sheet .menu-sections a[href="${href}"]`).count(), 1, `menu links to ${href}`);
  const items = await page.locator('.menu-sheet .menu-account').innerText();
  assert(items.includes('Sign in') && !/early access/i.test(items), `menu offers only Sign in: ${items}`);
  console.log('PASS: one-line toasts are pills, wrapped toasts get card corners; signed out, the menu offers only Sign in.');
} finally {
  await browser.close();
}
