'use strict';

const byId = id => document.getElementById(id);
const signIn = byId('sign-in');
const loginForm = byId('login');
const keyInput = byId('key');
const loginButton = byId('login-button');
const loginError = byId('login-error');
const logoutButton = byId('logout');
const report = byId('report');
const feedback = byId('feedback');
const status = byId('status');
const retryButton = byId('retry');
const periodButtons = [...document.querySelectorAll('[data-days]')];
const chart = byId('chart');
const chartWrap = byId('chart-wrap');

const numbers = new Intl.NumberFormat('ru-RU');
const regions = new Intl.DisplayNames('ru-RU', { type: 'region' });
const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const visitDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});

const metrics = ['visits', 'views', 'seconds', 'downloads', 'clicks', 'plays'];
const categories = ['pages', 'links', 'sources', 'countries', 'devices', 'campaigns'];
const listIds = [...categories, 'recent', 'daily-rows', 'traffic-resources', 'traffic-transitions', 'traffic-daily'];
const pageNames = new Map([
  ['/', 'Главная'], ['Home', 'Главная'],
  ['/experience/', 'Опыт'], ['Experience', 'Опыт'],
  ['/projects/', 'Проекты'], ['Pet Projects', 'Проекты'], ['Projects', 'Проекты'],
  ['/open-source/', 'Открытый код'], ['Open source', 'Открытый код'], ['Open Source', 'Открытый код'],
  ['/games/smith-clicker/', 'Smith Clicker'],
]);
const trafficNames = new Map([
  ['CV PDF', 'Резюме (PDF)'],
  ['Smith Clicker game data', 'Файл игры Smith Clicker'],
  ['Direct / unknown', 'Прямой или неизвестный'],
  ['Site / unknown page', 'Сайт портфолио, страница неизвестна'],
  ['Other sites', 'Другие сайты'],
]);
const deviceNames = new Map([
  ['desktop', 'Компьютер'], ['mobile', 'Телефон'], ['tablet', 'Планшет'],
  ['unknown', 'Не определено'], ['other', 'Другое'],
]);
const sourceNames = new Map([
  ['cv_pdf', 'Резюме (PDF)'],
  ['direct', 'Прямой переход'], ['none', 'Прямой переход'], ['unknown', 'Не определён'],
]);
const categoryEmpty = {
  pages: 'Нет просмотров страниц.',
  links: 'Нет переходов по ссылкам.',
  sources: 'Нет данных об источниках.',
  countries: 'Нет данных о странах.',
  devices: 'Нет данных об устройствах.',
  campaigns: 'Нет визитов по кампаниям.',
};
const labelFor = {
  pages: page => pageNames.get(page) || page || 'Страница',
  links: link => ({'Download CV': 'Скачать CV', 'Smith Clicker ready': 'Игра загружена', 'Open contact': 'Открыть контакты'})[link] || link,
  sources: source => sourceNames.get(source?.toLowerCase()) || source || 'Прямой переход',
  countries: country => /^[A-Z]{2}$/.test(country) && !['XX','ZZ'].includes(country) ? regions.of(country) : 'Не определена',
  devices: device => deviceNames.get(device?.toLowerCase()) || device || 'Не определено',
  campaigns: campaign => campaign || 'Без кампании',
};

