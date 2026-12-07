import * as cheerio from 'cheerio';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, CITIES, CONCURRENCY, DELAY_MS, RETRIES, USER_AGENT, CHAINS, PRESALE } from './config.js';
import { scrapePresale } from './presale.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = path.join(ROOT, 'data');
const CITY_DIR = path.join(DATA_DIR, 'cities');
const PRESALE_DIR = path.join(DATA_DIR, 'presale');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

let requestCount = 0;

const ALLOWED_HOST = new URL(BASE).hostname;
const MAX_BYTES = 3 * 1024 * 1024; // a normal page is ~150 KB
const MAX_REDIRECTS = 3;

// Only ever talk to jadwalnonton.com, over HTTPS, and refuse oversized pages.
function checkUrl(url) {
  const u = new URL(url, BASE);
  if (u.protocol !== 'https:' || (u.hostname !== ALLOWED_HOST && u.hostname !== `www.${ALLOWED_HOST}`)) {
    throw Object.assign(new Error(`Blocked URL outside ${ALLOWED_HOST}: ${u.href}`), { fatal: true });
  }
  return u.href;
}

async function fetchOnce(url) {
  let target = checkUrl(url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    requestCount++;
    const res = await fetch(target, {
      headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'id-ID,id;q=0.9' },
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      target = checkUrl(new URL(res.headers.get('location'), target).href);
      continue;
    }
    if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
    if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { fatal: true });
    if (!(res.headers.get('content-type') || '').includes('text/html')) {
      throw Object.assign(new Error('Unexpected content type'), { fatal: true });
    }
    if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) {
      throw Object.assign(new Error('Page too large'), { fatal: true });
    }
    const html = await res.text();
    if (html.length > MAX_BYTES) throw Object.assign(new Error('Page too large'), { fatal: true });
    return html;
  }
  throw Object.assign(new Error('Too many redirects'), { fatal: true });
}

async function get(url) {
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const html = await fetchOnce(url);
      await sleep(DELAY_MS);
      return cheerio.load(html);
    } catch (err) {
      if (err.fatal || attempt === RETRIES) throw err;
      await sleep(DELAY_MS * 5 * (attempt + 1)); // back off before retrying
    }
  }
}

// Run fn over items with a small fixed number of workers.
async function pool(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  return out;
}

async function listCities() {
  const $ = await get(`${BASE}/bioskop/`);
  const cities = new Map();
  $('a[href]').each((_, a) => {
    const m = ($(a).attr('href') || '').match(/\/bioskop\/di-([a-z0-9-]{1,60})\/$/);
    if (m && !cities.has(m[1])) cities.set(m[1], clean($(a).text()) || m[1]);
  });
  return [...cities].map(([slug, name]) => ({ slug, name: titleCase(name || slug) }));
}

function titleCase(s) {
  return s.replace(/-/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

async function listCinemas(city) {
  const firstUrl = `${BASE}/bioskop/di-${city.slug}/`;
  const $first = await get(firstUrl);
  let maxPage = 1;
  let cityParam = null;
  $first('a[href*="page="]').each((_, a) => {
    const href = $first(a).attr('href');
    const m = href.match(/[?&]city=(\d+)&page=(\d+)/);
    if (m && href.includes(`/di-${city.slug}/`)) {
      cityParam = m[1];
      maxPage = Math.max(maxPage, Number(m[2]));
    }
  });

  const pages = [$first];
  for (let p = 2; p <= maxPage; p++) {
    pages.push(await get(`${firstUrl}?city=${cityParam}&page=${p}`));
  }

  const cinemas = new Map();
  for (const $ of pages) {
    $('.item.theater').each((_, el) => {
      const a = $(el).find('a[href$=".html"]').first();
      const url = a.attr('href');
      if (!url || cinemas.has(url)) return;
      const icon = ($(el).find('i.icon').attr('class') || '').split(/\s+/).find((c) => c && !['icon', 'absolute', 'right'].includes(c)) || 'none';
      cinemas.set(url, {
        id: url.split('/').pop().replace(/\.html$/, ''),
        name: clean($(el).find('.judul').text()),
        chain: CHAINS[icon] || icon.toUpperCase(),
        url,
      });
    });
  }
  return [...cinemas.values()];
}

function parseCinema($, cinema) {
  const top = $('p.topdesc').first();
  top.find('#stmap').remove();
  top.find('br').replaceWith(' ');
  const address = clean(top.text().split(/harga tiket/i).pop());
  const date = clean($('#tgl_ftab_c').text());

  const movies = [];
  $('.thealist .item').each((_, item) => {
    const desc = $(item).find('.sched_desc');
    const titleLink = desc.find('h2 a').first();
    const movie = {
      title: clean(titleLink.text()),
      url: titleLink.attr('href') || null,
      rating: clean(desc.find('h2 .rating').text()) || null,
      info: clean(desc.find('p').first().text()) || null, // genre + duration
      poster: $(item).find('img.poster').attr('src') || null,
      shows: [],
    };
    let current = null;
    desc.children().each((_, child) => {
      const $c = $(child);
      if ($c.is('span.showgroup')) {
        current = { format: clean($c.text()), price: null, times: [] };
        movie.shows.push(current);
      } else if ($c.is('span.htm') && current) {
        const price = clean($c.text()).replace(/^tiket\s*/i, '');
        current.price = price || null;
      } else if ($c.is('ul.usch') && current) {
        current.times = $c.find('li').map((__, li) => clean($(li).text())).get().filter((t) => /^\d{1,2}[:.]\d{2}$/.test(t));
      }
    });
    if (movie.title && movie.shows.length) movies.push(movie);
  });
  return { ...cinema, address, date, movies };
}

async function loadTags() {
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, 'tags.json'), 'utf8')).cinemas || {};
  } catch {
    return {};
  }
}

