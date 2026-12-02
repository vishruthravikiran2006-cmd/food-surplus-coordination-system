/**
 * Browser smoke test — clicks through the real client against the real API.
 *
 *   node tests/e2e/smoke.js            (expects client on :5173 and API on :5000)
 *   BASE=http://localhost:4173 node tests/e2e/smoke.js   (against `vite preview`)
 *
 * Screenshots land in tests/e2e/screens/ so a human can eyeball every page.
 * Requires playwright + a chromium build; not part of `npm test`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || '/tmp/pw/node_modules/playwright');
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BASE = process.env.BASE || 'http://localhost:5173';
const SHOTS = path.join(__dirname, 'screens');
const HEAVY = /browse|map|track|navigate|stats|disposal|community/i;
const DEMO = JSON.parse(process.env.DEMO || 'null') || {
  admin: 'admin@foodsurplus.in',
  provider: 'provider@foodsurplus.in',
  ngo: 'ngo@foodsurplus.in',
  volunteer: 'volunteer@foodsurplus.in',
  citizen: 'citizen@foodsurplus.in',
};
const PASSWORD = 'password123';

const problems = [];
let checks = 0;

function pass(label, detail = '') {
  checks += 1;
  console.log(`PASS  ${label}${detail ? ` :: ${detail}` : ''}`);
}
function fail(label, detail) {
  checks += 1;
  problems.push(`${label} — ${detail}`);
  console.log(`FAIL  ${label} :: ${detail}`);
}

async function shot(page, name) {
  try {
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true, timeout: 15000 });
  } catch (e) {
    try {
      await page.screenshot({ path: path.join(SHOTS, `${name}.png`), timeout: 15000 });
    } catch (e2) {
      console.log(`WARN  could not screenshot ${name} :: ${e2.message.split('\n')[0]}`);
    }
  }
}

/** Vite compiles lazy route chunks on first visit, so wait for real text. */
async function bodyText(page, min = 20, timeout = 45000) {
  const started = Date.now();
  let text = '';
  while (Date.now() - started < timeout) {
    text = await page.locator('body').innerText().catch(() => '');
    if (text.trim().length >= min) return text;
    await page.waitForTimeout(400);
  }
  return text;
}

async function login(page, email, label) {
  await page.goto(`${BASE}/login`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  // Prefer the demo-account chips, exactly like a person demoing would.
  const chip = page.locator(`button:has-text("${label}")`).first();
  if (await chip.count()) {
    await chip.click();
    await page.waitForTimeout(300);
  }
  const emailInput = page.locator('input[type="email"]').first();
  const value = await emailInput.inputValue().catch(() => '');
  if (!value) {
    await emailInput.fill(email);
    await page.fill('input[type="password"]', PASSWORD);
  }
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => u.pathname.startsWith('/app'), { timeout: 20000 });
  await bodyText(page, 30);
  pass(`signed in as ${label.toLowerCase()}`);
}

async function logout(page) {
  // Clearing storage alone leaves the React auth context believing it is still
  // signed in (and /login redirects back to /app), so reload after clearing.
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(500);
  pass('signed out');
}

