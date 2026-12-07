// Pre-sale schedules: movies on jadwalnonton's Coming Soon list that already
// have showtimes for future dates. Only the cities where a movie is on sale are
// fetched, one page per city per date, so the extra load stays small.
import { BASE, CHAINS, PRESALE_MAX_DATES } from './config.js';

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
const isoDate = (yyyymmdd) => `${yyyymmdd.slice(0, 4)}-${yyyymmdd.slice(4, 6)}-${yyyymmdd.slice(6, 8)}`;

async function listComingSoon(get) {
  const $ = await get(`${BASE}/comingsoon/`);
  const films = [];
  $('.item.movie').each((_, el) => {
    const a = $(el).find('h2 a').first();
    const url = a.attr('href');
    if (!url || films.some((f) => f.url === url)) return;
    const slug = url.replace(/\/$/, '').split('/').pop();
    if (!/^[a-z0-9-]{1,100}$/.test(slug)) return; // only plain slugs (used in a RegExp and URLs)
    const info = $(el).find('span.moket').not('.pat').map((__, s) => clean($(s).text())).get();
    films.push({
      title: clean(a.text()),
      url,
      slug,
      poster: $(el).find('img.poster').attr('src') || null,
      info: info.slice(0, 2).join(' · ') || null, // genre · duration
    });
  });
  return films;
}

function citiesOnSale($, film) {
  const re = new RegExp(`/film/\\d{4}/${film.slug}/di-([a-z0-9-]{1,60})/$`);
  const set = new Set();
  $('a[href]').each((_, a) => {
    const m = ($(a).attr('href') || '').match(re);
    if (m) set.add(m[1]);
  });
  return [...set];
}

function parseFilmCityPage($) {
  const dates = [];
  $('#tgl_ftab a[data-ref]').each((_, a) => {
    const m = ($(a).attr('data-ref') || '').match(/\/(\d{8})$/);
    if (m) dates.push({ key: m[1], label: clean($(a).text()) });
  });
  const activeLabel = clean($('#tgl_ftab_c').text());

  const cinemas = [];
  $('.thealist > .item').each((_, item) => {
    const desc = $(item).find('.sched_desc');
    const a = desc.find('h2 a').first();
    const url = a.attr('href');
    if (!url) return;
    const logo = (desc.find('.thlogo').attr('class') || '').split(/\s+/).find((c) => c && c !== 'thlogo') || 'none';
    const cinema = {
      id: url.split('/').pop().replace(/\.html$/, ''),
      name: clean(a.text()),
      chain: CHAINS[logo] || logo.toUpperCase(),
      shows: [],
    };
    let current = null;
    desc.children().each((__, child) => {
      const $c = $(child);
      if ($c.is('b.htm')) {
        current = { format: clean($c.text()), price: null, times: [] };
        cinema.shows.push(current);
      } else if ($c.is('span.htm') && current) {
        current.price = clean($c.text()).replace(/^tiket\s*/i, '').replace(/^Rp\.\s*/i, 'Rp ') || null;
      } else if ($c.is('ul') && current) {
        current.times = $c.find('li').map((___, li) => clean($(li).attr('data-tm') || $(li).text())).get()
          .filter((t) => /^\d{1,2}[:.]\d{2}$/.test(t));
      }
    });
    cinema.shows = cinema.shows.filter((s) => s.times.length);
    if (cinema.shows.length) cinemas.push(cinema);
  });
  return { dates, activeLabel, cinemas };
}

// Returns { [citySlug]: [ { title, url, poster, info, dates: [ { date, label, cinemas } ] } ] }
export async function scrapePresale(get, cityFilter, log = console.log) {
  const films = await listComingSoon(get);
  const byCity = {};
  for (const film of films) {
    let cities;
    try {
      cities = citiesOnSale(await get(film.url), film);
    } catch (err) {
      log(`! presale ${film.title}: ${err.message}`);
      continue;
    }
    if (cityFilter.length) cities = cities.filter((c) => cityFilter.includes(c));
    if (!cities.length) continue;

    let pages = 0;
    for (const city of cities) {
      try {
        const first = parseFilmCityPage(await get(`${film.url}di-${city}/`));
        pages++;
        if (!first.dates.length) continue;
        const dates = [];
        for (const d of first.dates.slice(0, PRESALE_MAX_DATES)) {
          const page = d.label === first.activeLabel ? first : parseFilmCityPage(await get(`${film.url}in-${city}/${d.key}`));
          if (page !== first) pages++;
          if (page.cinemas.length) dates.push({ date: isoDate(d.key), label: d.label, cinemas: page.cinemas });
        }
        if (dates.length) {
          (byCity[city] ||= []).push({ title: film.title, url: film.url, poster: film.poster, info: film.info, dates });
        }
      } catch (err) {
        log(`! presale ${film.title} / ${city}: ${err.message}`);
      }
    }
    log(`Presale ${film.title}: ${cities.length} cities, ${pages} pages`);
  }
  return byCity;
}