async function main() {
  const started = Date.now();
  await fs.mkdir(CITY_DIR, { recursive: true });
  const tags = await loadTags();

  const wanted = (process.env.CITIES || '').split(',').map((s) => s.trim()).filter(Boolean);
  const filter = wanted.length ? wanted : CITIES;
  let cities = await listCities();
  if (filter.length) cities = cities.filter((c) => filter.includes(c.slug));
  console.log(`Cities to scrape: ${cities.length}`);

  const index = [];
  for (const city of cities) {
    let cinemas;
    try {
      cinemas = await listCinemas(city);
    } catch (err) {
      console.log(`! ${city.name}: could not list cinemas (${err.message})`);
      continue;
    }
    const results = await pool(cinemas, async (c) => {
      try {
        const $ = await get(c.url);
        return { ...parseCinema($, c), tags: tags[c.id] || [] };
      } catch (err) {
        return { ...c, tags: tags[c.id] || [], movies: [], error: err.message };
      }
    });
    const updatedAt = new Date().toISOString();
    await fs.writeFile(
      path.join(CITY_DIR, `${city.slug}.json`),
      JSON.stringify({ city: city.name, slug: city.slug, updatedAt, cinemas: results })
    );
    const withShows = results.filter((r) => r.movies.length).length;
    const errors = results.filter((r) => r.error).length;
    index.push({ slug: city.slug, name: city.name, cinemas: results.length, withShows, errors, updatedAt });
    console.log(`${city.name}: ${results.length} cinemas, ${withShows} with schedules${errors ? `, ${errors} errors` : ''}`);
  }

  // Pre-sale: coming-soon movies that already sell tickets for future dates.
  const presaleCount = {};
  if (PRESALE) {
    await fs.mkdir(PRESALE_DIR, { recursive: true });
    const byCity = await scrapePresale(get, filter);
    const scraped = new Set(index.map((c) => c.slug));
    for (const f of await fs.readdir(PRESALE_DIR)) {
      const slug = f.replace(/\.json$/, '');
      if (scraped.has(slug) && !byCity[slug]) await fs.rm(path.join(PRESALE_DIR, f)); // sale over or film released
    }
    for (const [slug, films] of Object.entries(byCity)) {
      if (!scraped.has(slug)) continue;
      await fs.writeFile(path.join(PRESALE_DIR, `${slug}.json`), JSON.stringify({ slug, updatedAt: new Date().toISOString(), films }));
      presaleCount[slug] = films.length;
    }
  }
  index.forEach((c) => (c.presale = presaleCount[c.slug] || 0));

  // Keep entries for cities not scraped this run (e.g. when CITIES is set).
  let previous = [];
  try {
    previous = JSON.parse(await fs.readFile(path.join(DATA_DIR, 'index.json'), 'utf8')).cities || [];
  } catch {}
  const merged = new Map(previous.map((c) => [c.slug, c]));
  index.forEach((c) => merged.set(c.slug, c));
  const cityList = [...merged.values()].sort((a, b) => a.name.localeCompare(b.name));

  await fs.writeFile(
    path.join(DATA_DIR, 'index.json'),
    JSON.stringify({ updatedAt: new Date().toISOString(), source: BASE, cities: cityList }, null, 1)
  );
  console.log(`Done: ${index.length} cities, ${requestCount} requests, ${Math.round((Date.now() - started) / 1000)}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
