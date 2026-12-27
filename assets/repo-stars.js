// Repository links already contain a snapshot for offline and no-script views.
(async () => {
  const endpoint = location.hostname === 'kekchpek.github.io'
    ? 'https://nselivanov.pages.dev/api/stars' : '/api/stars';
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    const response = await fetch(endpoint, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!response.ok) return;
    const counts = await response.json();
    for (const badge of document.querySelectorAll('.repo-stars')) {
      const link = badge.closest('a');
      const count = counts[link.pathname.split('/').pop()];
      if (!Number.isSafeInteger(count) || count < 0) continue;
      badge.textContent = String(count);
      const title = link.closest('article').querySelector('h3').textContent.trim();
      link.setAttribute('aria-label', `${title} – GitHub, ${count} ${count === 1 ? 'star' : 'stars'}`);
    }
  } catch {
    // Keep the embedded counts if the network is unavailable.
  }
})();
