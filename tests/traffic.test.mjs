import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { GAME_DATA_PATH } from '../worker/game.mjs';
import { recordTraffic, pruneTraffic, scheduleTraffic, trafficReport } from '../worker/traffic.mjs';

const production = 'https://nselivanov.pages.dev';
const now = Date.UTC(2026, 11, 22, 12);
const day = 86400000;

function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0002_traffic.sql', import.meta.url), 'utf8'));
  const db = {
    prepare: text => ({ bind: (...args) => {
      const stmt = sql.prepare(text);
      return { run: () => stmt.run(...args), all: () => stmt.all(...args).map(row => ({ ...row })) };
    }}),
    batch: queries => queries.map(stmt => ({ results: stmt.all() })),
  };
  return { db, sql };
}

function request(path, headers, origin = production, method = 'GET') {
  return new Request(new URL(path, origin), { method, headers });
}

function response(status = 200) {
  return new Response(null, { status });
}

test('stores only daily totals with known destination and coarse referrer labels', async () => {
  const { db, sql } = database();
  const pdfPath = '/assets/Nikolai-Selivanov-CV.pdf';
  const requests = [
    [request('/projects/?person=private', {
      Referer: `${production}/experience/index.html?auth=private#section`,
      'User-Agent': 'private user agent', 'CF-Connecting-IP': '192.0.2.1', Cookie: 'id=private',
    }), response()],
    [request('/projects/index.html', { Referer: `${production}/experience/` }), response(304)],
    [request('/', { Referer: 'https://www.linkedin.com/in/private?auth=private' }), response()],
    [request('/experience/', { Referer: 'https://kekchpek.github.io/online-cv/projects/?private=yes' }), response()],
    [request('/games/smith-clicker/', { Referer: 'https://online-cv.kekchpekk.workers.dev/' }), response()],
    [request(GAME_DATA_PATH, { Referer: `${production}/games/smith-clicker/` }), response()],
    [request(pdfPath, { Referer: 'https://linkedin.com.example.org/private' }), response(206)],
    [request('/open-source/'), response()],
  ];
  await Promise.all(requests.map(([req, res]) => recordTraffic(db, req, res, now)));

  const report = await trafficReport(db, 1, now);
  assert.equal(report.total, 8);
  assert.deepEqual(report.daily, [{ day: '2026-12-22', count: 8 }]);
  assert.deepEqual(report.resources, [
    { name: 'Pet Projects', count: 2 }, { name: 'CV PDF', count: 1 }, { name: 'Experience', count: 1 },
    { name: 'Home', count: 1 }, { name: 'Open source', count: 1 }, { name: 'Smith Clicker', count: 1 },
    { name: 'Smith Clicker game data', count: 1 },
  ]);
  assert.deepEqual(report.transitions, [
    { from: 'Experience', to: 'Pet Projects', count: 2 },
    { from: 'Direct / unknown', to: 'Open source', count: 1 },
    { from: 'LinkedIn', to: 'Home', count: 1 },
    { from: 'Other sites', to: 'CV PDF', count: 1 },
    { from: 'Pet Projects', to: 'Experience', count: 1 },
    { from: 'Site / unknown page', to: 'Smith Clicker', count: 1 },
    { from: 'Smith Clicker', to: 'Smith Clicker game data', count: 1 },
  ]);
  const rows = sql.prepare('SELECT * FROM traffic_daily').all();
  assert.equal(rows.length, 7);
  assert.deepEqual(Object.keys(rows[0]), ['day', 'resource', 'source', 'count']);
  assert.ok(rows.every(row => row.day === Math.floor(now / day)));
  assert.doesNotMatch(JSON.stringify(rows), /https?:|private|192\.0\.2\.1|linkedin\.com/i);
});

test('ignores requests outside the public resources, speculative traffic and privacy signals', async () => {
  const { db } = database();
  const ignored = [
    [request('/stats/'), response()], [request('/api/event'), response()],
    [request('/assets/site.css'), response()], [request(`${production}//index.html`), response()],
    [request('/projects'), response(301)], [request('/experience/'), response(404)],
    [request('/experience/', {}, production, 'HEAD'), response()],
    [request('/', { 'Sec-Purpose': 'prefetch;prerender' }), response()],
    [request('/', { Purpose: 'prefetch' }), response()], [request('/', { 'X-Moz': 'prefetch' }), response()],
    [request('/', { 'Sec-GPC': '1' }), response()], [request('/', { DNT: '1' }), response()],
    [request('/', {}, 'https://preview.nselivanov.pages.dev'), response()],
    [request('/', {}, 'https://not-the-site.example'), response()],
  ];
  for (const [req, res] of ignored) await recordTraffic(db, req, res, now);
  assert.deepEqual(await trafficReport(db, 90, now), { total: 0, resources: [], transitions: [], daily: [] });

  await recordTraffic(db, request('/', { Referer: 'http://127.0.0.1:8787/projects/' }, 'http://127.0.0.1:8787'), response(), now);
  await recordTraffic(db, request('/', {}, 'https://online-cv.kekchpekk.workers.dev'), response(), now);
  assert.deepEqual((await trafficReport(db, 1, now)).transitions, [
    { from: 'Direct / unknown', to: 'Home', count: 1 }, { from: 'Pet Projects', to: 'Home', count: 1 },
  ]);
});

test('uses UTC date boundaries and retains the most recent 90 days', async () => {
  const { db, sql } = database();
  const today = Date.UTC(2026, 11, 22);
  for (const time of [today - 90 * day, today - 89 * day, today - 1, today, today + day]) {
    await recordTraffic(db, request('/'), response(), time);
  }
  assert.equal((await trafficReport(db, 1, now)).total, 1);
  const week = await trafficReport(db, 7, now);
  assert.equal(week.total, 2);
  assert.deepEqual(week.daily, [{ day: '2026-12-21', count: 1 }, { day: '2026-12-22', count: 1 }]);
  assert.equal((await trafficReport(db, 90, now)).total, 3);
  await pruneTraffic(db, now);
  assert.equal(sql.prepare('SELECT count(*) AS rows FROM traffic_daily').get().rows, 4);
  assert.equal((await trafficReport(db, 100, now)).total, 3);
});

test('a failed background write resolves without exposing request or error details', async t => {
  const warning = t.mock.method(console, 'warn', () => {});
  const ctx = { waitUntil(task) { this.task = task; } };
  const unavailable = { prepare() { throw new Error('D1 details'); } };
  scheduleTraffic(ctx, unavailable, request('/?private=yes'), response());
  await ctx.task;
  assert.deepEqual(warning.mock.calls.map(call => call.arguments), [['Could not update daily traffic counters.']]);
});
