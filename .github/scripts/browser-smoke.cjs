const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');

const BASE = 'http://127.0.0.1:4173';
const ROUTES = ['/', '/explore.html', '/play.html', '/brain.html', '/questions.html', '/ai-review.html', '/contribute.html', '/updates.html', '/elysia.html', '/articles/', '/articles/homonova-embodiment.html', '/articles/ai-robot-distinction.html', '/articles/embodiment-and-experience.html', '/articles/human-ai-nature-exploration.html', '/homonova-earth-first/404.html'];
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

async function checkNoLayoutOverlaps(page, route, width) {
  const overlaps = await page.evaluate(() => {
    const containers = [...document.querySelectorAll('body *')].filter(parent => {
      const display = getComputedStyle(parent).display;
      return (display === 'grid' || display === 'inline-grid' || display === 'flex' || display === 'inline-flex')
        && parent.children.length > 1;
    });
    const found = [];
    for (const parent of containers) {
      const children = [...parent.children].filter(child => {
        const style = getComputedStyle(child);
        if (style.display === 'none' || style.visibility === 'hidden' || style.position === 'absolute' || style.position === 'fixed') return false;
        const r = child.getBoundingClientRect();
        return r.width > 2 && r.height > 2;
      });
      for (let i = 0; i < children.length; i++) {
        for (let j = i + 1; j < children.length; j++) {
          const a = children[i].getBoundingClientRect(), b = children[j].getBoundingClientRect();
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 3 && overlapY > 3) {
            found.push({
              parent: parent.className?.baseVal || parent.className || parent.tagName.toLowerCase(),
              first: children[i].className?.baseVal || children[i].className || children[i].tagName.toLowerCase(),
              second: children[j].className?.baseVal || children[j].className || children[j].tagName.toLowerCase(),
              overlap: [Math.round(overlapX), Math.round(overlapY)]
            });
          }
        }
      }
    }
    return found.slice(0, 10);
  });
  assert.deepEqual(overlaps, [], route + ' has overlapping grid/flex items at ' + width + 'px: ' + JSON.stringify(overlaps));
}

async function checkHeroDecorations(page, width) {
  const overlaps = await page.evaluate(() => {
    const copy = document.querySelector('.hero-copy')?.getBoundingClientRect();
    if (!copy) return [];
    return [...document.querySelectorAll('.hero-art .spacecraft')].filter(el => {
      const r = el.getBoundingClientRect();
      return Math.min(copy.right, r.right) - Math.max(copy.left, r.left) > 2
        && Math.min(copy.bottom, r.bottom) - Math.max(copy.top, r.top) > 2;
    }).map(el => el.className.baseVal);
  });
  assert.deepEqual(overlaps, [], 'hero spacecraft overlaps headline/copy at ' + width + 'px: ' + overlaps.join(', '));
}

async function checkNoHorizontalOverflow(page, route) {
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(80);
    const metrics = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      overflowers: [...document.body.querySelectorAll('*')].map(node => {
        const r = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        return {
          tag: node.tagName.toLowerCase(),
          className: typeof node.className === 'string' ? node.className : '',
          id: node.id || '',
          left: Math.round(r.left),
          right: Math.round(r.right),
          width: Math.round(r.width),
          position: style.position,
          display: style.display,
          text: (node.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 70)
        };
      }).filter(item => item.width > 0 && (item.right > window.innerWidth + 1 || item.left < -window.innerWidth))
        .sort((a, b) => b.right - a.right).slice(0, 12)
    }));
    assert(
      metrics.document <= metrics.viewport + 1 && metrics.body <= metrics.viewport + 1,
      route + ' overflows at ' + width + 'px: ' + JSON.stringify(metrics)
    );
    await checkNoLayoutOverlaps(page, route, width);
    if (route === '/') await checkHeroDecorations(page, width);
  }
}

