// Does every game fit on small phones? Usage: node scripts/fit.mjs [baseUrl] (needs the dev server or a preview)
// Env: IDS=a,b (default all), LEVELS=1,5, SIZES=390x844,375x553, LOCALES=en,fr, SEED=1, SHOTS=dir (one per failure).
// Mounts each game in the feed, resizes the page through the sizes, and reports:
//   overflow  the game is taller or wider than the space between the header and the footer
//   hidden    a cell or button that ends up (partly) outside that space
//   spill     a label wider than its button or key
//   chrome    the header, footer or single-game bar overlaps itself or leaves the screen
// Scrollable parts of a game (word lists, guess histories) only have to be reachable. Exits 1 on any failure.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:5180/';
const list = (v, d) => (process.env[v] ?? d).split(',').filter(Boolean);
const levels = list('LEVELS', '1,5').map(Number);
const locales = list('LOCALES', 'en,fr');
const sizes = list('SIZES', '390x844,390x664,360x640,375x553').map((s) => s.split('x').map(Number));
const only = list('IDS', '');
const seed = Number(process.env.SEED ?? 1);
const shots = process.env.SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

/** Runs in the page: the problems of the card on screen. */
function check() {
  const card = [...document.querySelectorAll('.feed .card, .lab .card')].find((c) => c.offsetParent && c.querySelector('.puzzle'));
  const stage = card.querySelector('.stage');
  const puzzle = card.querySelector('.puzzle');
  const S = stage.getBoundingClientRect();
  const P = puzzle.getBoundingClientRect();
  const C = card.getBoundingClientRect();
  const out = [];
  const name = (el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${el.textContent.trim().slice(0, 14)}"`;
  const over = Math.max(P.height - S.height, puzzle.scrollWidth - stage.clientWidth);
  if (over > 1) out.push(`overflow ${Math.round(over)}px of ${Math.round(S.height)}`);
  const scrolls = (el) => {
    for (let e = el.parentElement; e && e !== puzzle; e = e.parentElement) {
      const o = getComputedStyle(e);
      if (/auto|scroll/.test(o.overflowY + o.overflowX) && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1))
        return true;
    }
    return false;
  };
  /** Box of an element, cut to the drawing it belongs to (an SVG hides what sticks out of it). */
  const clip = (el) => {
    const r = el.getBoundingClientRect();
    const v = el.ownerSVGElement?.getBoundingClientRect();
    if (!v) return r;
    const left = Math.max(r.left, v.left);
    const top = Math.max(r.top, v.top);
    const right = Math.min(r.right, v.right);
    const bottom = Math.min(r.bottom, v.bottom);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  /** The text of a control is wider than the control. */
  const spills = (el) => {
    const r = el.getBoundingClientRect();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim() || getComputedStyle(n.parentElement).opacity === '0') continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const t = range.getBoundingClientRect();
      if (shown(t) && (t.left < r.left || t.right > r.right)) return true;
    }
    return false;
  };
  const shown = (r) => r.width > 0 && r.height > 0;
  const lost = [...puzzle.querySelectorAll('button, [role="button"], .cell')].filter((el) => {
    const r = clip(el);
    if (!shown(r) || (r.left >= S.left - 4 && r.right <= S.right + 4 && r.top >= S.top - 4 && r.bottom <= S.bottom + 4)) return false;
    return !scrolls(el);
  });
  if (lost.length) out.push(`hidden ${lost.length}: ${name(lost[0])}`);
  const spill = [...card.querySelectorAll('.key, .btn'), ...document.querySelectorAll('.lab-bar .btn')].filter(
    (el) => shown(el.getBoundingClientRect()) && spills(el),
  );
  if (spill.length) out.push(`spill ${spill.length}: ${name(spill[0])}`);
  // Header, footer and bar: every item inside the card, none over another.
  const bar = [...document.querySelectorAll('.lab-bar')].find((b) => b.offsetParent);
  for (const row of [card.querySelector('.card-head'), card.querySelector('.card-foot'), card.querySelector('.card-foot .actions'), bar]) {
    if (!row) continue;
    const kids = [...row.children].map((el) => [el, el.getBoundingClientRect()]).filter(([, r]) => shown(r));
    for (const [el, r] of kids) if (r.right > C.right + 1 || r.left < C.left - 1) out.push(`chrome off screen: ${name(el)}`);
    kids.forEach(([a, x], i) => {
      for (const [b, y] of kids.slice(i + 1))
        if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1)
          out.push(`chrome overlap: ${name(a)} / ${name(b)}`);
    });
  }
  const tabs = document.querySelector('.tabs')?.getBoundingClientRect();
  if (tabs && tabs.top > C.top && C.bottom > tabs.top + 1) out.push('chrome card under the tab bar');
  return out;
}

