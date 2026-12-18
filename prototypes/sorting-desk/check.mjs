// Playwright check for the sorting-desk prototype: 390×844 with touch, light/dark, reduced motion
// on/off. Takes screenshots and measures that the rAF loop stops after each interaction.
//   node prototypes/sorting-desk/check.mjs
import { createRequire } from 'node:module';
// CommonJS require, so a global Playwright (NODE_PATH) works too.
const { chromium } = createRequire(import.meta.url)('playwright');
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = pathToFileURL(path.join(dir, 'index.html')).href;
const shots = path.join(dir, 'screenshots');
const browser = await chromium.launch();
const results = [];
let failed = false;

async function touchDrag(page, cdp, from, to, ms, steps = 8) {
  const tp = (p) => [{ x: p.x, y: p.y, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp(from) });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(ms / steps);
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp(p) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Waits until the loop stops, then checks that no frame runs in the next second. */
async function measureRest(page, label) {
  const t0 = Date.now();
  await page.waitForFunction(() => !window.__deskStats.running, null, { timeout: 5000 });
  const settleMs = Date.now() - t0;
  const before = await page.evaluate(() => window.__deskStats.frames);
  await page.waitForTimeout(1000);
  const after = await page.evaluate(() => window.__deskStats.frames);
  const ok = before === after;
  if (!ok) failed = true;
  results.push(`${label}: still ${settleMs} ms after release, ${before} frames so far, idle frames in 1 s: ${after - before}${ok ? '' : '  <-- LOOP DID NOT STOP'}`);
}

const centre = async (page, sel) => {
  const b = await page.locator(sel).boundingBox();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

for (const scheme of ['light', 'dark']) {
  for (const reduced of [false, true]) {
    const tag = `${scheme}${reduced ? '-reduced' : ''}`;
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
      colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('request', (r) => { if (!r.url().startsWith('file:')) errors.push(`network request: ${r.url()}`); });
    const cdp = await context.newCDPSession(page);
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(shots, `${tag}-1-desk.png`) });

    // A gentle nudge on a sure guess (Pyszne.pl, "Pewnie: Restauracje"): the magnet does the rest.
    const top = await centre(page, '.receipt >> nth=0');
    await touchDrag(page, cdp, top, { x: top.x + 4, y: top.y - 26 }, 90);
    if (!reduced) {
      await page.waitForTimeout(260);
      await page.screenshot({ path: path.join(shots, `${tag}-2-in-flight.png`) });
    }
    await measureRest(page, `${tag} nudge on a sure guess`);
    const toast = await page.locator('#toast-text').textContent();
    results.push(`${tag}: toast "${toast}", counter "${await page.locator('#count-sorted').textContent()}"`);
    await page.screenshot({ path: path.join(shots, `${tag}-3-caught.png`) });

    // A hard flick of an ambiguous/likely receipt towards the bottom-left corner.
    const next = await centre(page, '.receipt >> nth=0');
    await touchDrag(page, cdp, next, { x: next.x - 60, y: next.y + 70 }, 70);
    await measureRest(page, `${tag} hard flick`);
    results.push(`${tag}: after flick "${await page.locator('#toast-text').textContent()}"`);

    // Undo, then long press for the sheet.
    await page.locator('#toast-undo').tap().catch(() => {});
    await measureRest(page, `${tag} undo`);
    const r = await centre(page, '.receipt >> nth=-1');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, id: 1 }] });
    await page.waitForTimeout(650);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shots, `${tag}-4-sheet.png`) });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // The list alternative.
    await page.locator('#view-toggle').tap();
    await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(shots, `${tag}-5-list.png`), fullPage: true });

    if (errors.length) { failed = true; results.push(`${tag} ERRORS: ${errors.join(' | ')}`); }
    await context.close();
  }
}
await browser.close();
console.log(results.join('\n'));
process.exit(failed ? 1 : 0);
