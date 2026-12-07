# Movie Schedule

A daily scraper for Indonesian cinema schedules, plus a simple page to browse them on your phone.

- **CGV:** opens each cinema page in `scraper/config.js` and reads the schedule from the rendered page.
- **Cinema XXI:** discovery mode for now. It saves the pages, links and JSON responses into `data/raw/xxi/` so we can find the real schedule source.

## How it runs

1. A GitHub Action (`.github/workflows/scrape.yml`) runs every day at about 08:07 WIB. You can also start it by hand from **Actions → Scrape cinema schedules → Run workflow**.
2. It writes `data/schedule.json`, and saves page text, a screenshot and every JSON response for each site into `data/raw/`.
3. `index.html` reads `data/schedule.json`. Turn on GitHub Pages (Settings → Pages → Deploy from branch → `main` / root) to open it on your phone.

## Run locally

```bash
npm install
npx playwright install chromium
npm run scrape
```

## Adding cinemas

Add entries to `CGV_CINEMAS` in `scraper/config.js`. Each cinema's id and slug come from the links on https://www.cgv.id/cinemas.

## Notes

- The current CGV parser reads the page text and guesses the layout. Once `data/raw/cgv/*/responses.json` shows the real schedule API, switch to reading that JSON directly so the results are exact.
- Keep it to one run a day and for personal use only. The sites have no public API and their terms restrict reuse of their content.