let days = 7;
let activeRequest;
let chartDays = [];
let loggingOut = false;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function count(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function duration(value) {
  let seconds = count(value);
  const parts = [];
  for (const [unit, size] of [['д', 86400], ['ч', 3600], ['мин', 60], ['с', 1]]) {
    const quantity = Math.floor(seconds / size);
    if (quantity > 0) parts.push(`${numbers.format(quantity)} ${unit}`);
    seconds %= size;
  }
  return parts.slice(0, 2).join(' ') || '0 с';
}

function request(path, options) {
  return fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
}

function updateFeedback(text = '', retry = false) {
  feedback.hidden = !text;
  status.textContent = text;
  retryButton.hidden = !retry;
}

function reportStatus(text = '', error = false) {
  const state = byId('report-state');
  state.textContent = text;
  state.classList.toggle('is-error', error);
}

function showLogin() {
  report.hidden = true;
  logoutButton.hidden = true;
  signIn.hidden = false;
  updateFeedback();
  reportStatus();
  keyInput.value = '';
  chartDays = [];
  chart.width = 0;
  chart.height = 0;
  byId('range').textContent = '';
  byId('traffic').hidden = true;
  byId('traffic-total').textContent = '—';
  for (const id of metrics) byId(id).textContent = '—';
  for (const id of listIds) byId(id).replaceChildren();
  keyInput.focus();
}

async function loadReport() {
  if (loggingOut) return;
  activeRequest?.abort();
  const controller = new AbortController();
  activeRequest = controller;
  for (const button of periodButtons) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.days) === days));
  }
  if (report.hidden) updateFeedback('Загружаем отчёт…');
  else {
    updateFeedback();
    reportStatus('Загружаем отчёт…');
  }

  try {
    const response = await request(`/api/report?days=${days}`, { signal: controller.signal });
    if (controller.signal.aborted) return;
    if (response.status === 401) {
      showLogin();
      return;
    }
    if (!response.ok) throw new Error('Report request failed');
    const data = await response.json();
    if (controller.signal.aborted) return;

    report.hidden = false;
    logoutButton.hidden = false;
    signIn.hidden = true;
    updateFeedback();
    renderReport(data);
    reportStatus();
  } catch {
    if (controller.signal.aborted) return;
    const message = 'Не удалось загрузить отчёт. Попробуйте ещё раз.';
    if (!report.hidden) reportStatus();
    updateFeedback(message, true);
  } finally {
    if (activeRequest === controller) activeRequest = undefined;
  }
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  loginButton.disabled = true;
  loginError.textContent = '';
  try {
    const response = await request('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: keyInput.value }),
    });
    if (response.status === 204) {
      keyInput.value = '';
      await loadReport();
    } else if ([401, 403].includes(response.status)) {
      loginError.textContent = 'Ключ доступа не подошёл.';
      keyInput.select();
    } else if (response.status === 429) {
      loginError.textContent = 'Слишком много попыток. Попробуйте позже.';
    } else {
      throw new Error('Login failed');
    }
  } catch {
    loginError.textContent = 'Не удалось войти. Попробуйте ещё раз.';
  } finally {
    loginButton.disabled = false;
  }
});

logoutButton.addEventListener('click', async () => {
  loggingOut = true;
  logoutButton.disabled = true;
  activeRequest?.abort();
  try {
    const response = await request('/api/logout', { method: 'POST' });
    if (response.status !== 204 && response.status !== 401) throw new Error('Logout failed');
    loginError.textContent = '';
    showLogin();
  } catch {
    reportStatus('Не удалось выйти. Попробуйте ещё раз.', true);
  } finally {
    logoutButton.disabled = false;
    loggingOut = false;
  }
});

retryButton.addEventListener('click', loadReport);
for (const button of periodButtons) {
  button.addEventListener('click', () => {
    if (loggingOut) return;
    days = Number(button.dataset.days);
    loadReport();
  });
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function dailySeries(rows, period) {
  const indexed = new Map(rows.map(d => [d.date, d]));
  const today = new Date();
  const result = [];
  for (let offset = period - 1; offset >= 0; offset--) {
    const day = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - offset));
    const metricsForDay = indexed.get(dateKey(day));
    result.push({ day, visits: count(metricsForDay?.visits), views: count(metricsForDay?.views) });
  }
  return result;
}

function renderReport(data) {
  renderTraffic(data.traffic);
  for (const id of metrics) {
    byId(id).textContent = id === 'seconds' ? duration(data[id]) : numbers.format(count(data[id]));
  }
  byId('plays').parentElement.hidden = count(data.plays) === 0;

  chartDays = dailySeries(data.daily || [], [1, 7, 30, 90].includes(data.days) ? data.days : days);
  const first = chartDays[0].day;
  const last = chartDays.at(-1).day;
  const range = chartDays.length === 1 ? fullDate.format(last) : fullDate.formatRange(first, last);
  byId('range').textContent = `${range} · UTC`;
  renderActivity();
  for (const id of categories) renderRanking(id, data[id] || []);
  renderRecent(data.recent || []);
}

