import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serveGame, GAME_DATA_PATH, gamePartPath } from '../worker/game.mjs';

test('Unity receives original gzipped bytes in order, even across chunks', async () => {
  const url = new URL(GAME_DATA_PATH, 'https://localhost/');
  const data = new Map([[gamePartPath(0), [31, 139, 8]], [gamePartPath(1), [4, 5]]]);
  const env = {
    ASSETS: { fetch(request) {
      const path = new URL(request.url).pathname;
      if (path.endsWith('/manifest.json')) return Response.json({ size: 5, count: 2, etag: '"build"' });
      return new Response(new Uint8Array(data.get(path)));
    } }
  };
  const get = await serveGame(new Request(url), env);
  assert.equal(get.headers.get('Content-Encoding'), null);
  assert.equal(get.headers.get('Content-Length'), '5');
  assert.deepEqual([...new Uint8Array(await get.arrayBuffer())], [31, 139, 8, 4, 5]);
  const cached = await serveGame(new Request(url, { headers: { 'If-None-Match': '"build"' } }), env);
  assert.equal(cached.status, 304);
  assert.equal(await serveGame(new Request('https://localhost/'), env), null);
});
