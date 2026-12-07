const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

// Extra features some cinemas put inside the format label.
const FEATURES = [['Infinity Vision', /INFINITY VISION/], ['Dolby Atmos', /ATMOS/], ['HFR', /,\s*HF\b/]];
const featuresOf = (format) => FEATURES.filter(([, re]) => re.test(format.toUpperCase())).map(([n]) => n);
// "Infinity Vision, VIP 2D,Atmos," -> "VIP 2D"
const formatName = (format) => format.replace(/INFINITY VISION\s*,?/i, '').split(',').map(x => x.trim()).filter(x => x && !/^(ATMOS|HF)$/i.test(x)).join(', ') || format;

// Group the many raw format names into a few filterable kinds.
function kindOf(format) {
  const f = formatName(format).toUpperCase();
  if (f.includes('IMAX')) return 'IMAX';
  if (f.includes('4DX')) return '4DX';
  if (f.includes('SCREENX')) return 'ScreenX';
  if (f.includes('STARIUM') || f.includes('MACRO XE') || f.includes('SPHEREX')) return 'Layar besar';
  if (/PREMIERE|GOLD|VELVET|SATIN|LUXE|VIP|PLATINUM|SWEETBOX|SUITE|PRIVATE/.test(f)) return 'Premium';
  if (f.includes('3D')) return '3D';
  return 'Reguler';
}

let index = null, city = null, presale = null, mode = 'cinema', limit = 30, presaleDate = {};

// ---- Date & time filters ----
const TIME_PRESETS = { pagi: [0, 719], siang: [720, 899], sore: [900, 1079], malam: [1080, 1439] };
function timeRange() {
  const v = $('time').value;
  if (!v) return null;
  if (v === 'custom') {
    const from = $('tFrom').value ? toMin($('tFrom').value) : 0;
    const to = $('tTo').value ? toMin($('tTo').value) : 1439;
    return [from, to];
  }
  return TIME_PRESETS[v];
}
// Handles ranges that cross midnight, e.g. 22:00–01:00.
const inRange = (t, r) => !r || (r[0] <= r[1] ? toMin(t) >= r[0] && toMin(t) <= r[1] : toMin(t) >= r[0] || toMin(t) <= r[1]);
const selDate = () => $('date').value; // '' = today
const viewingToday = () => !selDate() && city.isToday;
function dateLabel(iso) {
  return new Date(iso + 'T12:00:00+07:00').toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' });
}

// Cinemas with their movies for the selected date. Future dates only have pre-sale movies.
function dayCinemas() {
  const date = selDate();
  if (!date) return city.cinemas;
  const byId = new Map();
  for (const f of presale?.films || []) {
    const day = f.dates.find(d => d.date === date);
    if (!day) continue;
    for (const c of day.cinemas) {
      if (!byId.has(c.id)) {
        const base = city.cinemas.find(x => x.id === c.id) || {};
        byId.set(c.id, { id: c.id, name: c.name, chain: c.chain, address: base.address, tags: base.tags || [], movies: [] });
      }
      byId.get(c.id).movies.push({ title: f.title, info: f.info, rating: null, url: f.url, shows: c.shows });
    }
  }
  return [...byId.values()];
}
const matchesKind = (s, kind) => !kind || s.kind === kind || featuresOf(s.format).includes(kind);

function nowMinutes() {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  return Number(p.find(x => x.type === 'hour').value) % 24 * 60 + Number(p.find(x => x.type === 'minute').value);
}
const todayJkt = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
const toMin = (t) => { const [h, m] = t.replace('.', ':').split(':').map(Number); return h * 60 + m; };

function fillSelect(sel, values, allLabel) {
  const keep = sel.value;
  sel.replaceChildren(new Option(allLabel, ''));
  [...new Set(values)].sort((a, b) => a.localeCompare(b)).forEach(v => sel.add(new Option(v, v)));
  sel.value = [...sel.options].some(o => o.value === keep) ? keep : '';
}

// Returns filtered, normalized rows: {cinema, movie, shows:[{format, kind, price, times}]}
function rows() {
  const chain = $('chain').value, kind = $('kind').value, cin = $('cinema').value;
  const q = $('q').value.trim().toLowerCase();
  const hidePast = $('hidePast').checked && viewingToday();
  const now = nowMinutes();
  const range = timeRange();
  const out = [];
  for (const c of dayCinemas()) {
    if (chain && c.chain !== chain) continue;
    if (cin && c.id !== cin) continue;
    for (const m of c.movies || []) {
      if (q && !m.title.toLowerCase().includes(q)) continue;
      const shows = m.shows
        .map(s => ({ ...s, kind: kindOf(s.format), times: s.times.filter(t => inRange(t, range) && (!hidePast || toMin(t) >= now - 5)) }))
        .filter(s => matchesKind(s, kind) && s.times.length);
      if (shows.length) out.push({ cinema: c, movie: m, shows });
    }
  }
  return out;
}

