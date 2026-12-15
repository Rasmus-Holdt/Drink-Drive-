// Browser test against the web app in DEV MODE, with a host and a guest in two tabs (the dev backend
// syncs tabs through localStorage + BroadcastChannel). Fails if the game screen jumps: "Loading lobby…"
// during play, the host's tab or scroll changing while the guest scores, Home or the rematch lobby
// being pulled away, or a double tap on Next hole skipping a hole.
//
//   npm run test:e2e                       starts its own dev-mode server on port 8083
//   E2E_URL=http://localhost:8082 npm run test:e2e   uses a dev-mode server that is already running
//
// Needs a Playwright Chromium (`npx playwright-core install chromium-headless-shell`), or set
// E2E_CHROMIUM to a Chromium/Chrome executable.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const HEARTBEAT_MS = 15000;
let failures = 0;
const check = (cond, msg) => {
  console.log(cond ? 'ok  ' : 'FAIL', msg);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function chromiumPath() {
  if (process.env.E2E_CHROMIUM) return process.env.E2E_CHROMIUM;
  // Any Playwright-installed headless shell will do; the newest one wins.
  const cache = join(homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
  if (!existsSync(cache)) return undefined;
  const dirs = readdirSync(cache).filter((d) => d.startsWith('chromium_headless_shell-')).sort().reverse();
  for (const d of dirs) {
    const dir = join(cache, d);
    for (const sub of readdirSync(dir)) {
      const exe = join(dir, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  return undefined;
}

async function startServer() {
  if (process.env.E2E_URL) return { url: process.env.E2E_URL, stop: () => {} };
  const port = 8083;
  const child = spawn('npx', ['expo', 'start', '--web', '--port', String(port)], {
    env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: '', EXPO_PUBLIC_SUPABASE_ANON_KEY: '', CI: '1' },
    stdio: 'ignore',
    detached: true,
  });
  const url = `http://localhost:${port}`;
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) break;
    } catch {}
    await sleep(1000);
  }
  return { url, stop: () => process.kill(-child.pid) };
}

const server = await startServer();
const browser = await chromium.launch({ executablePath: chromiumPath() });
// One context: the tabs share localStorage (the dev database) but each has its own session.
const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
const host = await context.newPage();
const guest = await context.newPage();
for (const p of [host, guest]) p.on('dialog', (d) => d.accept());

try {
  const byTestId = (page, id) => page.locator(`[data-testid="${id}"]`);
  const hole = (page) => page.evaluate(() => document.body.innerText.match(/HOLE\n(\d+)/)?.[1]);
  const signUp = async (page, path, name) => {
    await page.goto(`${server.url}${path}`);
    await page.getByPlaceholder('e.g. Birdie Bella').fill(name);
    await page.keyboard.press('Enter');
  };

  // Host creates a lobby, guest joins with the code.
  await signUp(host, '/welcome?next=create', 'Host');
  await host.waitForURL(/\/lobby\//, { timeout: 60000 });
  const code = await host.evaluate(() => document.body.innerText.match(/LOBBY CODE\n([A-Z0-9]{6})/)?.[1]);
  check(!!code, `host got a lobby code (${code})`);
  await signUp(guest, `/welcome?next=join&code=${code}`, 'Guest');
  await guest.getByRole('button', { name: 'Join lobby' }).click();
  await guest.waitForURL(/\/lobby\//);

  // Host plans a route and tees off. From here on, "Loading lobby…" must never show up.
  await byTestId(host, 'plan-route').click();
  await host.getByPlaceholder('e.g. Copenhagen').fill('Copenhagen');
  await host.keyboard.press('Enter');
  await host.getByText('Copenhagen · Nyhavn (sample area)').click();
  await byTestId(host, 'generate-route').click();
  await byTestId(host, 'tee-off').click();
  await host.waitForURL(/\/game\//);
  await guest.waitForURL(/\/game\//, { timeout: 20000 });
  const watchLoading = (page) =>
    page.evaluate(() => {
      window.__loadingSeen = 0;
      new MutationObserver(() => {
        if (document.body.innerText.includes('Loading lobby')) window.__loadingSeen++;
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
    });
  await watchLoading(host);
  await watchLoading(guest);

  // Host sits on the Board tab, scrolled a little, while the guest scores and the heartbeat fires.
  await byTestId(host, 'tab-board').click();
  await host.evaluate(() => {
    const s = document.querySelector('[data-testid="tab-scroll-board"]');
    window.__scroller = s;
    if (s) s.scrollTop = 40;
  });
  const scrollBefore = await host.evaluate(() => window.__scroller?.scrollTop ?? 0);
  for (const n of [3, 5, 4]) {
    await byTestId(guest, `score-${n}`).click();
    await sleep(700);
  }
  await sleep(HEARTBEAT_MS + 3000);
  const after = await host.evaluate(() => ({
    sameScreen: !!window.__scroller && document.body.contains(window.__scroller),
    visible: !!window.__scroller?.offsetParent,
    scrollTop: window.__scroller?.scrollTop ?? 0,
    loading: window.__loadingSeen,
    path: location.pathname,
  }));
  check(after.path.startsWith('/game/'), 'host stays in the game while the guest scores');
  check(after.sameScreen && after.visible, 'host stays on the same Board tab (screen not replaced)');
  check(scrollBefore > 0 && after.scrollTop === scrollBefore, `host scroll position is unchanged (${scrollBefore} → ${after.scrollTop})`);
  check(after.loading === 0, '"Loading lobby…" never shows during the game');
  check((await guest.evaluate(() => window.__loadingSeen)) === 0, 'the guest never sees "Loading lobby…" during the game');

  // Home stays home even when scores keep coming in.
  await host.getByRole('button', { name: 'Home' }).click();
  await host.waitForURL((u) => new URL(u).pathname === '/');
  await byTestId(guest, 'score-6').click();
  await sleep(3000);
  check(new URL(host.url()).pathname === '/', 'Home stays on Home');

  // Back into the game: a double tap on Next hole moves exactly one hole.
  await host.getByText('tap to jump back in').click();
  await host.waitForURL(/\/game\//);
  await watchLoading(host);
  const before = await hole(host);
  await byTestId(host, 'advance-hole').dblclick();
  await sleep(2500);
  check(Number(await hole(host)) === Number(before) + 1, `a double tap moves one hole (${before} → ${await hole(host)})`);

  // Play to the end and start a rematch: the host must stay in the new lobby.
  for (let i = 0; i < 10 && new URL(host.url()).pathname.startsWith('/game/'); i++) {
    await byTestId(host, 'advance-hole').click();
    await sleep(1500);
  }
  await host.waitForURL(/\/results\//);
  await byTestId(host, 'rematch').click();
  await host.waitForURL(/\/lobby\//);
  const rematchPath = new URL(host.url()).pathname;
  await sleep(HEARTBEAT_MS + 3000);
  check(new URL(host.url()).pathname === rematchPath, 'host stays in the rematch lobby');
} catch (e) {
  check(false, `test crashed: ${e.message}`);
} finally {
  await browser.close();
  server.stop();
}

console.log(failures ? `${failures} e2e checks FAILED` : 'all e2e checks passed');
process.exit(failures ? 1 : 0);
