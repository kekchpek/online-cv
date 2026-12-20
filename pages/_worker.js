// Only the API and the large Unity download pass through this function.
// Forward the original request, including the Pages origin and session cookie.
export default {
  fetch(request, env) {
    return env.PORTFOLIO.fetch(request);
  }
};
