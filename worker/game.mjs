export const GAME_DATA_PATH = '/games/smith-clicker/Build/Web.data.unityweb';
export const GAME_PARTS_PATH = '/_unity/smith-clicker';

export function gamePartPath(index) {
  return `${GAME_PARTS_PATH}/part-${index}.bin`;
}

function fetchAsset(assets, requestUrl, path) {
  const url = new URL(path, requestUrl);
  return assets.fetch(new Request(url, { headers: { 'Accept-Encoding': 'identity' } }));
}

async function writeParts(stream, assets, requestUrl, firstPart, count) {
  try {
    for (let index = 0; index < count; index += 1) {
      const part = index === 0 ? firstPart : await fetchAsset(assets, requestUrl, gamePartPath(index));
      if (!part.ok || !part.body) throw new Error(`Missing Unity data part ${index}`);
      await part.body.pipeTo(stream.writable, { preventClose: true });
    }
    await stream.writable.close();
  } catch (error) {
    await stream.writable.abort(error).catch(() => {});
  }
}

export async function serveGame(request, env) {
  if (new URL(request.url).pathname !== GAME_DATA_PATH) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }

  const manifest = await fetchAsset(env.ASSETS, request.url, `${GAME_PARTS_PATH}/manifest.json`);
  if (manifest.status === 404) return null;
  if (!manifest.ok) return new Response('Unity data is unavailable', { status: 502 });

  const { size, count, etag } = await manifest.json();
  const headers = new Headers({
    'Cache-Control': 'public, max-age=0, must-revalidate, no-transform',
    'Content-Type': 'application/octet-stream',
    ETag: etag,
  });

  const validators = request.headers.get('If-None-Match')?.split(',') ?? [];
  if (validators.some((tag) => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === etag)) {
    return new Response(null, { status: 304, headers });
  }

  headers.set('Content-Length', String(size));
  if (request.method === 'HEAD') return new Response(null, { headers });

  const firstPart = await fetchAsset(env.ASSETS, request.url, gamePartPath(0));
  if (!firstPart.ok || !firstPart.body) return new Response('Unity data is unavailable', { status: 502 });

  // Unity's loader handles decompression itself. Send the original gzip bytes
  // as octet-stream without Content-Encoding so they reach the loader intact.
  const stream = typeof FixedLengthStream === 'undefined'
    ? new TransformStream()
    : new FixedLengthStream(size);
  void writeParts(stream, env.ASSETS, request.url, firstPart, count);
  return new Response(stream.readable, { headers });
}
