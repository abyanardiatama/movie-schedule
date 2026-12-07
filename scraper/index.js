import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CGV_CINEMAS, XXI_DISCOVERY_URLS, DELAY_MS, PAGE_TIMEOUT_MS } from './config.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA_DIR = path.join(ROOT, 'data');
const RAW_DIR = path.join(DATA_DIR, 'raw');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TIME_RE = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g;
const FORMAT_WORDS = [
  '2D', '3D', 'REGULAR', 'IMAX', '4DX', 'SCREENX', 'SCREEN X', 'GOLD CLASS', 'VELVET', 'SATIN',
  'STARIUM', 'SPHEREX', 'SWEETBOX', 'PREMIERE', 'THE PREMIERE', 'DOLBY', 'SKY SCREEN', 'PRIVATE BOX',
];

function safeName(s) {
  return s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80);
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

// Record every JSON response the page receives. This is how we discover the
// hidden schedule API without guessing.
function captureJson(page, bucket) {
  page.on('response', async (res) => {
    try {
      const ct = res.headers()['content-type'] || '';
      if (!ct.includes('json')) return;
      const body = await res.json();
      bucket.push({ url: res.url(), status: res.status(), body });
    } catch {
      /* ignore non-JSON or aborted responses */
    }
  });
}

// Fallback parser: turns the rendered page text into movie -> format -> times.
// It's a heuristic: once we know the real JSON API we replace this with exact parsing.
function parseScheduleText(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const movies = [];
  let movie = null;
  let format = 'REGULAR';
  let candidateTitle = null;

  for (const line of lines) {
    const times = [...line.matchAll(TIME_RE)].map((m) => `${m[1].padStart(2, '0')}:${m[2]}`);
    const upper = line.toUpperCase();
    const isFormat = FORMAT_WORDS.some((f) => upper === f || upper.startsWith(f + ' ') || upper.endsWith(' ' + f));

    if (times.length && line.replace(TIME_RE, '').replace(/[\s|,•-]/g, '').length < 4) {
      // A line that is (almost) only times.
      if (candidateTitle && (!movie || movie.title !== candidateTitle)) {
        movie = { title: candidateTitle, shows: {} };
        movies.push(movie);
      }
      if (movie) {
        movie.shows[format] = [...new Set([...(movie.shows[format] || []), ...times])].sort();
      }
      continue;
    }
    if (isFormat && line.length < 30) {
      format = upper;
      continue;
    }
    // Likely a movie title: not too short/long, no prices, not a nav word.
    if (line.length >= 2 && line.length <= 70 && !/rp|\d{2,}\.\d{3}|login|register|promo/i.test(line)) {
      candidateTitle = line;
      format = 'REGULAR'; // a new title starts a new format block
    }
  }
  return movies.filter((m) => Object.keys(m.shows).length);
}

async function scrapeCgv(browser) {
  const results = [];
  for (const c of CGV_CINEMAS) {
    const url = `https://www.cgv.id/schedule/cinema/${c.id}?name=${c.slug}`;
    const page = await browser.newPage();
    const json = [];
    captureJson(page, json);
    const entry = { chain: 'CGV', ...c, url, movies: [], error: null };
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: PAGE_TIMEOUT_MS });
      await page.waitForTimeout(3000); // let late schedule requests finish
      const text = await page.evaluate(() => document.body.innerText);
      entry.movies = parseScheduleText(text);
      const rawBase = path.join(RAW_DIR, 'cgv', safeName(c.slug));
      await ensureDir(rawBase);
      await fs.writeFile(path.join(rawBase, 'page.txt'), text);
      await fs.writeFile(path.join(rawBase, 'responses.json'), JSON.stringify(json, null, 2));
      await page.screenshot({ path: path.join(rawBase, 'page.png'), fullPage: true });
    } catch (err) {
      entry.error = String(err.message || err);
    } finally {
      await page.close();
    }
    console.log(`CGV ${c.name}: ${entry.movies.length} movies${entry.error ? ' (error: ' + entry.error + ')' : ''}`);
    results.push(entry);
    await sleep(DELAY_MS);
  }
  return results;
}

async function discoverXxi(browser) {
  for (const url of XXI_DISCOVERY_URLS) {
    const page = await browser.newPage();
    const json = [];
    captureJson(page, json);
    const rawBase = path.join(RAW_DIR, 'xxi', safeName(new URL(url).pathname || 'home') || 'home');
    try {
      await page.goto(url, { waitUntil: 'networkidle', timeout: PAGE_TIMEOUT_MS });
      await page.waitForTimeout(3000);
      const text = await page.evaluate(() => document.body.innerText);
      const links = await page.evaluate(() =>
        [...document.querySelectorAll('a[href]')].map((a) => ({ text: a.innerText.trim().slice(0, 80), href: a.href }))
      );
      await ensureDir(rawBase);
      await fs.writeFile(path.join(rawBase, 'page.txt'), text);
      await fs.writeFile(path.join(rawBase, 'links.json'), JSON.stringify(links, null, 2));
      await fs.writeFile(path.join(rawBase, 'responses.json'), JSON.stringify(json, null, 2));
      await page.screenshot({ path: path.join(rawBase, 'page.png'), fullPage: true });
      console.log(`XXI discovery ${url}: ${links.length} links, ${json.length} JSON responses`);
    } catch (err) {
      console.log(`XXI discovery ${url} failed: ${err.message || err}`);
    } finally {
      await page.close();
    }
    await sleep(DELAY_MS);
  }
}

async function main() {
  await ensureDir(RAW_DIR);
  const browser = await chromium.launch();
  const context = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
  });
  const ctxBrowser = { newPage: () => context.newPage() };

  const cinemas = await scrapeCgv(ctxBrowser);
  await discoverXxi(ctxBrowser);
  await browser.close();

  const out = {
    updatedAt: new Date().toISOString(),
    date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }),
    cinemas,
  };
  await fs.writeFile(path.join(DATA_DIR, 'schedule.json'), JSON.stringify(out, null, 2));
  console.log(`Saved ${cinemas.length} cinemas to data/schedule.json`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
