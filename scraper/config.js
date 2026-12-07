// Source: jadwalnonton.com, which collects daily schedules from every chain.
// Its robots.txt allows all crawlers; we still keep the load low.
export const BASE = 'https://jadwalnonton.com';

// Which cities to scrape, as jadwalnonton slugs (the part after /bioskop/di-).
// Empty array = every city in Indonesia.
// You can also override this for one run: CITIES=jakarta,bekasi npm run scrape
export const CITIES = [];

// Politeness: at most this many requests at once, with a pause after each.
export const CONCURRENCY = 2;
export const DELAY_MS = 800;
export const RETRIES = 2;

// Also collect pre-sale schedules for Coming Soon movies (adds a few hundred requests).
export const PRESALE = true;
// Only the first N sale dates per movie per city (opening week is what matters most).
export const PRESALE_MAX_DATES = 7;

export const USER_AGENT =
  'Mozilla/5.0 (compatible; movie-schedule/0.2; personal schedule viewer; +https://github.com/abyanardiatama/movie-schedule)';

// Chain icon class on jadwalnonton -> display name.
export const CHAINS = {
  xxi: 'XXI',
  cgv: 'CGV',
  cinemaxx: 'Cinépolis',
  cinepolis: 'Cinépolis',
  flix: 'FLIX',
  platinum: 'Platinum',
  nsc: 'NSC',
  none: 'Lainnya',
};
