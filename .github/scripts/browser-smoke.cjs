const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:4173';
const ROUTES = ['/', '/play.html', '/brain.html', '/arena.html', '/ai-review.html', '/contribute.html', '/articles/', '/articles/homonova-embodiment.html', '/articles/ai-robot-distinction.html'];
const errors = [];

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(BASE);
      if (res.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Local preview server did not start.');
}

async function checkNoHorizontalOverflow(page, route) {
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(80);
    const metrics = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth
    }));
    assert(
      metrics.document <= metrics.viewport + 1 && metrics.body <= metrics.viewport + 1,
      route + ' overflows at ' + width + 'px: ' + JSON.stringify(metrics)
    );
  }
}

(async () => {
  const server = spawn('python3', ['-m', 'http.server', '4173', '--bind', '127.0.0.1'], {
    stdio: 'ignore'
  });
  let browser;
  try {
    await waitForServer();
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.on('pageerror', error => errors.push(error.message));

    // Shared navigation, brand fonts, responsive layout and no cross-page style drift.
    for (const route of ROUTES) {
      await page.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      assert(await page.locator('.site-header .brand').isVisible(), route + ' missing shared HomoNova header');
      assert(await page.locator('#site-nav a').count() >= 6, route + ' missing shared navigation');
      const fontFamilies = await page.locator('h1').first().evaluate(el => getComputedStyle(el).fontFamily);
      assert(fontFamilies.includes('Manrope'), route + ' heading font drifted: ' + fontFamilies);
      await checkNoHorizontalOverflow(page, route);
    }

    // Mobile menu must expand within the header and close with Escape.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/play.html', { waitUntil: 'domcontentloaded' });
    await page.locator('.menu-toggle').click();
    assert(await page.locator('#site-nav').evaluate(el => el.classList.contains('is-open')), 'mobile menu did not open');
    await page.keyboard.press('Escape');
    assert(!(await page.locator('#site-nav').evaluate(el => el.classList.contains('is-open'))), 'Escape did not close mobile menu');
    const headerFlow = await page.evaluate(() => {
      const h = document.querySelector('.site-header').getBoundingClientRect();
      const m = document.querySelector('main').getBoundingClientRect();
      return h.bottom <= m.top + 1;
    });
    assert(headerFlow, 'mobile menu/header overlaps the page content');

    // Homepage: the map track and orbiting spacecraft must be present, plus an embedded brain map.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    assert(await page.locator('.earth-map-track img').count() === 2, 'hero Earth map track is missing');
    assert(await page.locator('.space-orbit-station').count() === 1, 'hero space station is missing');
    assert(await page.locator('.space-orbit-satellite').count() === 1, 'hero satellite is missing');
    assert(await page.locator('[data-brain-map]').isVisible(), 'homepage brain map is missing');
    assert(await page.locator('[data-brain-distance]').isVisible(), 'homepage brain map distance control is missing');
    await page.locator('[data-brain-distance]').fill('85');
    await page.locator('[data-brain-reset]').click();
    assert(await page.locator('[data-brain-distance]').inputValue() === '45', 'brain map reset did not restore distance');
    await page.locator('[data-brain-toggle]').click();
    assert(await page.locator('[data-brain-toggle]').getAttribute('aria-pressed') === 'false', 'brain map motion did not pause');
    await page.locator('[data-brain-map]').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');

    // Full brain page reuses the same shared component and supports reduced-motion defaults.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE + '/brain.html', { waitUntil: 'domcontentloaded' });
    assert(await page.locator('[data-brain-map]').isVisible(), 'full brain map is not visible');
    assert((await page.locator('[data-brain-toggle]').textContent()).includes('Play motion'), 'reduced-motion default should be paused');
    await page.locator('[data-brain-toggle]').click();
    assert((await page.locator('[data-brain-toggle]').textContent()).includes('Pause motion'), 'user could not explicitly start brain-map motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // Quiz: answer all four findings, advance, reset and verify evidence links.
    await page.goto(BASE + '/play.html', { waitUntil: 'domcontentloaded' });
    const answers = ['Grew', 'Shrank', 'Grew', 'It depends'];
    for (let i = 0; i < answers.length; i++) {
      await page.getByRole('button', { name: answers[i], exact: true }).click();
      assert((await page.locator('#quiz-answer').textContent()).trim().length > 40, 'quiz feedback missing for finding ' + (i + 1));
      assert(await page.locator('#quiz-answer a').count() >= 1, 'quiz source link missing for finding ' + (i + 1));
      await page.locator('#quiz-next').click();
    }
    await page.getByRole('button', { name: 'Start again' }).click();
    assert((await page.locator('#quiz-count').textContent()).includes('Finding 1'), 'quiz reset failed');

    await page.getByRole('button', { name: 'Plain chat' }).click();
    assert((await page.locator('#tutor-result').textContent()).includes('48%'), 'plain tutor comparison is missing study figures');
    await page.getByRole('button', { name: 'Tutor that gives hints' }).click();
    assert((await page.locator('#tutor-result').textContent()).includes('127%'), 'hint tutor comparison is missing study figures');

    // Drawing: program continuation, clear and PNG download.
    const drawing = page.locator('#draw-pad');
    const box = await drawing.boundingBox();
    await page.mouse.move(box.x + 35, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 120, box.y + box.height / 2 - 25, { steps: 8 });
    await page.mouse.up();
    await page.getByRole('button', { name: 'Let it start' }).click();
    await page.waitForTimeout(100);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save PNG' }).click();
    const download = await downloadPromise;
    assert(download.suggestedFilename().endsWith('.png'), 'drawing download is not a PNG');
    await page.getByRole('button', { name: 'Clear' }).click();

    // Game arena: RPS updates, Connect Four responds, hints and reset work.
    await page.goto(BASE + '/arena.html', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Rock', exact: true }).click();
    assert((await page.locator('#rps-status').textContent()).includes('Program chose'), 'RPS did not respond');
    await page.getByRole('button', { name: 'Reset scores' }).click();
    assert((await page.locator('#rps-you').textContent()).includes('0'), 'RPS scores did not reset');
    await page.locator('#connect-board button[data-col="3"]').first().click();
    await page.waitForFunction(() => document.querySelectorAll('#connect-board button.ai').length === 1, null, { timeout: 5000 });
    assert(await page.locator('#connect-board button.you').count() === 1, 'Connect Four human move was not drawn');
    await page.getByRole('button', { name: 'Give me a hint' }).click();
    assert((await page.locator('#connect-hint-status').textContent()).includes('Suggestion'), 'Connect Four hint did not appear');
    await page.getByRole('button', { name: 'New game' }).click();
    assert(await page.locator('#connect-board button.you').count() === 0, 'Connect Four reset failed');

    assert.deepEqual(errors, [], 'browser runtime errors: ' + errors.join(' | '));
    console.log('Browser smoke tests passed: homepage, shared layout, 4 responsive widths, menu, Earth map, satellite/station, brain map, reduced motion, quiz, tutor comparison, drawing download, RPS and Connect Four.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
