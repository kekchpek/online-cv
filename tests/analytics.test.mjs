import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { validEvent, saveEvent, report, prune } from '../worker/analytics.mjs';
import labels from '../worker/labels.json' with { type: 'json' };

// Run the same queries as D1 against a fresh SQLite database.
function database() {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../migrations/0001_stats.sql', import.meta.url), 'utf8'));
  return {
    prepare: text => ({ bind: (...args) => {
      const stmt = sql.prepare(text);
      return { run: () => stmt.run(...args), all: () => stmt.all(...args) };
    }}),
    batch: queries => queries.map(stmt => ({ results: stmt.all() }))
  };
}

function event() {
  return { sid: crypto.randomUUID(), vid: crypto.randomUUID(), page: 'Home', type: 'view',
    source: 'linkedin.com', campaign: 'portfolio', device: 'Desktop', seconds: 0 };
}

test('reject unrecognized link labels, free text, URLs, and malformed events', () => {
  const e = event();
  assert.ok(validEvent(e));
  for (const changes of [{ page: 'private' }, { type: 'click', label: 'https://other.invalid' },
    { source: 'foo@example.org' }, { campaign: 'with space' }, { seconds: -1 }, { sid: null }]) {
    assert.equal(validEvent({ ...e, ...changes }), false);
  }
  for (const path of ['index.html', 'projects/index.html', 'experience/index.html', 'games/smith-clicker/index.html']) {
    const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    assert.match(html, /assets\/analytics\.js/);
    for (const [, label] of html.matchAll(/data-event="([^"]+)"/g)) {
      assert.ok(labels.includes(label.replaceAll('&amp;', '&')), label);
    }
  }
});

test('out-of-order beacons, a second page, an older visit and data retention', async () => {
  const db = database();
  const e = event();
  const now = Date.now();
  const day = 86400000;
  await saveEvent(db, event(), 'IT', now - 95 * day);
  await saveEvent(db, event(), 'NL', now - 10 * day);
  await saveEvent(db, { ...e, type: 'click', label: 'Download CV', seconds: 10 }, 'CY', now - 1);
  await saveEvent(db, e, 'CY', now);
  await saveEvent(db, { ...e, type: 'time', seconds: 6 }, 'CY', now);
  await saveEvent(db, { ...e, vid: crypto.randomUUID(), page: 'Experience', seconds: 16 }, 'CY', now);
  const r = await report(db, 7, now);
  assert.deepEqual([r.visits, r.views, r.seconds, r.clicks, r.downloads], [1, 2, 26, 1, 1]);
  assert.equal(r.recent[0].pages[0].links[0], 'Download CV');
  assert.equal(r.recent[0].pages[1].name, 'Experience');
  assert.equal(r.sources[0].count, 1);
  assert.ok(!JSON.stringify(r).includes(e.sid));
  assert.equal((await report(db, 30, now)).visits, 2);
  await prune(db);
  assert.equal((await report(db, 120, now)).visits, 2);
});
