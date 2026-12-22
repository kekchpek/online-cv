(() => {
  const host = 'nselivanov.pages.dev';
  const worker = 'online-cv.kekchpekk.workers.dev';
  const github = location.hostname === 'kekchpek.github.io' && location.pathname.startsWith('/online-cv/');
  const test = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    && new URLSearchParams(location.search).get('test_analytics') === '1';
  if (!github && location.hostname !== host && location.hostname !== worker && !test) return;

  const endpoint = github ? 'https://' + host + '/api/event' : '/api/event';
  const consentKey = 'online-cv.analytics';
  const sessionKey = 'online-cv.session';
  const page = document.body.dataset.page;
  const idleLimit = 30 * 60 * 1000;
  let allowed = false;
  let suspended = false;
  let view;
  let timer;

  function privacySignal() {
    return navigator.globalPrivacyControl || [navigator.doNotTrack, window.doNotTrack].some(v => v === '1' || v === 'yes');
  }

  function storedChoice() {
    try { return localStorage.getItem(consentKey); } catch { return null; }
  }

  function forgetSession() {
    try { sessionStorage.removeItem(sessionKey); } catch {}
  }

  const footer = document.querySelector('.footer-row, #controls');
  const settings = document.createElement('button');
  settings.type = 'button';
  settings.className = 'analytics-settings';
  footer.insertBefore(settings, footer.querySelector('.back-top'));

  const panel = document.createElement('aside');
  panel.className = 'analytics-panel';
  panel.id = 'analytics';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'analytics-title');
  panel.innerHTML = `
    <strong id="analytics-title">Optional analytics is off</strong>
    <p>To understand which pages and files people use, the Cloudflare server keeps daily request totals, including common referral sources and transitions between pages, for 90 days. These counters use no visitor IDs or browser storage.</p>
    <details><summary>What does optional analytics save?</summary>A random tab ID groups page views, visible time, selected clicks, game loads, traffic source, country and device type. This data is kept for 90 days. You can turn this off here at any time.</details>
    <div><button type="button" value="no">Keep off</button><button type="button" value="yes">Allow</button></div>
  `;
  document.body.append(panel);
  settings.setAttribute('aria-controls', panel.id);
  settings.setAttribute('aria-expanded', 'false');

  function showPanel(open) {
    const restoreFocus = !open && panel.contains(document.activeElement);
    panel.hidden = !open;
    settings.setAttribute('aria-expanded', String(open));
    if (open) panel.querySelector('button').focus();
    else if (restoreFocus) settings.focus({ preventScroll: true });
  }

  function setChoice(choice) {
    const blocked = privacySignal();
    allowed = choice === 'yes' && !blocked;
    settings.textContent = blocked ? 'Analytics off (browser setting)' : 'Analytics settings';
    settings.disabled = Boolean(blocked);
    panel.querySelector('strong').textContent = allowed ? 'Optional analytics is on' : 'Optional analytics is off';
    panel.querySelector('[value="no"]').textContent = allowed ? 'Turn off' : 'Keep off';
    panel.querySelector('[value="yes"]').textContent = allowed ? 'Keep on' : 'Allow';
    if (blocked) showPanel(false);
    if (allowed) {
      resume();
    } else {
      clearInterval(timer);
      view = undefined;
      forgetSession();
    }
  }

  settings.addEventListener('click', () => showPanel(panel.hidden));
  panel.addEventListener('click', event => {
    if (event.target.tagName !== 'BUTTON') return;
    const choice = event.target.value;
    try { localStorage.setItem(consentKey, choice); } catch {}
    setChoice(choice);
    showPanel(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) showPanel(false);
  });
  window.addEventListener('storage', event => {
    if (event.key === consentKey || event.key === null) setChoice(storedChoice());
  });

  // Keep only campaign slugs and recognized public hosts. No URLs, paths or query strings.
  function attribution() {
    const params = new URLSearchParams(location.search);
    function slug(key) {
      const value = params.get(key) || '';
      return /^[a-z][a-z0-9_-]{0,39}$/i.test(value) && !/\d{7}/.test(value) ? value : '';
    }
    const tag = slug('utm_source');
    let source = tag;
    if (!source && document.referrer) {
      const known = ['linkedin.com', 'lnkd.in', 'github.com', 'google.com', 'bing.com', 'duckduckgo.com',
        't.me', 'telegram.org', 'itch.io', 'steampowered.com', 'x.com', 't.co', 'reddit.com', 'facebook.com'];
      try {
        const ref = new URL(document.referrer).hostname;
        if (ref !== location.hostname) {
          source = known.find(domain => ref === domain || ref.endsWith('.' + domain)) || 'Other';
        }
      } catch {}
    }
    return { tagged: Boolean(tag), source: source || 'Direct', campaign: slug('utm_campaign') };
  }

  function device() {
    const ua = navigator.userAgent;
    if (/iPad|Tablet|Android(?!.*Mobile)/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Tablet';
    return /Mobi|iPhone|Android/i.test(ua) ? 'Mobile' : 'Desktop';
  }

  function save() {
    try { sessionStorage.setItem(sessionKey, JSON.stringify(view.session)); } catch {}
  }

  function sessionFor(now) {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(sessionKey)); } catch {}
    const { tagged, source, campaign } = attribution();
    // A tagged link from the PDF can reopen a tab with a different source.
    // Keep the visit on internal navigation and reloads of the same link.
    if (saved?.sid && now - saved.last < idleLimit &&
        (!tagged || (saved.source === source && saved.campaign === campaign))) return saved;
    return { sid: crypto.randomUUID(), source, campaign, last: now };
  }

  function send(type, label) {
    if (!allowed || !view || privacySignal()) return;
    const { sid, source, campaign, last } = view.session;
    const end = Math.min(Date.now(), last + idleLimit);
    const seconds = Math.floor((view.elapsed + Math.max(0, end - view.since)) / 1000);
    if (type === 'time' && seconds <= view.sent) return;
    view.sent = seconds;
    const body = JSON.stringify({ type, sid, vid: view.id, page, seconds, source, campaign, device: view.device, label });
    fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' }, body,
      keepalive: true, credentials: 'omit', referrerPolicy: 'origin'
    }).catch(() => {});
  }

  function gameReady() {
    if (!view || view.ready || view.since === null || !document.querySelector('#loading')?.hidden) return;
    view.ready = true;
    send('click', 'Smith Clicker ready');
  }

  function pause() {
    clearInterval(timer);
    if (!view || view.since === null) return;
    send('time');
    view.elapsed += Math.max(0, Date.now() - view.since);
    view.since = null;
  }

  function expire() {
    if (view && Date.now() - view.session.last >= idleLimit) {
      pause();
      view = undefined;
      forgetSession();
    }
  }

  function resume() {
    if (!allowed || suspended || document.hidden || privacySignal()) return;
    expire();
    if (view && view.since !== null) return;
    const now = Date.now();
    const fresh = !view;
    if (fresh) {
      view = { session: sessionFor(now), id: crypto.randomUUID(), device: device(), elapsed: 0 };
    }
    view.since = now;
    view.session.last = now;
    save();
    if (fresh) send('view');
    if (page === 'Smith Clicker') gameReady();
    timer = setInterval(() => {
      expire();
      if (view) send('time');
    }, 60000);
  }

  // Heartbeats never extend a session. Only navigation or human activity does.
  function activity() {
    if (!allowed || document.hidden) return;
    expire();
    if (!view) resume();
    else if (Date.now() - view.session.last >= 1000) {
      view.session.last = Date.now();
      save();
    }
  }

  function linkClick(event) {
    if (!allowed || document.hidden) return;
    const target = event.target.closest('[data-event]');
    if (!target) return;
    activity();
    send('click', target.dataset.event);
  }

  for (const event of ['pointerdown', 'keydown', 'scroll']) {
    document.addEventListener(event, activity, { passive: true, capture: true });
  }
  document.addEventListener('click', linkClick, true);
  document.addEventListener('auxclick', event => { if (event.button === 1) linkClick(event); }, true);
  window.addEventListener('smith-ready', gameReady);
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  window.addEventListener('pagehide', () => {
    suspended = true;
    pause();
    view = undefined;
  });
  window.addEventListener('pageshow', event => {
    suspended = false;
    if (event.persisted) setChoice(storedChoice());
  });
  setChoice(storedChoice());
})();
