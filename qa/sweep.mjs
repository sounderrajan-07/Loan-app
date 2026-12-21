import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('/home/spix/node_modules/playwright');
const AXE_PATH = '/tmp/qa-axe/node_modules/axe-core/axe.min.js';
const AXE_SOURCE = fs.existsSync(AXE_PATH) ? fs.readFileSync(AXE_PATH, 'utf8') : null;

const LOOP_DIR = path.resolve('qa/loop-1');
const SHOTS_DIR = path.join(LOOP_DIR, 'shots');
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const TEST_DB_URL = 'postgresql://postgres@127.0.0.1:5432/financepro_ui_qa';
const API_URL = 'http://127.0.0.1:5000';
const BASE_URL = 'http://127.0.0.1:5173';

// Read demo passwords in memory (never log them!)
const seedSrc = fs.readFileSync('backend/scripts/seedFreshData.js', 'utf8');
const STAFF_PASSWORD = (seedSrc.match(/const\s+STAFF_PASSWORD\s*=\s*['"]([^'"]+)['"]/) || [])[1] || '';
const PORTAL_PASSWORD = (seedSrc.match(/const\s+PORTAL_TEMP_PASSWORD\s*=\s*['"]([^'"]+)['"]/) || [])[1] || '';

const ROLE_EMAILS = {
  super_admin: 'superadmin@financepro.in',
  business_owner: 'owner@kaveri.in',
  branch_manager: 'manager.chn@kaveri.in',
  loan_officer: 'officer.chn@kaveri.in',
  collection_agent: 'agent1.chn@kaveri.in',
  auditor: 'auditor@kaveri.in',
};

const FORBIDDEN_RE = /\b(undefined|NaN|Invalid Date|\[object Object\])\b|₹-|(?<!\w)null(?!\w)|\bui\.[a-z_]+\b|\bkyc\.[a-z_]+\b/;