(async () => {
  // Mirror the GitHub Pages repository prefix locally so 404.html's absolute asset paths resolve.
  const pagesAlias = path.join(process.cwd(), 'homonova-earth-first');
  if (!fs.existsSync(pagesAlias)) fs.symlinkSync(process.cwd(), pagesAlias, 'dir');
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
      const navLabels = await page.locator('#site-nav a').evaluateAll(links => links.map(link => link.textContent.trim()));
      assert.deepEqual(navLabels, ['Mission', 'Principles', 'Articles', 'Explore', 'Questions', 'AI Review', 'Contribute', 'Elysia', 'Updates', 'Discussion ↗'], route + ' navigation tabs differ from the shared site navigation');
      assert(await page.locator('a[href*="arena.html"]').count() === 0, route + ' still links to the removed game arena');
      assert(await page.locator('#site-nav').evaluate(el => getComputedStyle(el).display === 'flex'), route + ' desktop navigation is hidden');
      const fontFamilies = await page.locator('h1').first().evaluate(el => getComputedStyle(el).fontFamily);
      assert(fontFamilies.includes('Manrope'), route + ' heading font drifted: ' + fontFamilies);
      const theme = await page.evaluate(() => ({
        bodyFont: getComputedStyle(document.body).fontFamily,
        headerBackground: getComputedStyle(document.querySelector('.site-header')).backgroundColor
      }));
      assert(theme.bodyFont.includes('DM Sans'), route + ' body font drifted: ' + theme.bodyFont);
      assert(theme.headerBackground !== 'rgba(0, 0, 0, 0)' && theme.headerBackground !== 'transparent', route + ' header theme is missing');
      await checkNoHorizontalOverflow(page, route);
    }

    // Mobile navigation stays consistent on every page and keeps its tabs open
    // after same-page section jumps on the homepage.
    await page.setViewportSize({ width: 390, height: 844 });
    for (const route of ROUTES) {
      await page.goto(BASE + route, { waitUntil: 'domcontentloaded' });
      assert(await page.locator('.menu-toggle').isVisible(), route + ' missing mobile menu button');
      await page.locator('.menu-toggle').click();
      assert(await page.locator('#site-nav').evaluate(el => el.classList.contains('is-open')), route + ' mobile menu did not open');
      assert(await page.locator('#site-nav a[href*="explore.html"]').isVisible(), route + ' mobile Explore tab is missing');
      assert(await page.locator('#site-nav a[href*="ai-review.html"]').isVisible(), route + ' mobile AI Review tab is missing');
      assert(await page.locator('#site-nav a[href*="updates.html"]').isVisible(), route + ' mobile Updates tab is missing');
      await page.keyboard.press('Escape');
      assert(!(await page.locator('#site-nav').evaluate(el => el.classList.contains('is-open'))), route + ' Escape did not close mobile menu');
    }
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('.menu-toggle').click();
    await page.locator('#site-nav a[href="#principles"]').click();
    assert(await page.locator('#site-nav').evaluate(el => el.classList.contains('is-open')), 'same-page Principles tab unexpectedly hid the remaining mobile navigation tabs');
    assert(await page.locator('#site-nav a[href="explore.html"]').isVisible(), 'Explore tab disappeared after selecting Principles');
    assert(await page.locator('#site-nav a[href="ai-review.html"]').isVisible(), 'AI Review tab disappeared after selecting Principles');
    await page.locator('#site-nav a[href="explore.html"]').click();
    await page.waitForURL('**/explore.html');
    assert(new URL(page.url()).pathname.endsWith('/explore.html'), 'Explore navigation did not open the Explore page');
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
    assert(await page.locator('.hero').evaluate(el => el.nextElementSibling?.id === 'experience'), 'homepage brain map is not directly below the Earth hero');
    const brainMapWidth = await page.locator('.home-brain-map-frame').evaluate(el => el.getBoundingClientRect().width);
    const containerWidth = await page.locator('#experience .container').evaluate(el => el.getBoundingClientRect().width);
    assert(brainMapWidth >= containerWidth - 4, 'homepage brain map does not use the full content width');
    assert(await page.locator('[data-brain-distance]').isVisible(), 'homepage brain map distance control is missing');
    await page.locator('[data-brain-distance]').fill('100');
    assert((await page.locator('[data-brain-status]').textContent()).includes('overlap'), 'brain networks did not fully overlap at 100% connection strength');
    assert(await page.locator('[data-brain-signal]').isVisible(), 'Send signals control is missing');
    await page.locator('[data-brain-signal]').click();
    assert((await page.locator('[data-brain-status]').textContent()).includes('Signals are travelling across both connected network illustrations'), 'signal wave did not start across the connected networks');
    await page.locator('[data-brain-distance]').fill('85');
    await page.locator('[data-brain-reset]').click();
    assert(await page.locator('[data-brain-distance]').inputValue() === '0', 'brain map reset did not restore distance');
    await page.locator('[data-brain-toggle]').click();
    assert(await page.locator('[data-brain-toggle]').getAttribute('aria-pressed') === 'false', 'brain map motion did not pause');
    await page.locator('[data-brain-map]').focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');

    // Contribution routes load focused templates and lead into public discussions.
    await page.goto(BASE + '/contribute.html', { waitUntil: 'domcontentloaded' });
    assert(await page.locator('[data-template-choice]').count() === 3, 'contribution page should expose three clear entry paths');
    await page.locator('[data-template-choice="idea"]').click();
    assert((await page.locator('#idea-template').inputValue()).includes('Contribution type: New idea'), 'idea template did not load');
    assert((await page.locator('#idea-template').inputValue()).includes('No public attribution'), 'idea template must expose the public-credit choice');
    assert((await page.locator('#copy-status').textContent()).toLowerCase().includes('template'), 'idea template copy feedback is missing');
    await page.locator('[data-template-choice="challenge"]').click();
    assert((await page.locator('#idea-template').inputValue()).includes('Challenge an assumption'), 'critique template did not load');
    const challengeTemplate = await page.locator('#idea-template').inputValue();
    assert(challengeTemplate.includes('Questions that remain open:\nAttribution preference'), 'critique template must separate attribution with a real newline');
    assert(challengeTemplate.includes('No public attribution:\nPublic credit label') === false, 'template credit labels must be on a separate line without an extra colon');
    assert(challengeTemplate.includes('No public attribution\nPublic credit label'), 'critique template must separate the public credit label with a real newline');
    assert(!challengeTemplate.includes(String.fromCharCode(92) + 'nPublic credit label'), 'critique template must not copy literal backslash-n before the credit label');
    await page.locator('[data-template-choice="improve"]').click();
    const improveTemplate = await page.locator('#idea-template').inputValue();
    assert(improveTemplate.includes('No public attribution\nPublic credit label'), 'edit template must separate the public credit label with a real newline');
    assert(!improveTemplate.includes(String.fromCharCode(92) + 'nPublic credit label'), 'edit template must not copy literal backslash-n before the credit label');
    await page.locator('[data-template-choice="improve"]').click();
    assert((await page.locator('#idea-template').inputValue()).includes('Improve a project document'), 'document-improvement template did not load');
    assert(await page.locator('a[href*="/discussions"]').count() >= 4, 'contribution guidance should link to the public Discussions area');
    const contributionCopy = await page.locator('body').textContent();
    assert(contributionCopy.includes('GitHub displays the posting account’s username'), 'contribution page must explain visible GitHub identity');
    assert(contributionCopy.includes('does not make a GitHub Discussion anonymous'), 'contribution page must not imply anonymous submissions');
    assert(contributionCopy.includes('Hope can help analyse it. Lavesh remains responsible.'), 'human-in-the-loop review process is missing');
    assert(contributionCopy.includes('Open submissions are being prepared'), 'contribution page must show the category readiness gate');

    // The public project log distinguishes a shipped website change from research approval.
    await page.goto(BASE + '/updates.html', { waitUntil: 'domcontentloaded' });
    assert(await page.locator('.update-record').count() === 8, 'project changelog should show all eight documented entries');
    assert(await page.locator('a[href*="/pull/12"]').count() >= 1, 'scope and discovery update should link to its source pull request');
    assert(await page.locator('.update-status').evaluateAll(items => items.some(item => item.textContent.includes('Merged & deployed'))), 'project changelog must identify merged and deployed entries');
    assert(await page.locator('a[href*="/pull/9"]').count() >= 1, 'project update should link to its source pull request');
    assert(await page.locator('a[href*="/pull/11"]').count() >= 1, 'contribution register milestone should link to its source pull request');
    assert(await page.locator('a[href*="/pull/16"]').count() >= 1, 'Earth-first embodiment update should link to its source pull request');
    assert(await page.locator('a[href*="/pull/17"]').count() >= 1, 'Two Worlds update should link to its merged source pull request');
    assert(await page.locator('a[href*="/pull/18"]').count() >= 1, 'nature exploration update should link to its merged source pull request');
    assert(await page.locator('.update-status').evaluateAll(items => items.filter(item => item.textContent.includes('Draft PR')).length === 0), 'merged PRs must not remain labelled as drafts');
    assert((await page.locator('body').textContent()).includes('not synchronised automatically'), 'project log should explain its manual maintenance boundary');
    assert(await page.locator('a[href="llms.txt"]').count() === 1, 'project updates should link to the plain-text project brief');
    await page.waitForFunction(() => document.querySelector('#contribution-list')?.getAttribute('aria-busy') === 'false');
    assert(await page.locator('.contribution-register-empty').count() === 1, 'empty contribution register should clearly state that no entries exist');
    assert((await page.locator('.contribution-register-empty').textContent()).includes('No public community submissions'), 'empty register should not fabricate contribution records');
    assert(await page.locator('#contribution-status-guide .status-guide-item').count() === 6, 'all six contribution statuses should be explained');
    assert(await page.locator('#contribution-filter-wrap').isHidden(), 'status filter should remain hidden until there are actual entries');

    // Mock records verify filters, opt-in credit visibility and safe text rendering.
    await page.route('**/contributions.json', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        schema_version: 1,
        last_updated: '2026-12-29',
        status_definitions: [
          {id:'submitted',label:'Submitted',description:'Received.'},
          {id:'in-discussion',label:'In discussion',description:'Discussed.'},
          {id:'under-review',label:'Under review',description:'Reviewed.'},
          {id:'incorporated',label:'Incorporated',description:'Documented.'},
          {id:'deferred',label:'Deferred',description:'Later.'},
          {id:'not-adopted',label:'Not adopted',description:'Not included.'}
        ],
        entries: [
          {id:'TEST-001',title:'Fixture under review',submitted_on:'2026-12-29',status_updated_on:'2026-12-29',status:'under-review',summary:'Safe text <img src=x onerror=alert(1)>',discussion_url:'https://github.com/laveshrawal05-hub/homonova-earth-first/discussions/1',credit_preference:'public-name',contributor_credit:'Opt-in contributor',outcome:'Awaiting review',change_url:''},
          {id:'TEST-002',title:'Fixture incorporated',submitted_on:'2026-12-29',status_updated_on:'2026-12-29',status:'incorporated',summary:'Documentation change only.',discussion_url:'https://github.com/laveshrawal05-hub/homonova-earth-first/discussions/2',credit_preference:'none',contributor_credit:'Must not be shown',outcome:'Clarification added.',change_url:'https://github.com/laveshrawal05-hub/homonova-earth-first/pull/10'}
        ]
      })
    }));
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#contribution-list')?.getAttribute('aria-busy') === 'false');
    assert(await page.locator('.contribution-register-item').count() === 2, 'fixture register entries did not render');
    assert(await page.locator('.contribution-credit').count() === 1, 'public attribution must be opt-in');
    assert((await page.locator('.contribution-credit').first().textContent()).includes('Opt-in contributor'), 'opt-in credit label did not render');
    assert((await page.locator('.contribution-entry-meta').first().textContent()).includes('Status updated 2026-12-29'), 'status update date was not displayed');
    assert(await page.locator('.contribution-summary img').count() === 0, 'register data must be rendered as text, not executable HTML');
    await page.locator('#contribution-status-filter').selectOption('incorporated');
    assert(await page.locator('.contribution-register-item').count() === 1, 'status filter did not narrow the register');
    assert((await page.locator('.contribution-register-item h3').textContent()).includes('Fixture incorporated'), 'status filter returned the wrong entry');
    assert(await page.locator('.contribution-credit').count() === 0, 'non-opt-in credit must not be displayed');
    await page.unroute('**/contributions.json');


    // Full brain page reuses the same shared component and supports reduced-motion defaults.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE + '/brain.html', { waitUntil: 'domcontentloaded' });
    assert(await page.locator('[data-brain-map]').isVisible(), 'full brain map is not visible');
    assert((await page.locator('[data-brain-toggle]').textContent()).includes('Play motion'), 'reduced-motion default should be paused');
    assert(await page.locator('[data-brain-signal]').isVisible(), 'full brain page is missing Send signals');
    await page.locator('[data-brain-distance]').fill('100');
    await page.locator('[data-brain-signal]').click();
    assert((await page.locator('[data-brain-status]').textContent()).includes('Signals are travelling across both connected network illustrations'), 'reduced-motion brain page could not send signals');
    await page.locator('[data-brain-toggle]').click();
    assert((await page.locator('[data-brain-toggle]').textContent()).includes('Pause motion'), 'user could not explicitly start brain-map motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    await page.goto(BASE + '/elysia.html', { waitUntil: 'domcontentloaded' });
    assert((await page.title()).includes('Elysia'), 'Elysia page title is missing');
    await page.goto(BASE + '/articles/human-ai-nature-exploration.html', { waitUntil: 'domcontentloaded' });
    assert((await page.title()).toLowerCase().includes('nature'), 'Human–AI nature exploration article title is missing');

    // Explore quiz: answer all four findings, advance, reset and verify evidence links.
    await page.goto(BASE + '/explore.html', { waitUntil: 'domcontentloaded' });
    assert((await page.title()).includes('Explore evidence'), 'Explore page title is missing');
    assert(await page.locator('a[href*="arena.html"]').count() === 0, 'Explore page still links to the removed game arena');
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

    // Drawing: clearly labelled rule-based continuation, clear and PNG download.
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

    // Save visual snapshots for human review alongside the automated checks.
    fs.mkdirSync('test-artifacts', { recursive: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.screenshot({ path: 'test-artifacts/home-hero-desktop.png' });
    await page.locator('#experience').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-artifacts/home-brain-map-desktop.png' });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
    await page.screenshot({ path: 'test-artifacts/home-hero-mobile.png' });
    await page.goto(BASE + '/brain.html', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-brain-map]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-artifacts/brain-map-mobile.png' });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(BASE + '/explore.html', { waitUntil: 'domcontentloaded' });
    await page.locator('#findings').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'test-artifacts/explore-research-desktop.png' });

    assert.deepEqual(errors, [], 'browser runtime errors: ' + errors.join(' | '));
    console.log('Browser smoke tests passed: homepage, shared layout, 4 responsive widths, menu, Earth map, satellite/station, brain map full-overlap bridges and propagating signal waves, reduced motion, Explore redirect, quiz, tutor comparison and rule-based drawing download.');
  } finally {
    if (browser) await browser.close();
    server.kill('SIGTERM');
    const pagesAlias = path.join(process.cwd(), 'homonova-earth-first');
    try { if (fs.existsSync(pagesAlias)) fs.unlinkSync(pagesAlias); } catch {}
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
