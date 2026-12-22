import { validEvent, saveEvent, report, prune } from './analytics.mjs';
import { serveGame } from './game.mjs';
import { repoStars } from './stars.mjs';
import { pruneTraffic, scheduleTraffic, trafficReport } from './traffic.mjs';

const cookieName = '__Host-cvstats';
const maxAge = 30 * 86400;
const encoder = new TextEncoder();
const hash = value => crypto.subtle.digest('SHA-256', encoder.encode(value));
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('');

function reply(status, headers = {}, body = null) {
  return new Response(body, {
    status,
    headers: {
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex', ...headers
    }
  });
}

function cookie(value, ttl) {
  return { 'Set-Cookie': `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${ttl}` };
}

async function bodyOf(request, form = false) {
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > 2048) return null;
  try {
    if (form) return { key: new URLSearchParams(await request.text()).get('key') };
    return await request.json();
  } catch {
    return null;
  }
}

async function login(request, env, form) {
  const body = await bodyOf(request, form);
  if (typeof body?.key !== 'string' || !crypto.subtle.timingSafeEqual(
    await hash(body.key), await hash(env.STATS_KEY)
  )) return reply(401);

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const digest = hex(await hash(env.STATS_KEY + ':' + token));
  await env.DB.prepare('INSERT INTO sessions (digest, expires) VALUES (?, ?)')
    .bind(digest, Date.now() + maxAge * 1000).run();
  // The local owner shortcut submits a regular HTML form without putting
  // credentials in a URL. The dashboard itself signs in using JSON.
  return form ? reply(303, { ...cookie(token, maxAge), Location: '/stats/' })
    : reply(204, cookie(token, maxAge));
}

async function api(request, env, url) {
  const origin = request.headers.get('Origin');
  const same = origin === url.origin;
  const post = request.method === 'POST';
  // This key is used only by the edge rate limiter. No address goes into D1.
  const key = request.headers.get('CF-Connecting-IP') || 'local';
  if (url.pathname === '/api/event') {
    if (!same && origin !== 'https://kekchpek.github.io') return reply(403);
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    if (!post) return reply(405);
    if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1') return reply(204, cors);
    if (!(await env.INGEST.limit({ key })).success) return reply(429, cors);
    const event = await bodyOf(request);
    if (!validEvent(event)) return reply(400, cors);
    await saveEvent(env.DB, event, request.cf?.country);
    return reply(204, cors);
  }

  if (!env.STATS_KEY || env.STATS_KEY.length < 32) return reply(503);
  if (url.pathname === '/api/login' && post) {
    const form = request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded');
    if (!same && !(form && origin === 'null')) return reply(403);
    if (!(await env.SIGN_IN.limit({ key })).success) return reply(429);
    return login(request, env, form);
  }
  if (origin && !same) return reply(403);
  const token = request.headers.get('Cookie')?.split(/;\s*/)
    .find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  const digest = token && /^[a-f0-9]{64}$/.test(token)
    ? hex(await hash(env.STATS_KEY + ':' + token)) : null;
  if (url.pathname === '/api/logout' && post && same) {
    if (digest) await env.DB.prepare('DELETE FROM sessions WHERE digest = ?').bind(digest).run();
    return reply(204, cookie('', 0));
  }
  if (url.pathname !== '/api/report' || request.method !== 'GET') return reply(404);
  if (!digest || !await env.DB.prepare('SELECT 1 FROM sessions WHERE digest = ? AND expires > ?')
    .bind(digest, Date.now()).first()) return reply(401);
  const days = Number(url.searchParams.get('days') || 7);
  if (![1, 7, 30, 90].includes(days)) return reply(400);
  const [data, traffic] = await Promise.all([
    report(env.DB, days),
    trafficReport(env.DB, days).catch(() => {
      console.error('Could not read the traffic counters');
      return null;
    })
  ]);
  return reply(200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify({ ...data, traffic }));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/stars') return repoStars(request);
    if (url.pathname.startsWith('/api/')) return api(request, env, url);
    const response = (await serveGame(request, env)) ?? await env.ASSETS.fetch(request);
    scheduleTraffic(ctx, env.DB, request, response);
    return response;
  },
  async scheduled(_event, env) {
    await Promise.all([prune(env.DB), pruneTraffic(env.DB)]);
  }
};