const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
let fails = 0;
let checks = 0;

/** Sweep one page over the sizes and print what doesn't fit. */
async function sweep(page, label) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    // Two frames: the resize observer, then the refitted board.
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))));
    const probs = await page.evaluate(check);
    checks++;
    if (!probs.length) continue;
    fails++;
    console.log(`FAIL ${label} ${width}x${height}: ${probs.join(' | ')}`);
    if (shots) await page.screenshot({ path: join(shots, `${label.replaceAll(' ', '-')}-${width}x${height}.png`) });
  }
}

/** Go to an app path without reloading the page. */
const go = (page, path) =>
  page.evaluate((href) => {
    const a = document.createElement('a');
    a.href = href;
    document.body.append(a);
    a.click();
    a.remove();
  }, path);

await Promise.all(
  locales.flatMap((locale) =>
    levels.map(async (level) => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      ctx.setDefaultTimeout(120_000);
      await ctx.addInitScript(
        ([lang, lv, start]) => {
          // Same boards on every run.
          let x = start >>> 0;
          Math.random = () => {
            x = (x + 0x6d2b79f5) >>> 0;
            let t = Math.imul(x ^ (x >>> 15), 1 | x);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
          };
          localStorage.setItem('puzzle-feed:locale', lang);
          if (!localStorage.getItem('puzzle-feed:v1'))
            localStorage.setItem(
              'puzzle-feed:v1',
              JSON.stringify({
                v: 1,
                name: '',
                created: Date.now(),
                theme: 'system',
                autoAdvance: false,
                startLevel: lv,
                types: {},
                stats: {},
                days: {},
                daily: {},
              }),
            );
        },
        [locale, level, seed],
      );
      const page = await ctx.newPage();
      page.on('pageerror', (e) => {
        fails++;
        console.log(`PAGEERROR ${locale} L${level} ${e.message}`);
      });
      await page.goto(base);
      await page.waitForFunction(() => window.__puzzles);
      const ids = only.length ? only : await page.evaluate(() => window.__puzzles);
      for (const id of ids) {
        await page.setViewportSize({ width: 390, height: 844 });
        await go(page, `/play/${id}`);
        try {
          await page.waitForSelector(`.feed .card[data-puzzle="${id}"] .puzzle > *`, { timeout: 30_000 });
        } catch {
          fails++;
          console.log(`FAIL ${id} L${level} ${locale}: the board never showed`);
          await page.goto(base);
          continue;
        }
        await sweep(page, `${id} L${level} ${locale}`);
      }
      // The single-game page has a bar of its own, and a solved card another footer: check them on one game.
      await go(page, '/game/pipes/new/1');
      await page.waitForSelector('.lab .card .puzzle > *');
      await sweep(page, `single-game ${locale}`);
      if (level === levels[0]) {
        await page.setViewportSize({ width: 390, height: 844 });
        await go(page, '/play/lights');
        const card = page.locator('.feed .card').first();
        for (let i = 0; i < 80 && !(await card.locator('.win').count()); i++) {
          await card.locator('[data-action="hint"]').click();
          await card.locator('.hint-actions .btn.primary').click();
          await page.waitForTimeout(30);
        }
        await card.locator('.win').waitFor();
        await sweep(page, `solved ${locale}`);
      }
      await ctx.close();
    }),
  ),
);
await browser.close();
console.log(`\n${fails} problem(s) in ${checks} checks`);
process.exit(fails ? 1 : 0);