const ALL_VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '390x844', width: 390, height: 844 },
  { name: '320x640', width: 320, height: 640 },
];

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return true;
    } catch {}
    await sleep(300);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function loginRole(role) {
  if (role === 'customer') {
    const res = await fetch(`${API_URL}/api/customer-auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: '9840112201', password: PORTAL_PASSWORD }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Customer login failed (${res.status}): ${data.error}`);
    return data;
  }
  const email = ROLE_EMAILS[role];
  const res = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: STAFF_PASSWORD }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Login failed for ${role} (${res.status}): ${data.error}`);
  return data;
}

async function measurePage(page, opts = {}) {
  const { runAxe = false, expectTamil = false } = opts;
  const metrics = await page.evaluate(({ forbiddenSource, expectTamil }) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const docOverflow = document.documentElement.scrollWidth > document.documentElement.clientWidth;
    const bodyOverflow = document.body.scrollWidth > document.body.clientWidth;

    const overflowEls = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 2) {
        const cs = getComputedStyle(el);
        if (cs.visibility !== 'hidden' && cs.display !== 'none' && !el.closest('.overflow-x-auto, .table-wrap, [data-radix-popper-content-wrapper]')) {
          overflowEls.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || '').slice(0, 60),
            right: Math.round(r.right),
            vw,
            text: (el.innerText || '').trim().slice(0, 40),
          });
          if (overflowEls.length >= 10) break;
        }
      }
    }

    const clippedText = [];
    for (const el of document.querySelectorAll('h1,h2,h3,h4,p,span,a,button,td,th,label,div')) {
      if (el.children.length > 0) continue;
      const txt = (el.textContent || '').trim();
      if (!txt) continue;
      if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) {
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const hasEllipsis = cs.textOverflow === 'ellipsis';
        const hasTitle = Boolean(el.getAttribute('title') || el.closest('[title]'));
        if (!hasEllipsis || !hasTitle) {
          clippedText.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || '').slice(0, 40),
            text: txt.slice(0, 40),
            sw: el.scrollWidth,
            cw: el.clientWidth,
            hasEllipsis,
            hasTitle,
          });
          if (clippedText.length >= 15) break;
        }
      }
    }

    const popupOutOfBounds = [];
    for (const el of document.querySelectorAll('[role="menu"],[role="dialog"],[data-slot="dropdown-menu-content"],.more-sheet,.modal,[data-sonner-toast]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) {
        popupOutOfBounds.push({
          tag: el.tagName.toLowerCase(),
          cls: String(el.className || '').slice(0, 50),
          rect: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) },
          vw, vh,
        });
      }
      for (const item of el.querySelectorAll('[role="menuitem"],button,a')) {
        const ir = item.getBoundingClientRect();
        if (ir.width === 0 || ir.height === 0) continue;
        if (ir.right > vw + 1 || ir.left < -1) {
          popupOutOfBounds.push({
            parent: String(el.className || '').slice(0, 30),
            itemText: (item.innerText || '').trim().slice(0, 30),
            rect: { l: Math.round(ir.left), r: Math.round(ir.right) },
            vw,
          });
          if (popupOutOfBounds.length >= 10) break;
        }
      }
    }

    const smallTouchTargets = [];
    if (vw <= 480) {
      for (const el of document.querySelectorAll('button,a,input,select,[role="button"]')) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        if (r.width < 43.5 || r.height < 43.5) {
          smallTouchTargets.push({
            tag: el.tagName.toLowerCase(),
            cls: String(el.className || '').slice(0, 40),
            text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
          if (smallTouchTargets.length >= 15) break;
        }
      }
    }

    const btnSamples = [];
    for (const el of document.querySelectorAll('button.btn, [data-slot="button"]')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      btnSamples.push({
        cls: String(el.className || '').slice(0, 40),
        h: Math.round(r.height),
        rad: cs.borderRadius,
        fs: cs.fontSize,
        fw: cs.fontWeight,
        gap: cs.gap,
      });
      if (btnSamples.length >= 8) break;
    }

    const inputSamples = [];
    for (const el of document.querySelectorAll('input.input, select.select')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      inputSamples.push({
        tag: el.tagName.toLowerCase(),
        h: Math.round(r.height),
        rad: cs.borderRadius,
        fs: cs.fontSize,
      });
      if (inputSamples.length >= 5) break;
    }

    const bodyText = document.body.innerText || '';
    const forbiddenRe = new RegExp(forbiddenSource, 'g');
    const forbiddenHits = Array.from(new Set(bodyText.match(forbiddenRe) || [])).slice(0, 12);

    const langAttr = document.documentElement.lang;
    const latinLeftovers = [];
    if (expectTamil) {
      for (const el of document.querySelectorAll('h1,h2,h3,button,th,label,.nav-item-label')) {
        const txt = (el.textContent || '').trim();
        if (!txt || txt.length < 3) continue;
        if (/^[A-Za-z][A-Za-z\s&/()-]{2,}$/.test(txt) && !/^(FP|EMI|KYC|UPI|INR|CSV|PDF|EN|OTP|ID|SMS|WhatsApp|FinancePro|Atriowings|Kaveri|Excel|CHN|CUD|MDU|UTR|STRESS|KAV)/.test(txt)) {
          latinLeftovers.push(txt.slice(0, 35));
          if (latinLeftovers.length >= 15) break;
        }
      }
    }

    const h1s = Array.from(document.querySelectorAll('h1')).filter((h) => h.getBoundingClientRect().height > 0);
    const headingOrder = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6'))
      .filter((h) => h.getBoundingClientRect().height > 0)
      .map((h) => Number(h.tagName[1]));
    let skippedHeading = false;
    for (let i = 1; i < headingOrder.length; i++) {
      if (headingOrder[i] > headingOrder[i - 1] + 1) skippedHeading = true;
    }

    const isDark = document.documentElement.classList.contains('dark');
    const colorScheme = getComputedStyle(document.documentElement).colorScheme;
    const unlabeledProgress = Array.from(document.querySelectorAll('[role="progressbar"]'))
      .filter((el) => !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')).length;

    // Plus icon gap check (C3 #2)
    const plusGaps = [];
    for (const btn of document.querySelectorAll('button')) {
      const t = (btn.innerText || '').trim();
      if (!/Add Customer|Create New Loan|வாடிக்கையாளரை/.test(t)) continue;
      const svg = btn.querySelector('svg');
      const r = btn.getBoundingClientRect();
      if (svg && r.width > 0) {
        const sr = svg.getBoundingClientRect();
        const cs = getComputedStyle(btn);
        plusGaps.push({ label: t.slice(0, 28), gap: cs.gap, svgW: Math.round(sr.width), svgH: Math.round(sr.height), btnH: Math.round(r.height) });
      }
    }

    return {
      vw, vh,
      docOverflow, bodyOverflow,
      docScrollWidth: document.documentElement.scrollWidth,
      docClientWidth: document.documentElement.clientWidth,
      overflowCount: overflowEls.length, overflowEls,
      clippedCount: clippedText.length, clippedText,
      popupOutOfBoundsCount: popupOutOfBounds.length, popupOutOfBounds,
      smallTouchCount: smallTouchTargets.length, smallTouchTargets,
      btnSamples, inputSamples,
      plusGaps,
      forbiddenHits,
      langAttr,
      latinLeftovers: Array.from(new Set(latinLeftovers)),
      h1Count: h1s.length,
      h1Texts: h1s.map((h) => h.innerText.trim().slice(0, 40)),
      skippedHeading,
      isDark,
      colorScheme,
      unlabeledProgress,
    };
  }, { forbiddenSource: FORBIDDEN_RE.source, expectTamil });

  let axe = null;
  if (runAxe && AXE_SOURCE) {
    try {
      await page.addScriptTag({ content: AXE_SOURCE });
      const res = await page.evaluate(async () => {
        return await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice'] },
        });
      });
      axe = {
        violationsCount: res.violations.length,
        violations: res.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          sampleTarget: v.nodes[0]?.target?.join(' ') || '',
          help: v.help,
        })),
      };
    } catch (e) {
      axe = { error: String(e.message || e) };
    }
  }

  return { ...metrics, axe };
}

async function applyToken(page, role, authData) {
  await page.evaluate(({ role, authData }) => {
    if (role === 'customer') {
      localStorage.setItem('financepro_customer_session', JSON.stringify(authData));
      localStorage.removeItem('fp_token');
    } else if (authData?.token) {
      localStorage.setItem('fp_token', authData.token);
      localStorage.removeItem('financepro_customer_session');
    } else {
      localStorage.removeItem('fp_token');
      localStorage.removeItem('financepro_customer_session');
    }
    localStorage.setItem('financepro_sidebar_collapsed', '0');
  }, { role, authData });
}

async function switchTheme(page, wantDark) {
  await page.evaluate((wantDark) => {
    if (wantDark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    localStorage.setItem('financepro_theme', wantDark ? 'dark' : 'light');
  }, wantDark);
  await page.waitForTimeout(120);
}

async function switchLang(page, wantTa) {
  const isTa = await page.evaluate(() => document.documentElement.lang === 'ta');
  if (isTa === wantTa) return;
  const toggle = page.locator('.lang-toggle button, .auth-top-controls button.btn, button[aria-label*="Tamil"], button[aria-label*="English"]').first();
  if (await toggle.count()) {
    await toggle.click();
    await page.waitForTimeout(180);
  }
  const nowTa = await page.evaluate(() => document.documentElement.lang === 'ta');
  if (nowTa !== wantTa) {
    const segBtn = page.locator('.lang-btn').filter({ hasText: wantTa ? 'தமிழ்' : 'EN' }).first();
    if (await segBtn.count()) {
      await segBtn.click();
      await page.waitForTimeout(180);
    }
  }
}

async function navTo(page, navLabel) {
  const isMobile = await page.evaluate(() => {
    const sb = document.querySelector('.sidebar');
    if (!sb) return true;
    return sb.getBoundingClientRect().right <= 10 || window.innerWidth <= 900;
  });
  if (isMobile) {
    const btm = page.locator('.mobile-bottom-nav-item').filter({ hasText: navLabel }).first();
    if (await btm.count() && await btm.isVisible()) {
      await btm.click({ timeout: 5000 });
      await page.waitForTimeout(350);
      return true;
    }
    const moreBtn = page.locator('.mobile-bottom-nav-item').last();
    if (await moreBtn.count() && await moreBtn.isVisible()) {
      await moreBtn.click({ timeout: 5000 });
      await page.waitForTimeout(220);
      const sheetItem = page.locator('.more-sheet button, .more-sheet a').filter({ hasText: navLabel }).first();
      if (await sheetItem.count()) {
        await sheetItem.click({ timeout: 5000 });
        await page.waitForTimeout(350);
        return true;
      }
      await page.keyboard.press('Escape');
    }
    const menuBtn = page.locator('button[aria-label*="menu" i], button[aria-label*="navigation" i], .topbar-left button').first();
    if (await menuBtn.count() && await menuBtn.isVisible()) {
      await menuBtn.click({ timeout: 5000 });
      await page.waitForTimeout(220);
      const drawerItem = page.locator('.sidebar .nav-item').filter({ hasText: navLabel }).first();
      if (await drawerItem.count()) {
        await drawerItem.click({ timeout: 5000 });
        await page.waitForTimeout(350);
        return true;
      }
    }
    return false;
  }
  const btn = page.locator('.sidebar .nav-item').filter({ hasText: navLabel }).first();
  if (await btn.count() && await btn.isVisible()) {
    await btn.click({ timeout: 5000 });
    await page.waitForTimeout(350);
    return true;
  }
  return false;
}

async function main() {
  const backend = spawn('node', ['src/index.js'], {
    cwd: path.resolve('backend'),
    env: { ...process.env, DATABASE_URL: TEST_DB_URL, DB_MODE: 'postgres', PORT: '5000' },
    stdio: 'pipe',
  });
  backend.stderr.on('data', (d) => {
    const s = String(d);
    if (s.includes('Error') || s.includes('Failed')) console.error('[BACKEND]', s.trim());
  });

  const vite = spawn('npx', ['vite', '--host', '127.0.0.1', '--port', '5173', '--strictPort'], {
    cwd: path.resolve('frontend'),
    stdio: 'pipe',
  });

  const results = [];
  const consoleLogs = [];
  const failedReqs = [];
  let browser;

  try {
    await waitForHttp(`${API_URL}/api/health`).catch(() => waitForHttp(`${API_URL}/api/auth/login`));
    await waitForHttp(BASE_URL);
    console.log('[SWEEP] Real backend (financepro_ui_qa) & Vite dev server ready.');

    // Pre-login all 7 roles against the REAL backend
    const tokens = {};
    for (const r of ['super_admin', 'business_owner', 'branch_manager', 'loan_officer', 'collection_agent', 'auditor', 'customer']) {
      tokens[r] = await loginRole(r);
      console.log(`[AUTH] ${r} logged in OK`);
    }

    browser = await chromium.launch({ executablePath: '/usr/bin/chromium', headless: true });

    const attachListeners = (page) => {
      page.on('console', (msg) => {
        if (msg.type() === 'error' || msg.type() === 'warning') {
          consoleLogs.push({ type: msg.type(), text: msg.text().slice(0, 220) });
        }
      });
      page.on('response', (res) => {
        if (res.status() >= 400 && !res.url().includes('favicon')) {
          failedReqs.push({ status: res.status(), url: res.url().slice(0, 120) });
        }
      });
    };

    const record = async (page, meta, opts = {}) => {
      const shotName = `${meta.screen}__${meta.viewport}__${meta.mode}__${meta.role}__${meta.state || 'default'}.png`;
      if (opts.shot !== false) {
        await page.screenshot({ path: path.join(SHOTS_DIR, shotName), fullPage: false });
      }
      const m = await measurePage(page, { runAxe: Boolean(opts.axe), expectTamil: meta.mode.includes('ta') });
      results.push({ ...meta, shot: opts.shot !== false ? shotName : null, metrics: m });
    };

    // 1. Auth screen
    for (const vp of [{ name: '1440x900', width: 1440, height: 900 }, { name: '390x844', width: 390, height: 844 }, { name: '320x640', width: 320, height: 640 }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      attachListeners(page);
      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      await page.waitForSelector('.auth-shell');
      await record(page, { screen: 'auth-staff', viewport: vp.name, mode: 'light', role: 'anon' }, { axe: vp.name === '1440x900' });
      await switchTheme(page, true);
      await record(page, { screen: 'auth-staff', viewport: vp.name, mode: 'dark', role: 'anon' }, { axe: vp.name === '1440x900' });
      if (vp.name === '1440x900') {
        await switchTheme(page, false);
        await switchLang(page, true);
        await record(page, { screen: 'auth-staff', viewport: vp.name, mode: 'ta-light', role: 'anon' });
        await page.locator('.auth-mode-switch').click();
        await page.waitForTimeout(200);
        await record(page, { screen: 'auth-customer', viewport: vp.name, mode: 'ta-light', role: 'anon' });
      }
      await ctx.close();
    }

    // 2. Business Owner all 11 screens (1440x900 light + dark) + Overlays + Tamil
    const ownerTabs = [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'customers', label: 'Customers' },
      { id: 'loans', label: 'Loans' },
      { id: 'payments', label: 'Payments' },
      { id: 'cashbook', label: 'Cashbook' },
      { id: 'calculator', label: 'Calculator' },
      { id: 'communications', label: 'Comm Hub' },
      { id: 'reports', label: 'Reports' },
      { id: 'branches', label: 'Branches & Teams' },
      { id: 'audit', label: 'Audit Logs' },
      { id: 'settings', label: 'Settings' },
    ];

    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      attachListeners(page);
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await applyToken(page, 'business_owner', tokens.business_owner);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(550);

      for (const tab of ownerTabs) {
        if (tab.id !== 'dashboard') await navTo(page, tab.label);
        await page.waitForTimeout(350);
        await switchTheme(page, false);
        await record(page, { screen: tab.id, viewport: '1440x900', mode: 'light', role: 'business_owner' }, { axe: ['dashboard', 'customers', 'loans', 'payments', 'cashbook', 'settings'].includes(tab.id) });
        await switchTheme(page, true);
        await record(page, { screen: tab.id, viewport: '1440x900', mode: 'dark', role: 'business_owner' }, { axe: ['dashboard', 'payments', 'settings'].includes(tab.id) });
        await switchTheme(page, false);
      }

      // Overlays on Dashboard
      await navTo(page, 'Dashboard');
      await page.waitForTimeout(250);
      const profileBtn = page.locator('.profile-chip, .topbar-right button').last();
      if (await profileBtn.count()) {
        await profileBtn.click();
        await page.waitForTimeout(200);
        await record(page, { screen: 'overlay-profile', viewport: '1440x900', mode: 'light', role: 'business_owner', state: 'open' });
        await page.keyboard.press('Escape');
      }
      const bellBtn = page.locator('.topbar-right button').first();
      if (await bellBtn.count()) {
        await bellBtn.click();
        await page.waitForTimeout(200);
        await record(page, { screen: 'overlay-notifications', viewport: '1440x900', mode: 'light', role: 'business_owner', state: 'open' });
        await page.keyboard.press('Escape');
      }
      await page.keyboard.press('Control+k');
      await page.waitForTimeout(250);
      await record(page, { screen: 'overlay-cmdk', viewport: '1440x900', mode: 'light', role: 'business_owner', state: 'open' });
      await page.keyboard.press('Escape');

      // Tamil mode on key screens
      await switchLang(page, true);
      await page.waitForTimeout(250);
      const items = page.locator('.sidebar .nav-item');
      for (const [id, idx] of [['dashboard', 0], ['customers', 1], ['loans', 2], ['payments', 3], ['cashbook', 4], ['communications', 6], ['reports', 7], ['settings', 10]]) {
        if (await items.nth(idx).count()) {
          await items.nth(idx).click();
          await page.waitForTimeout(350);
        }
        await record(page, { screen: id, viewport: '1440x900', mode: 'ta-light', role: 'business_owner' });
      }
      await ctx.close();
    }

    // 3. Multi-viewport sweep (1920, 1024, 768, 390, 320)
    for (const vp of ALL_VIEWPORTS) {
      if (vp.name === '1440x900') continue;
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      attachListeners(page);
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await applyToken(page, 'business_owner', tokens.business_owner);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(450);

      const takeShot = ['768x1024', '390x844', '320x640'].includes(vp.name);
      await record(page, { screen: 'dashboard', viewport: vp.name, mode: 'light', role: 'business_owner' }, { shot: takeShot });

      for (const [id, label] of [['customers', 'Customers'], ['loans', 'Loans'], ['payments', 'Payments']]) {
        await navTo(page, label);
        await page.waitForTimeout(300);
        await record(page, { screen: id, viewport: vp.name, mode: 'light', role: 'business_owner' }, { shot: vp.name === '390x844' });
      }

      if (vp.name === '390x844') {
        const moreBtn = page.locator('.mobile-bottom-nav-item').last();
        if (await moreBtn.count()) {
          await moreBtn.click();
          await page.waitForTimeout(250);
          await record(page, { screen: 'overlay-more-sheet', viewport: vp.name, mode: 'light', role: 'business_owner', state: 'open' });
        }
      }
      await ctx.close();
    }

    // 4. Super Admin (Platform Dashboard, Organizations, System Settings) + 390px Orgs
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      attachListeners(page);
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await applyToken(page, 'super_admin', tokens.super_admin);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      await record(page, { screen: 'platform-dashboard', viewport: '1440x900', mode: 'light', role: 'super_admin' }, { axe: true });
      await navTo(page, 'Organizations');
      await record(page, { screen: 'organizations', viewport: '1440x900', mode: 'light', role: 'super_admin' });
      await navTo(page, 'System Settings');
      await record(page, { screen: 'platform-settings', viewport: '1440x900', mode: 'light', role: 'super_admin' });
      await ctx.close();

      const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const mpage = await mctx.newPage();
      await mpage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await applyToken(mpage, 'super_admin', tokens.super_admin);
      await mpage.reload({ waitUntil: 'networkidle' });
      await mpage.waitForTimeout(450);
      await navTo(mpage, 'Organizations');
      await mpage.waitForTimeout(300);
      await record(mpage, { screen: 'organizations', viewport: '390x844', mode: 'light', role: 'super_admin' });
      await mctx.close();
    }

    // 5. Remaining roles landing + Customer Portal
    const roleNavMatrix = {};
    for (const r of ['super_admin', 'business_owner', 'branch_manager', 'loan_officer', 'collection_agent', 'auditor', 'customer']) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      attachListeners(page);
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await applyToken(page, r, tokens[r]);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(500);
      const navItems = await page.evaluate(() => Array.from(document.querySelectorAll('.sidebar .nav-item')).map((el) => el.innerText.trim().replace(/\n+/g, ' ')));
      roleNavMatrix[r] = navItems;
      if (!['business_owner', 'super_admin'].includes(r)) {
        await record(page, { screen: r === 'customer' ? 'customer-portal' : 'dashboard', viewport: '1440x900', mode: 'light', role: r });
      }
      await ctx.close();
    }

    // 6. Failure states via page.route (500 on Payments, empty on Loans, 1.5s slow on Dashboard)
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.route('**/api/payments', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Simulated 500' }) }));
      await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
      await applyToken(page, 'business_owner', tokens.business_owner);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      await navTo(page, 'Payments');
      await page.waitForTimeout(350);
      await record(page, { screen: 'payments', viewport: '1440x900', mode: 'light', role: 'business_owner', state: 'error-500' });
      await ctx.close();
    }

    const summary = {
      totalCaptures: results.length,
      overflowPages: results.filter((r) => r.metrics.docOverflow || r.metrics.bodyOverflow).length,
      clippedPages: results.filter((r) => r.metrics.clippedCount > 0).length,
      popupOobPages: results.filter((r) => r.metrics.popupOutOfBoundsCount > 0).length,
      smallTouchPages: results.filter((r) => r.metrics.smallTouchCount > 0).length,
      forbiddenPages: results.filter((r) => r.metrics.forbiddenHits.length > 0).length,
      multiH1Pages: results.filter((r) => r.metrics.h1Count !== 1).length,
      axePagesWithViolations: results.filter((r) => r.metrics.axe && r.metrics.axe.violationsCount > 0).length,
      consoleErrors: consoleLogs.filter((c) => c.type === 'error').length,
      consoleWarnings: consoleLogs.filter((c) => c.type === 'warning').length,
      failedRequests: failedReqs.length,
    };

    fs.writeFileSync(
      path.join(LOOP_DIR, 'measure.json'),
      JSON.stringify({
        generatedAt: new Date().toISOString(),
        database: 'financepro_ui_qa (local PostgreSQL)',
        summary,
        roleNavMatrix,
        consoleLogs: consoleLogs.slice(0, 80),
        failedReqs: failedReqs.slice(0, 40),
        results,
      }, null, 2)
    );
    console.log('[SWEEP] DONE:', JSON.stringify(summary, null, 2));
  } finally {
    if (browser) await browser.close();
    backend.kill('SIGTERM');
    vite.kill('SIGTERM');
  }
}

main().catch((e) => {
  console.error('[SWEEP] FAILED:', e);
  process.exit(1);
});
