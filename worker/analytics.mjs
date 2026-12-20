import labels from './labels.json' with { type: 'json' };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pages = ['Home', 'Experience', 'Pet Projects', 'Smith Clicker'];
const domains = new Set(['linkedin.com', 'lnkd.in', 'github.com', 'google.com', 'bing.com',
  'duckduckgo.com', 't.me', 'telegram.org', 'itch.io', 'steampowered.com', 'x.com', 't.co',
  'reddit.com', 'facebook.com']);
const slug = v => typeof v === 'string' && /^[a-z][a-z0-9_-]{0,39}$/i.test(v) && !/\d{7}/.test(v);

export function validEvent(e) {
  return e != null && typeof e.sid === 'string' && uuid.test(e.sid)
    && typeof e.vid === 'string' && uuid.test(e.vid)
    && pages.includes(e.page) && ['Mobile','Desktop','Tablet'].includes(e.device)
    && ['view','time','click'].includes(e.type) && (e.type !== 'click' || labels.includes(e.label))
    && (e.campaign === '' || slug(e.campaign)) && (domains.has(e.source) || slug(e.source))
    && Number.isSafeInteger(e.seconds) && e.seconds >= 0;
}

// A click may arrive before its view beacon. All three messages use the same
// upsert. A delayed heartbeat must never shorten an existing measurement.
export async function saveEvent(db, e, country, now = Date.now()) {
  const action = e.type === 'click' ? e.label : null;
  await db.prepare(`
    INSERT INTO pageviews (vid,sid,at,page,seconds,source,campaign,country,device,actions)
    VALUES (?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(vid) DO UPDATE SET
      seconds = max(seconds, excluded.seconds),
      actions = CASE WHEN ? IS NOT NULL AND json_array_length(actions) < 100
        THEN json_insert(actions, '$[#]', ?) ELSE actions END
    WHERE pageviews.sid = excluded.sid AND pageviews.page = excluded.page
  `).bind(e.vid, e.sid, now, e.page, Math.min(e.seconds, 86400), e.source, e.campaign,
    /^[A-Z]{2}$/.test(country) ? country : 'XX', e.device,
    JSON.stringify(action ? [action] : []), action, action).run();
}

const day = 86400000;
export async function report(db, days, now = Date.now()) {
  const start = (Math.floor(now / day) - days + 1) * day;
  const query = sql => db.prepare(sql).bind(start);
  // Group on the server so that report size is independent of traffic.
  const rankings = ['source', 'campaign', 'country', 'device'].map(field => query(`
    SELECT ${field} name, count(*) count FROM (
      SELECT ${field}, min(at) FROM pageviews WHERE at >= ? GROUP BY sid
    ) WHERE ${field} <> '' GROUP BY name ORDER BY count DESC, name LIMIT 50`));
  const results = await db.batch([
    query(`SELECT count(DISTINCT sid) visits, count(*) views, coalesce(sum(seconds),0) seconds
      FROM pageviews WHERE at >= ?`),
    query(`SELECT date(at / 1000, 'unixepoch') date, count(DISTINCT sid) visits, count(*) views
      FROM pageviews WHERE at >= ? GROUP BY date ORDER BY date`),
    query(`SELECT page name, count(*) views, sum(seconds) seconds FROM pageviews
      WHERE at >= ? GROUP BY page ORDER BY views DESC, name`),
    query(`SELECT a.value name, count(*) count FROM pageviews p, json_each(p.actions) a
      WHERE p.at >= ? GROUP BY a.value ORDER BY count DESC, name`),
    ...rankings,
    query(`WITH latest AS (
      SELECT sid, max(at) last_at FROM pageviews WHERE at >= ?1
      GROUP BY sid ORDER BY last_at DESC LIMIT 20
    ), ranked AS (
      SELECT p.*, latest.last_at, row_number() OVER (PARTITION BY p.sid ORDER BY p.at, p.rowid) AS seq
      FROM latest JOIN pageviews p USING(sid) WHERE p.at >= ?1
    )
    SELECT sid, at, source, campaign, country, device, page, seconds, actions
    FROM ranked WHERE seq <= 50 ORDER BY last_at DESC, sid, seq`)
  ]);
  const [totals, daily, pageRows, links, sources, campaigns, countries, devices, rows] = results.map(r => r.results);
  const recent = new Map();
  for (const { sid, at, source, campaign, country, device, page, seconds, actions } of rows) {
    if (!recent.has(sid)) recent.set(sid, {
      at: new Date(at).toISOString(), source, campaign, country, device, seconds: 0, pages: []
    });
    const visit = recent.get(sid);
    visit.seconds += seconds;
    visit.pages.push({ name: page, seconds, links: JSON.parse(actions) });
  }
  const buttons = links.filter(l => l.name !== 'Smith Clicker ready');
  return {
    days, ...totals[0], daily, pages: pageRows, sources, countries, devices, campaigns,
    downloads: links.find(l => l.name === 'Download CV')?.count ?? 0,
    plays: links.find(l => l.name === 'Smith Clicker ready')?.count ?? 0,
    clicks: buttons.reduce((sum, l) => sum + l.count, 0), links: buttons, recent: [...recent.values()]
  };
}

export async function prune(db) {
  const now = Date.now();
  await db.batch([
    db.prepare('DELETE FROM pageviews WHERE at < ?').bind(now - 90 * day),
    db.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now)
  ]);
}
