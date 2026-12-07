# Movie Schedule

Today's schedules for every cinema in Indonesia (XXI, CGV, Cinépolis, NSC, Platinum, FLIX and smaller chains), collected daily from [jadwalnonton.com](https://jadwalnonton.com), with a phone-friendly page to browse them.

## How it works

- `scraper/index.js` reads the city list, each city's cinema list, and each cinema's page for today. Every movie comes with its format (Reguler, IMAX, 4DX, ScreenX, Premiere, Gold Class…), ticket price and showtimes.
- Results go to `data/index.json` (the city list) and `data/cities/<city>.json` (one file per city).
- `.github/workflows/scrape.yml` runs it every day at about 09:07 WIB and commits the new data. A full run covers about 144 cities and 530 cinemas in roughly 10 minutes.
- `index.html` is the viewer. Pick a city, filter by chain, format or cinema, search a movie, and switch between **Per bioskop** (by cinema) and **Per film** (by movie). Showtimes that have already passed are hidden or greyed out.

## Pre-sale

Movies on jadwalnonton's **Coming Soon** list that already sell tickets are collected into `data/presale/<city>.json` (the first 7 sale dates per movie, set by `PRESALE_MAX_DATES` in `scraper/config.js`). The **Pre-sale** tab on the page shows each movie with a date picker. Turning on pre-sale adds roughly 20 minutes to a full run. Set `PRESALE = false` to switch it off.

Some cinemas, Cinépolis for example, put **Infinity Vision**, **Atmos** or **HF** (high frame rate) inside the format name. The page shows these as badges and lets you filter by them.

## Setup

1. Turn on GitHub Pages: **Settings → Pages → Deploy from a branch → `main` / root**.
2. Run it once by hand: **Actions → Scrape cinema schedules → Run workflow**. Leave "cities" empty for all of Indonesia, or enter e.g. `jakarta,depok` for a quick test.

## Dolby Atmos, Infinity Vision and other tags

jadwalnonton does not show Dolby Atmos or Infinity Vision. Add them by hand in `data/tags.json`, using the cinema id (the `.html` file name in its jadwalnonton URL):

```json
"cinemas": {
  "epicentrum-xxi-jakarta": ["Dolby Atmos"],
  "cgv-grand-indonesia-jakarta-2": ["Infinity Vision"]
}
```

The tag shows up on that cinema in the viewer after the next run.

## Run locally

```bash
npm install
CITIES=jakarta npm run scrape   # one city
npm run scrape                  # all cities (~10 min)
python3 -m http.server          # then open http://localhost:8000
```

## Security

- GitHub Actions are pinned to exact commit IDs. Dependabot (`.github/dependabot.yml`) opens a pull request when npm packages or Actions get updates.
- The scraper only connects to `https://jadwalnonton.com`, checks every redirect, accepts only HTML, and refuses pages over 3 MB.
- `index.html` has a Content Security Policy: it can only load its own script (`app.js`) and data files. All scraped text is shown as plain text, never as HTML.
- No secrets are stored in the repo. The workflow uses only the built-in `GITHUB_TOKEN`.

## Notes

- The data is only as good as jadwalnonton's daily update. Always check the cinema's own app before buying a ticket.
- jadwalnonton's robots.txt allows crawlers. The scraper still keeps the load low: 2 requests at a time with a pause after each, once a day. Keep it for personal use.
- If a run starts returning empty schedules, the site's layout probably changed. Look at a cinema page and update the selectors in `parseCinema()`.