function renderTraffic(traffic) {
  const total = count(traffic?.total);
  const state = byId('traffic-state');
  const daily = traffic?.daily || [];
  byId('traffic').hidden = false;
  byId('traffic-summary').hidden = !traffic;
  byId('traffic-total').textContent = numbers.format(total);
  state.hidden = total > 0;
  state.textContent = traffic ? 'За этот период запросов пока нет.' : 'Серверные данные пока недоступны.';
  byId('traffic-tables').hidden = total === 0;
  byId('traffic-days').hidden = daily.length === 0;

  const nameFor = name => pageNames.get(name) || trafficNames.get(name) || name;
  function row(labels, requests) {
    const element = el('tr');
    for (const label of labels) element.append(el('td', label));
    element.append(el('td', numbers.format(count(requests))));
    return element;
  }

  byId('traffic-resources').replaceChildren(...(traffic?.resources || []).map(({ name, count }) => row([nameFor(name)], count)));
  byId('traffic-transitions').replaceChildren(...(traffic?.transitions || []).map(({ from, to, count }) => row([nameFor(from), nameFor(to)], count)));
  byId('traffic-daily').replaceChildren(...daily.map(({ day, count }) => row([shortDate.format(new Date(day))], count)));
}

function renderRanking(id, entries) {
  const isPage = id === 'pages';
  const measure = entry => count(isPage ? entry.views : entry.count);
  const ranked = [...entries].filter(entry => measure(entry) || (isPage && count(entry.seconds)));
  ranked.sort((a, b) => measure(b) - measure(a));
  const maximum = Math.max(1, measure(ranked[0] || {}));
  const list = byId(id);
  if (!ranked.length) {
    list.replaceChildren(el('li', categoryEmpty[id], 'empty'));
    return;
  }
  list.replaceChildren(...ranked.map(entry => {
    const row = el('li');
    const label = el('div', undefined, 'rank-label');
    const value = numbers.format(measure(entry));
    const name = labelFor[id](entry.name);
    const detail = isPage ? `${value} · ${duration(Math.round(entry.seconds / entry.views))}` : value;
    label.append(el('span', name), el('strong', detail));
    const bar = el('progress');
    bar.max = maximum;
    bar.value = measure(entry);
    bar.setAttribute('aria-hidden', 'true');
    row.append(label, bar);
    return row;
  }));
}

function renderRecent(entries) {
  const list = byId('recent');
  byId('recent-empty').hidden = entries.length > 0;
  list.replaceChildren(...entries.map(visit => {
    const row = el('li');
    const details = el('details', undefined, 'visit');
    const summary = el('summary');
    const meta = el('span', undefined, 'visit-meta');
    const date = new Date(visit.at);
    const timestamp = el('time', Number.isNaN(date.valueOf()) ? 'Время неизвестно' : visitDate.format(date));
    if (!Number.isNaN(date.valueOf())) timestamp.dateTime = date.toISOString();
    const context = [labelFor.sources(visit.source), labelFor.countries(visit.country), labelFor.devices(visit.device)];
    if (visit.campaign) context.push(visit.campaign);
    meta.append(timestamp, el('span', context.join(' · ')), el('strong', duration(visit.seconds)));
    summary.append(meta);
    details.append(summary);

    if (visit.pages?.length) {
      const trail = el('ol', undefined, 'trail');
      for (const page of visit.pages) {
        const step = el('li', `${labelFor.pages(page.name)} · ${duration(page.seconds)}`);
        if (page.links?.length) {
          step.append(el('p', `Переходы · ${page.links.map(labelFor.links).join(', ')}`));
        }
        trail.append(step);
      }
      details.append(trail);
    } else {
      details.append(el('p', 'Страницы не зарегистрированы.', 'empty'));
    }
    row.append(details);
    return row;
  }));
}

