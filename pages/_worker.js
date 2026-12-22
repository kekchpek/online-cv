import { GAME_DATA_PATH } from './game.mjs';
import { scheduleTraffic } from './traffic.mjs';

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/') || pathname === GAME_DATA_PATH) {
      return env.PORTFOLIO.fetch(request);
    }
    const response = await env.ASSETS.fetch(request);
    scheduleTraffic(ctx, env.DB, request, response);
    return response;
  }
};