function showBlock(parent, s, now) {
  const head = el('div', 'fmt');
  const name = el('span', null, formatName(s.format));
  featuresOf(s.format).forEach(f => name.append(el('span', 'badge', f)));
  head.append(name, el('span', null, s.price || ''));
  const times = el('div', 'times');
  s.times.forEach(t => times.append(el('span', 't' + (now != null && viewingToday() && toMin(t) < now ? ' past' : ''), t)));
  parent.append(head, times);
}

function tagList(c) {
  const box = el('div', 'tags');
  (c.tags || []).forEach(t => box.append(el('span', 'tag', t)));
  return box;
}

function renderPresale(list) {
  const chain = $('chain').value, kind = $('kind').value, cin = $('cinema').value;
  const q = $('q').value.trim().toLowerCase();
  const films = (presale?.films || []).filter(f => !q || f.title.toLowerCase().includes(q));
  if (!films.length) { list.append(el('div', 'empty', 'Belum ada film pre-sale di kota ini.')); return; }
  for (const f of films) {
    const card = el('section', 'card');
    card.append(el('h2', null, f.title), el('div', 'sub', [f.info, 'Pre-sale ' + f.dates.length + ' tanggal'].filter(Boolean).join(' · ')));
    const sel = f.dates.find(d => d.date === presaleDate[f.url]) || f.dates.find(d => d.date === selDate()) || f.dates[0];
    const chips = el('div', 'dates');
    f.dates.forEach(d => {
      const b = el('button', d === sel ? 'on' : '', d.label.replace(/ \d{4}$/, ''));
      b.onclick = () => { presaleDate[f.url] = d.date; render(); };
      chips.append(b);
    });
    card.append(chips);
    let shown = 0;
    for (const c of sel.cinemas) {
      if ((chain && c.chain !== chain) || (cin && c.id !== cin)) continue;
      const range = timeRange();
      const shows = c.shows.map(s => ({ ...s, kind: kindOf(s.format), times: s.times.filter(t => inRange(t, range)) }))
        .filter(s => matchesKind(s, kind) && s.times.length);
      if (!shows.length) continue;
      const row = el('div', 'row');
      const tags = city.cinemas.find(x => x.id === c.id)?.tags || [];
      row.append(el('h3', null, c.name), el('div', 'sub', c.chain));
      if (tags.length) row.append(tagList({ tags }));
      shows.forEach(s => showBlock(row, s, null));
      card.append(row);
      shown++;
    }
    if (!shown) card.append(el('div', 'empty', 'Tidak ada jadwal yang cocok di tanggal ini.'));
    list.append(card);
  }
}

