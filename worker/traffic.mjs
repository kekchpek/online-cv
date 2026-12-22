import { GAME_DATA_PATH } from './game.mjs';

const millisecondsPerDay = 86400000;
const retentionDays = 90;
const countedStatuses = new Set([200, 206, 304]);
const legacyPath = '/online-cv';
const legacyOrigin = 'https://kekchpek.github.io';
const siteOrigins = new Set(['https://nselivanov.pages.dev', 'https://online-cv.kekchpekk.workers.dev']);
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
const pages = new Map([
  ['', 'Home'],
  ['/experience', 'Experience'],
  ['/projects', 'Pet Projects'],
  ['/open-source', 'Open source'],
  ['/games/smith-clicker', 'Smith Clicker'],
]);
const files = new Map([
  ['/assets/Nikolai-Selivanov-CV.pdf', 'CV PDF'],
  [GAME_DATA_PATH, 'Smith Clicker game data'],
]);
const referrerSites = new Map([
  ['linkedin.com', 'LinkedIn'], ['lnkd.in', 'LinkedIn'], ['github.com', 'GitHub'],
  ['google.com', 'Google'], ['bing.com', 'Bing'], ['duckduckgo.com', 'DuckDuckGo'],
  ['t.me', 'Telegram'], ['telegram.org', 'Telegram'], ['itch.io', 'itch.io'],
  ['steampowered.com', 'Steam'], ['x.com', 'X'], ['t.co', 'X'], ['reddit.com', 'Reddit'],
  ['facebook.com', 'Facebook'],
]);

function normalizedPage(path) {
  return pages.get(path.replace(/(?:\/index\.html|\/)$/, ''));
}

function trafficSource(value, origin) {
  const direct = 'Direct / unknown';
  if (!value) return direct;

  let referrer;
  try { referrer = new URL(value); } catch { return direct; }
  if (!['https:', 'http:'].includes(referrer.protocol)) return direct;
  const { pathname, hostname } = referrer;
  if (referrer.origin === legacyOrigin && (pathname === legacyPath || pathname.startsWith(legacyPath + '/'))) {
    return normalizedPage(pathname.slice(legacyPath.length)) || 'Site / unknown page';
  }
  if (referrer.origin === origin) return normalizedPage(pathname) || 'Site / unknown page';
  // Browsers typically send only the origin across origins. Avoid inferring a page from it.
  if (siteOrigins.has(referrer.origin)) {
    return (pathname !== '/' && normalizedPage(pathname)) || 'Site / unknown page';
  }
  for (const [domain, label] of referrerSites) {
    if (hostname === domain || hostname.endsWith('.' + domain)) return label;
  }
  return 'Other sites';
}

function dayOf(now) {
  return Math.floor(now / millisecondsPerDay);
}

export async function recordTraffic(db, request, response, now = Date.now()) {
  if (request.method !== 'GET' || !countedStatuses.has(response.status)) return;
  const { origin, hostname, pathname } = new URL(request.url);
  if (!siteOrigins.has(origin) && !localHosts.has(hostname)) return;
  const resource = files.get(pathname) || normalizedPage(pathname);
  if (!resource) return;

  const { headers } = request;
  if (headers.get('Sec-GPC') === '1' || /^(1|yes)$/i.test(headers.get('DNT'))) return;
  const speculative = /\b(prefetch|prerender)\b/i;
  if (['Sec-Purpose', 'Purpose', 'X-Moz'].some(name => speculative.test(headers.get(name)))) return;

  const source = trafficSource(headers.get('Referer'), origin);
  await db.prepare(`
    INSERT INTO traffic_daily (day, resource, source, count) VALUES (?, ?, ?, 1)
    ON CONFLICT(day, resource, source) DO UPDATE SET count = count + 1
  `).bind(dayOf(now), resource, source).run();
}

export function scheduleTraffic(ctx, db, request, response) {
  ctx.waitUntil(recordTraffic(db, request, response).catch(() => {
    console.warn('Could not update daily traffic counters.');
  }));
}

export async function trafficReport(db, days, now = Date.now()) {
  const end = dayOf(now);
  const start = end - days + 1;
  const query = sql => db.prepare(sql).bind(start, end);
  const [resources, transitions, daily] = await db.batch([
    query(`SELECT resource AS name, sum(count) AS count FROM traffic_daily
      WHERE day BETWEEN ? AND ? GROUP BY resource ORDER BY count DESC, name`),
    query(`SELECT source AS "from", resource AS "to", sum(count) AS count FROM traffic_daily
      WHERE day BETWEEN ? AND ? GROUP BY source, resource ORDER BY count DESC, source, resource`),
    query(`SELECT date(day * 86400, 'unixepoch') AS day, sum(count) AS count FROM traffic_daily
      WHERE day BETWEEN ? AND ? GROUP BY traffic_daily.day ORDER BY traffic_daily.day`),
  ]);
  return {
    total: resources.results.reduce((sum, row) => sum + row.count, 0),
    resources: resources.results,
    transitions: transitions.results,
    daily: daily.results,
  };
}

export async function pruneTraffic(db, now = Date.now()) {
  await db.prepare('DELETE FROM traffic_daily WHERE day < ?').bind(dayOf(now) - retentionDays + 1).run();
}
