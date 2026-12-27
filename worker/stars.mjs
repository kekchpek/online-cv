const projects = new Set([
  'UnityMVVM', 'DragonData', 'AsyncReactAwait', 'WaterSurface',
  'global-game-jam-2026', 'GlobalGameJam2025', 'LaughGame'
]);

export async function repoStars(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405, headers: { Allow: 'GET' } });

  // One fixed cache key per site, even when a visitor adds query parameters.
  const key = new URL('/api/stars', request.url).href;
  const cache = caches.default;
  const cached = await cache.match(key);
  if (cached) return cached;

  const counts = {};
  try {
    const response = await fetch('https://api.github.com/users/kekchpek/repos?per_page=100', {
      headers: { 'User-Agent': 'Nikolai-Selivanov-Portfolio', Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(5000)
    });
    if (response.ok) {
      for (const { name, stargazers_count: stars } of await response.json()) {
        if (projects.has(name) && Number.isSafeInteger(stars) && stars >= 0) counts[name] = stars;
      }
    }
  } catch {
    // The page can use its embedded counts while GitHub is unavailable.
  }
  const ttl = Object.keys(counts).length === projects.size ? 21600 : 300;
  const result = Response.json(counts, { headers: {
    'Access-Control-Allow-Origin': 'https://kekchpek.github.io',
    'Cache-Control': `public, max-age=${ttl}`
  } });
  await cache.put(key, result.clone());
  return result;
}