function renderActivity() {
  const hasActivity = chartDays.some(day => day.visits || day.views);
  byId('legend').hidden = !hasActivity;
  byId('chart-empty').hidden = hasActivity;
  chartWrap.hidden = !hasActivity;
  byId('daily-rows').replaceChildren(...(hasActivity ? chartDays.map(day => {
    const row = el('tr');
    row.append(el('td', shortDate.format(day.day)), el('td', numbers.format(day.visits)), el('td', numbers.format(day.views)));
    return row;
  }) : []));
  if (hasActivity) drawChart();
}

function drawChart() {
  if (chartWrap.hidden || !chartDays.length) return;
  const width = chart.clientWidth;
  const height = chart.clientHeight;
  if (!width || !height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  chart.width = Math.round(width * ratio);
  chart.height = Math.round(height * ratio);
  const ctx = chart.getContext('2d');
  if (!ctx) return;
  ctx.scale(ratio, ratio);

  const high = Math.max(1, ...chartDays.map(day => Math.max(day.visits, day.views)));
  const base = 10 ** Math.floor(Math.log10(high / 3));
  const step = Math.max(1, ([1, 2, 5, 10].find(n => n * base >= high / 3) || 10) * base);
  const upper = Math.ceil(high / step) * step;
  ctx.font = '12px system-ui, sans-serif';
  const left = Math.ceil(ctx.measureText(numbers.format(upper)).width) + 10;
  const right = width - 18;
  const top = 14;
  const bottom = height - 31;
  const x = index => chartDays.length === 1 ? (left + right) / 2 : left + index * (right - left) / (chartDays.length - 1);
  const y = value => bottom - value * (bottom - top) / upper;

  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#9cacc1';
  ctx.strokeStyle = '#29374a';
  for (let value = 0; value <= upper; value += step) {
    ctx.fillText(numbers.format(value), left - 7, y(value));
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  const last = chartDays.length - 1;
  const labelCount = Math.min(last + 1, Math.max(2, Math.floor(width / 90)));
  for (let index = 0; index < labelCount; index++) {
    const at = labelCount === 1 ? 0 : Math.round(last * index / (labelCount - 1));
    const label = shortDate.format(chartDays[at].day);
    const half = ctx.measureText(label).width / 2;
    ctx.fillText(label, Math.max(half, Math.min(width - half, x(at))), bottom + 19);
  }

  for (const [metric, color, dash] of [['visits', '#58f6c4', []], ['views', '#96acff', [5, 4]]]) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash);
    ctx.beginPath();
    chartDays.forEach((day, index) => {
      if (index === 0) ctx.moveTo(x(index), y(day[metric]));
      else ctx.lineTo(x(index), y(day[metric]));
    });
    ctx.stroke();
    if (chartDays.length <= 7) {
      chartDays.forEach((day, index) => {
        ctx.beginPath();
        ctx.arc(x(index), y(day[metric]), metric === 'visits' ? 4 : 2.6, 0, 2 * Math.PI);
        ctx.fill();
      });
    }
  }
}

new ResizeObserver(drawChart).observe(chartWrap);
loadReport();

const builder = byId('link-builder');
const output = byId('share-url');
function shareLink() {
  const url = new URL('https://nselivanov.pages.dev/');
  const source = byId('channel').value.trim().toLowerCase();
  const campaign = byId('campaign').value.trim().toLowerCase();
  const valid = s => /^[a-z][a-z0-9_-]{0,39}$/.test(s) && !/\d{7}/.test(s);
  if (!valid(source) || (campaign && !valid(campaign))) {
    output.textContent = 'Начните с латинской буквы. Можно добавить цифры, дефис или подчёркивание.';
    return;
  }
  url.searchParams.set('utm_source', source);
  if (campaign) url.searchParams.set('utm_campaign', campaign);
  output.textContent = url.href;
  return url.href;
}
builder.addEventListener('input', shareLink);
builder.addEventListener('submit', async event => {
  event.preventDefault();
  const link = shareLink();
  if (!link) return;
  try {
    await navigator.clipboard.writeText(link);
    output.textContent = 'Ссылка скопирована · ' + link;
  } catch {
    output.textContent = 'Скопируйте ссылку вручную · ' + link;
  }
});
shareLink();
