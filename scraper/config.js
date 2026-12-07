// Cinemas to scrape. Start small: add more once the output looks right.
// CGV ids come from https://www.cgv.id/cinemas (link pattern /schedule/cinema/{id}?name={slug}).
export const CGV_CINEMAS = [
  { id: '002', slug: 'grand-indonesia', name: 'CGV Grand Indonesia', city: 'Jakarta' },
  { id: '006', slug: 'central-park', name: 'CGV Central Park', city: 'Jakarta' },
  { id: '020', slug: 'slipi-jaya', name: 'CGV Slipi Jaya', city: 'Jakarta' },
];

// Cinema XXI: schedule URLs are not known yet. The first run opens these pages in
// discovery mode and saves every JSON response + link it sees into data/raw/xxi/,
// so we can find the real schedule endpoint and then add proper entries here.
export const XXI_DISCOVERY_URLS = [
  'https://21cineplex.com/',
  'https://21cineplex.com/theaters',
];

// Polite scraping: wait between pages, one run per day.
export const DELAY_MS = 3000;
export const PAGE_TIMEOUT_MS = 45000;
