import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repoStars } from '../worker/stars.mjs';

test('one cached request serves all project links, including zero stars', async t => {
  const page = readFileSync(new URL('../projects/index.html', import.meta.url), 'utf8');
  const links = [...page.matchAll(/href="https:\/\/github.com\/kekchpek\/([^"/]+)"[^>]*>[^\n]*?class="repo-stars"[^>]*>(\d+)<\/span>/g)];
  const names = new Set(links.map(([, name]) => name));
  assert.deepEqual(names, new Set(['UnityMVVM', 'DragonData']));
  assert.equal(links.length, names.size);

  const items = [...names].map((name, i) => ({ name, stargazers_count: i }));
  const counts = Object.fromEntries(items.map(r => [r.name, r.stargazers_count]));
  const saved = new Map();
  globalThis.caches = { default: {
    match: key => saved.get(key)?.clone(),
    put: (key, response) => saved.set(key, response)
  } };
  t.after(() => { delete globalThis.caches; });
  const github = t.mock.method(globalThis, 'fetch', async () =>
    Response.json([...items, { name: 'AsyncReactAwait', stargazers_count: 77 }]));
  const url = 'https://nselivanov.pages.dev/api/stars';
  for (const path of [url, url + '?test=1']) {
    const response = await repoStars(new Request(path));
    assert.deepEqual(await response.json(), counts);
    assert.match(response.headers.get('Cache-Control'), /max-age=21600/);
  }
  assert.equal(github.mock.callCount(), 1);
  saved.clear();
  github.mock.mockImplementation(async () => new Response(null, { status: 403 }));
  const unavailable = await repoStars(new Request(url));
  assert.deepEqual(await unavailable.json(), {});
  assert.match(unavailable.headers.get('Cache-Control'), /max-age=300/);
});