function render() {
  const list = $('list');
  list.replaceChildren();
  $('hidePast').parentElement.style.visibility = mode === 'presale' || selDate() ? 'hidden' : '';
  if (mode === 'presale') return renderPresale(list);
  if (selDate()) list.append(el('div', 'note', `Jadwal ${dateLabel(selDate())}: baru film pre-sale yang tersedia. Film lain muncul di hari tayangnya.`));
  const now = viewingToday() ? nowMinutes() : null;
  const data = rows();
  const groups = new Map();
  for (const r of data) {
    const key = mode === 'cinema' ? r.cinema.id : r.movie.title.toUpperCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const entries = [...groups.values()];
  if (mode === 'movie') entries.sort((a, b) => b.length - a.length);

  for (const g of entries.slice(0, limit)) {
    const card = el('section', 'card');
    if (mode === 'cinema') {
      const c = g[0].cinema;
      card.append(el('h2', null, c.name), el('div', 'sub', `${c.chain}${c.address ? ' · ' + c.address : ''}`));
      if (c.tags?.length) card.append(tagList(c));
      for (const r of g) {
        const row = el('div', 'row');
        row.append(el('h3', null, r.movie.title), el('div', 'sub', [r.movie.rating, r.movie.info].filter(Boolean).join(' · ')));
        r.shows.forEach(s => showBlock(row, s, now));
        card.append(row);
      }
    } else {
      const m = g[0].movie;
      card.append(el('h2', null, m.title), el('div', 'sub', [m.rating, m.info, `${g.length} bioskop`].filter(Boolean).join(' · ')));
      for (const r of g) {
        const row = el('div', 'row');
        row.append(el('h3', null, r.cinema.name), el('div', 'sub', r.cinema.chain));
        if (r.cinema.tags?.length) row.append(tagList(r.cinema));
        r.shows.forEach(s => showBlock(row, s, now));
        card.append(row);
      }
    }
    list.append(card);
  }
  if (!entries.length) list.append(el('div', 'empty', timeRange() ? 'Tidak ada jadwal di jam ini.' : 'Tidak ada jadwal yang cocok.'));
  if (entries.length > limit) {
    const more = el('button', 'more', `Tampilkan lebih banyak (${entries.length - limit} lagi)`);
    more.onclick = () => { limit += 30; render(); };
    list.append(more);
  }
}

async function loadCity(slug) {
  $('meta').textContent = 'Memuat…';
  const res = await fetch(`data/cities/${slug}.json`, { cache: 'no-store' });
  city = await res.json();
  presale = null;
  if (index.cities.find(c => c.slug === slug)?.presale) {
    try { const r = await fetch(`data/presale/${slug}.json`, { cache: 'no-store' }); if (r.ok) presale = await r.json(); } catch {}
  }
  $('m-presale').textContent = presale ? `Pre-sale (${presale.films.length})` : 'Pre-sale';
  city.isToday = city.updatedAt && new Date(city.updatedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }) === todayJkt();
  store.set('city', slug);
  const upd = new Date(city.updatedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' });
  const date = city.cinemas.find(c => c.date)?.date || '';
  $('meta').textContent = `${date || 'Jadwal'} · diperbarui ${upd} WIB${city.isToday ? '' : ' · data bukan hari ini'}`;
  const dateSel = $('date'), keepDate = dateSel.value;
  dateSel.replaceChildren(new Option(`Hari ini · ${dateLabel(todayJkt())}`, ''));
  [...new Set((presale?.films || []).flatMap(f => f.dates.map(d => d.date)))].filter(d => d > todayJkt()).sort()
    .forEach(d => dateSel.add(new Option(`${dateLabel(d)} · pre-sale`, d)));
  dateSel.value = [...dateSel.options].some(o => o.value === keepDate) ? keepDate : '';
  fillSelect($('chain'), city.cinemas.map(c => c.chain), 'Semua jaringan');
  const allShows = [...city.cinemas.flatMap(c => (c.movies || []).flatMap(m => m.shows)),
    ...(presale?.films || []).flatMap(f => f.dates.flatMap(d => d.cinemas.flatMap(c => c.shows)))];
  fillSelect($('kind'), allShows.flatMap(s => [kindOf(s.format), ...featuresOf(s.format)]), 'Semua format');
  const cinSel = $('cinema');
  cinSel.replaceChildren(new Option('Semua bioskop', ''));
  [...city.cinemas].sort((a, b) => a.name.localeCompare(b.name)).forEach(c => cinSel.add(new Option(c.name, c.id)));
  limit = 30;
  render();
}

function setMode(m) {
  mode = m; limit = 30;
  $('m-cinema').classList.toggle('on', m === 'cinema');
  $('m-movie').classList.toggle('on', m === 'movie');
  $('m-presale').classList.toggle('on', m === 'presale');
  render();
}

fetch('data/index.json', { cache: 'no-store' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => {
    index = d;
    const sel = $('city');
    d.cities.forEach(c => sel.add(new Option(`${c.name} (${c.cinemas})`, c.slug)));
    const saved = store.get('city');
    sel.value = d.cities.some(c => c.slug === saved) ? saved : (d.cities.find(c => c.slug === 'jakarta') || d.cities[0]).slug;
    sel.onchange = () => loadCity(sel.value);
    $('time').addEventListener('input', () => { $('customTime').hidden = $('time').value !== 'custom'; });
    $('date').addEventListener('input', () => { presaleDate = {}; });
    ['chain', 'kind', 'cinema', 'q', 'hidePast', 'date', 'time', 'tFrom', 'tTo'].forEach(id => $(id).addEventListener('input', () => { limit = 30; render(); }));
    $('m-cinema').onclick = () => setMode('cinema');
    $('m-movie').onclick = () => setMode('movie');
    $('m-presale').onclick = () => setMode('presale');
    return loadCity(sel.value);
  })
  .catch(() => { $('meta').textContent = 'Belum ada data. Jalankan workflow "Scrape cinema schedules" dulu.'; });