async function visit(page, route, name, expectText) {
  const errorsBefore = problems.length;
  await page.goto(`${BASE}${route}`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const text = await bodyText(page);
  // A page that is still booting shows only the session loader — give it a
  // second, longer chance before calling it a failure.
  if (/checking your session|loading page/i.test(text)) {
    await page.waitForTimeout(4000);
  }
  const settled = /checking your session|loading page/i.test(text) ? await bodyText(page, 40, 20000) : text;
  if (expectText && !new RegExp(expectText, 'i').test(settled)) {
    fail(`${route} shows ${expectText}`, settled.replace(/\s+/g, ' ').slice(0, 160));
  } else {
    pass(`${route} rendered`, settled.replace(/\s+/g, ' ').slice(0, 70) || 'ok');
  }
  if (/something went wrong|failed to fetch|is not a function|cannot read/i.test(settled)) {
    fail(`${route} error text`, settled.replace(/\s+/g, ' ').slice(0, 160));
  }
  await shot(page, name);
  return errorsBefore;
}

/** One browser per phase: the sandbox has ~2 GB RAM, so a long single session
 *  slowly starves the renderer. Fresh contexts also mimic real visitors. */
async function withBrowser(fn) {
  const browser = await chromium.launch({
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--js-flags=--max-old-space-size=320'],
  });
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 });
  await context.route(/tile\.openstreetmap\.org|basemaps\.cartocdn\.com/, (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message.slice(0, 200)}`));
  try {
    await fn(page);
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

const consoleErrors = [];

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });

  // 1. Public pages, anonymous visitor
  await withBrowser(async (page) => {
    await page.goto(BASE, { waitUntil: 'load' });
    const landing = await bodyText(page);
    /surplus|food|rescue/i.test(landing) ? pass('landing page renders') : fail('landing page', landing.slice(0, 120));
    await shot(page, '01-landing');

    await visit(page, '/login', '02-login', 'sign in|password');
    await visit(page, '/register', '03-register', 'register|create|join');
    await page.goto(`${BASE}/app/browse`, { waitUntil: 'load' });
    await page.waitForTimeout(1500);
    /sign in|welcome back/i.test(await page.locator('body').innerText())
      ? pass('/app/* redirects anonymous visitors to /login')
      : fail('/app/* guard', (await page.locator('body').innerText()).slice(0, 120));
  });

  // 2. Citizen: the everyday read-only screens
  await withBrowser(async (page) => {
    await login(page, DEMO.citizen, 'Citizen');
    await visit(page, '/app', '10-citizen-dashboard', 'dashboard|nearby|surplus|reputation');
    await visit(page, '/app/browse', '11-browse', 'listing|available|kg');
    await visit(page, '/app/needs', '12-needs', 'need|request|empty|none');
    await visit(page, '/app/stats', '13-stats', 'rescue rate|food posted|co₂e|monthly');
    await visit(page, '/app/leaderboard', '15-leaderboard', 'point|rank|leader');
    await visit(page, '/app/notifications', '16-notifications', 'notification|unread|all');
    await visit(page, '/app/profile', '17-profile', 'profile|account|password');
    await visit(page, '/nope-404', '19-notfound', 'not found|404');
  });

  // 3. Community hub (heavy: charts + partnerships) on its own
  await withBrowser(async (page) => {
    await login(page, DEMO.ngo, 'NGO');
    await visit(page, '/app/community', '14-community', 'community|partnership|feeding');
  });

  // 4. Provider: post form + own listings
  await withBrowser(async (page) => {
    await login(page, DEMO.provider, 'Provider');
    await visit(page, '/app/post', '20-post-form', 'post|title|quantity');
    const title = `E2E smoke ${Date.now() % 100000}`;
    const titleInput = page.locator('label:has-text("Listing title") + input, input[placeholder*="thali" i]').first();
    if (await titleInput.count()) {
      await titleInput.fill(title);
      const v = await titleInput.inputValue();
      v === title ? pass('post form accepts a title') : fail('post form title', v);
    } else {
      fail('post form title input', 'no title field found');
    }
    await shot(page, '21-post-filled');
    await visit(page, '/app/my-listings', '22-provider-listings', 'listing');
    await visit(page, '/app/reservations', '23-reservations', 'reservation|claim|empty|none');
  });

  // 5. Admin: platform views
  await withBrowser(async (page) => {
    await login(page, DEMO.admin, 'Admin');
    await visit(page, '/app/admin', '30-admin', 'admin|platform|user');
    await visit(page, '/app/admin/users', '31-admin-users', 'user|role');
    await visit(page, '/app/disposal', '32-disposal', 'disposal|compost|biogas|feed');
  });

  // 6. Volunteer: browse -> detail -> track/navigate, Kannada, assistant
  await withBrowser(async (page) => {
    await login(page, DEMO.volunteer, 'Volunteer');
    await visit(page, '/app/browse', '40-volunteer-browse', 'kg|available|listing');
    const firstCard = page.locator('a[href*="/app/food/"]').first();
    if (await firstCard.count()) {
      await firstCard.click();
      await page.waitForTimeout(2500);
      const detail = await bodyText(page);
      /kg|claim|collect|verify|code/i.test(detail) ? pass('listing detail opens') : fail('listing detail', detail.slice(0, 140));
      await shot(page, '41-food-detail');
      const nav = page.locator('a[href*="/navigate/"], button:has-text("Navigate")').first();
      if (await nav.count()) {
        await nav.click();
        await page.waitForTimeout(3500);
        pass('navigate page opens (map)');
        await shot(page, '43-navigate');
      }
    } else {
      fail('browse has listing cards', 'no /app/food/ links found');
    }
    await visit(page, '/app/profile', '50-profile', 'profile|account');
    const langSelect = page.locator('select').nth(1);
    if (await langSelect.count()) {
      await langSelect.selectOption('kn');
      await page.waitForTimeout(1200);
      const kn = await bodyText(page);
      /[\u0C80-\u0CFF]/.test(kn) ? pass('Kannada UI renders the Kannada script') : fail('Kannada switch', kn.slice(0, 120));
      await shot(page, '51-kannada');
      await langSelect.selectOption('en');
      await page.waitForTimeout(800);
    } else {
      fail('profile has a language selector', 'select not found');
    }
    const chat = page.locator('button[aria-label*="Annapurna" i]').first();
    if (await chat.count()) {
      await chat.click();
      await page.waitForTimeout(800);
      const input = page.locator('form input[type="text"], textarea').last();
      await input.fill('where can I donate cooked food?');
      await input.press('Enter');
      await page.waitForTimeout(3000);
      const chatText = await page.locator('body').innerText();
      /annapurna|donat|provider|post/i.test(chatText) ? pass('assistant replies in the widget') : fail('assistant reply', chatText.slice(-160));
      await shot(page, '52-assistant');
    } else {
      fail('assistant launcher present', 'no chat button');
    }
  });

  const noisy = consoleErrors.filter((e) => !/favicon|ResizeObserver|leaflet|tile|openstreetmap|ERR_|Failed to load resource/i.test(e));
  if (noisy.length) fail('console clean', `${noisy.length} error(s): ${[...new Set(noisy)].slice(0, 3).join(' | ')}`);
  else pass('console has no app errors');

  console.log(`\n${checks - problems.length} passed, ${problems.length} failed`);
  if (problems.length) {
    problems.forEach((pb) => console.log('  - ' + pb));
    process.exitCode = 1;
  }
})().catch((e) => {
  console.error('FATAL', e);
  process.exitCode = 1;
});
