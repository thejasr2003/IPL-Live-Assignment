/**
 * Browser QA: drives a real Chrome through the manual test checklist (docs/TESTING.md):
 * registration and validation, follow/unfollow, field chips, live notifications for two
 * users, the offline user, mark-all-read, the live scorecard, layouts and console errors.
 *
 * Needs a running server, fresh data (it registers "rahul" and "priya") and the simulator:
 *   npm run reset && npm start          (terminal A)
 *   npm run simulate                    (terminal B)
 *   npm run qa:browser                  (terminal C)   CHROME_PATH=... if Chrome is elsewhere
 * Screenshots go to .qa/ (git-ignored).
 */
import puppeteer from 'puppeteer-core';
import { execSync } from 'node:child_process';

import { existsSync, mkdirSync } from 'node:fs';

const BASE = process.env.VERIFY_URL ?? 'http://localhost:4000';
const PROJECT = process.cwd();
const SHOTS = process.argv[2] ?? '.qa';
mkdirSync(SHOTS, { recursive: true });
const CHROME =
  process.env.CHROME_PATH ??
  [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ].find((p) => existsSync(p));
if (!CHROME) {
  console.error('Chrome not found. Set CHROME_PATH to a Chrome or Edge executable.');
  process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const check = (label, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  — ' + detail : ''}`); };
const consoleErrors = [];

async function newPage(browser, name, width = 1440, height = 900) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width, height });
  page.on('console', (m) => { if (m.type() === 'error' && !(name === 'dup' && m.text().includes('409'))) consoleErrors.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`[${name}] pageerror ${e.message}`));
  return page;
}
const text = (page) => page.evaluate(() => document.body.innerText);
async function waitText(page, needle, timeout = 8000) {
  try { await page.waitForFunction((n) => document.body.innerText.includes(n), { timeout }, needle); return true; } catch { return false; }
}
async function clickButton(page, label, scopeText) {
  return page.evaluate((label, scopeText) => {
    const scopes = scopeText ? [...document.querySelectorAll('article, li, form, section')].filter((e) => e.innerText.includes(scopeText)) : [document];
    const scope = scopes.sort((a, b) => (a.innerText?.length ?? 0) - (b.innerText?.length ?? 0))[0] ?? document;
    const btn = [...scope.querySelectorAll('button')].find((b) => b.innerText.trim() === label);
    if (!btn) return false;
    btn.click();
    return true;
  }, label, scopeText);
}
async function login(page, username, password, mode = 'login') {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  if (mode === 'register') await clickButton(page, 'Register');
  await page.type('#username', username);
  await page.type('#password', password);
  await page.click('button[type=submit]');
  return waitText(page, 'My teams', 10000);
}
async function api(method, path, body, token) {
  const res = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return res.json();
}
const notifCount = (page, title) => page.evaluate((t) => [...document.querySelectorAll('aside li')].filter((li) => li.innerText.startsWith(t) || li.innerText.includes('\n' + t)).length, title);
const chipPressed = (page, team, chip) => page.evaluate((team, chip) => {
  const card = [...document.querySelectorAll('article')].find((a) => a.innerText.includes(team));
  return [...(card?.querySelectorAll('button') ?? [])].find((b) => b.innerText.trim() === chip)?.getAttribute('aria-pressed');
}, team, chip);

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
try {
  // ---------- Login / register screens
  const anon = await newPage(browser, 'anon');
  await anon.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  check('logged-out visit to / redirects to /login', anon.url().endsWith('/login'));
  await anon.screenshot({ path: `${SHOTS}/login.png` });
  await clickButton(anon, 'Register');
  await waitText(anon, 'Create your account');
  await anon.screenshot({ path: `${SHOTS}/register.png` });
  await clickButton(anon, 'Create account');
  check('register with empty form shows validation errors', await waitText(anon, 'Username is required', 2000) && (await text(anon)).includes('Password is required'));
  await anon.type('#username', 'ab');
  await anon.type('#password', '123');
  await clickButton(anon, 'Create account');
  check('short username / password show rule errors', await waitText(anon, 'at least 3 characters', 2000) && (await text(anon)).includes('at least 6 characters'));

  // ---------- rahul registers, follows RCB + GT
  const rahul = await newPage(browser, 'rahul');
  check('rahul registers through the form and lands on the dashboard', await login(rahul, 'rahul', 'rahul123', 'register'));
  check('greeting uses the name', /Good (morning|afternoon|evening), Rahul/.test(await text(rahul)));
  await clickButton(rahul, 'Follow', 'Royal Challengers Bengaluru');
  await waitText(rahul, '1 of 10 subscribed');
  await clickButton(rahul, 'Follow', 'Gujarat Titans');
  check('follow from Discover: My teams shows 2 of 10', await waitText(rahul, '2 of 10 subscribed'));
  await rahul.reload({ waitUntil: 'networkidle0' });
  check('refresh keeps rahul logged in with his teams', await waitText(rahul, '2 of 10 subscribed'));

  const dup = await newPage(browser, 'dup');
  await login(dup, 'rahul', 'whatever1', 'register');
  check('duplicate username is rejected in the form', await waitText(dup, 'That username is taken', 3000));
  await dup.browserContext().close();

  // ---------- priya: RCB, Captain only
  const priya = await newPage(browser, 'priya');
  check('priya registers', await login(priya, 'priya', 'priya123', 'register'));
  await clickButton(priya, 'Follow', 'Royal Challengers Bengaluru');
  await waitText(priya, '1 of 10 subscribed');
  await sleep(300);
  await clickButton(priya, 'Captain', 'Notify me about');
  await priya.waitForFunction(() => document.body.innerText.includes('Captain only'), { timeout: 5000 }).catch(() => {});
  check('chip: Everything → Captain gives captain only', (await chipPressed(priya, 'Royal Challengers', 'Captain')) === 'true' && (await chipPressed(priya, 'Royal Challengers', 'Everything')) === 'false');
  await priya.reload({ waitUntil: 'networkidle0' });
  await waitText(priya, 'My teams');
  check('chip selection persists after refresh', (await chipPressed(priya, 'Royal Challengers', 'Captain')) === 'true');

  // ---------- admin changes
  const admin = await api('POST', '/api/auth/login', { username: 'admin', password: 'admin123' });
  const teams = (await api('GET', '/api/teams')).teams;
  const rcb = teams.find((t) => t.short === 'RCB');
  await sleep(500);
  await api('PATCH', `/api/admin/teams/${rcb.id}`, { captain: 'Virat Kohli' }, admin.token);
  check('captain change reaches rahul live', await waitText(rahul, 'Captain updated'));
  check('captain change reaches priya live', await waitText(priya, 'Captain updated'));
  check("rahul's RCB card shows the new captain", (await text(rahul)).includes('Virat Kohli'));

  await api('PATCH', `/api/admin/teams/${rcb.id}`, { wins: rcb.wins + 1, losses: rcb.losses + 1, points: rcb.points + 2 }, admin.token);
  check('rahul gets ONE "3 fields updated" card', await waitText(rahul, '3 fields updated'));
  await sleep(2500);
  check('exactly one grouped card (not three)', (await notifCount(rahul, '3 fields updated')) === 1 && (await notifCount(rahul, 'Wins updated')) === 0);
  check('priya (captain only) gets nothing for wins/losses/points', (await notifCount(priya, '3 fields updated')) === 0 && (await notifCount(priya, 'Captain updated')) === 1);
  await rahul.screenshot({ path: `${SHOTS}/dashboard.png` });
  await rahul.screenshot({ path: `${SHOTS}/dashboard-full.png`, fullPage: true });

  // Direct MongoDB change, no API involved
  execSync('npx tsx scripts/direct-update.ts RCB headCoach "Dinesh Karthik"', { cwd: PROJECT, env: process.env, stdio: 'pipe' });
  check('direct MongoDB change (no API) reaches rahul live', await waitText(rahul, 'Head coach updated'));

  // ---------- priya offline
  await clickButton(priya, 'Log out');
  await priya.waitForFunction(() => location.pathname === '/login', { timeout: 5000 });
  check('log out returns to the login screen', priya.url().endsWith('/login'));
  await api('PATCH', `/api/admin/teams/${rcb.id}`, { captain: 'Faf du Plessis' }, admin.token);
  await sleep(1500);
  await login(priya, 'priya', 'priya123');
  check('after logging back in, the change made while away is there', await waitText(priya, 'Faf du Plessis'));
  const unreadBefore = await priya.evaluate(() => document.querySelectorAll('aside [aria-label="Unread"]').length);
  check('it is unread (blue dot)', unreadBefore >= 1, `${unreadBefore} unread dots`);
  await clickButton(priya, 'Mark all read');
  await sleep(800);
  await priya.reload({ waitUntil: 'networkidle0' });
  await waitText(priya, 'My teams');
  const unreadAfter = await priya.evaluate(() => document.querySelectorAll('aside [aria-label="Unread"]').length);
  check('Mark all read clears unread, and it stays cleared after refresh', unreadAfter === 0 && (await text(priya)).includes('all caught up'));

  // ---------- chip logic on rahul's GT card
  await clickButton(rahul, 'Captain', 'Gujarat Titans');
  await sleep(800);
  const one = await chipPressed(rahul, 'Gujarat Titans', 'Captain');
  await clickButton(rahul, 'Captain', 'Gujarat Titans');
  await sleep(800);
  check('chip: deselecting the last field goes back to Everything', one === 'true' && (await chipPressed(rahul, 'Gujarat Titans', 'Everything')) === 'true');

  // ---------- live score
  const readScore = () => rahul.evaluate(() => document.querySelector('section[aria-live]')?.innerText ?? '');
  const s1 = await readScore();
  let s2 = s1;
  for (let i = 0; i < 24 && s2 === s1; i++) { await sleep(500); s2 = await readScore(); } // allow for the 10 s innings break
  check('scorecard updates ball by ball', s1 !== s2 && s1.includes('OVERS'));
  check('scorecard shows a striker *, bowler and this-over balls', /\*/.test(s2) && s2.includes('BOWLER') && s2.includes('THIS OVER'));
  check('feed status shows "Feed live"', s2.includes('Feed live'));

  // ---------- unfollow
  await clickButton(rahul, 'Unfollow', 'Gujarat Titans');
  check('unfollow from My teams', await waitText(rahul, '1 of 10 subscribed'));
  await clickButton(rahul, 'Follow', 'Gujarat Titans');
  await waitText(rahul, '2 of 10 subscribed');

  // ---------- layouts
  for (const [w, h, name] of [[1280, 800, 'w1280'], [390, 844, 'mobile']]) {
    await rahul.setViewport({ width: w, height: h });
    await sleep(400);
    const overflow = await rahul.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`no horizontal overflow at ${w}px`, overflow <= 0, `overflow ${overflow}px`);
    await rahul.screenshot({ path: `${SHOTS}/qa-${name}.png`, fullPage: name === 'mobile' });
  }
  await anon.setViewport({ width: 390, height: 844 });
  await anon.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await anon.screenshot({ path: `${SHOTS}/qa-login-mobile.png`, fullPage: true });

  // ---------- admin panel
  const adminPage = await newPage(browser, 'admin');
  await login(adminPage, 'admin', 'admin123');
  await adminPage.goto(`${BASE}/admin`, { waitUntil: 'networkidle0' });
  check('admin panel loads for admin', await waitText(adminPage, 'Admin panel'));
  await adminPage.screenshot({ path: `${SHOTS}/admin.png` });
  await rahul.goto(`${BASE}/admin`, { waitUntil: 'networkidle0' });
  check('non-admin is sent away from /admin', !rahul.url().endsWith('/admin'));

  check('no browser console errors', consoleErrors.length === 0, consoleErrors.slice(0, 5).join(' | '));
} catch (err) {
  check('QA ran to completion', false, err.stack);
} finally {
  await browser.close();
}
console.log(`\n${fail === 0 ? '✔ BROWSER QA PASSED' : '✘ BROWSER QA FAILED'}: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
