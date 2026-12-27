import {
  subscribe,
  subscribeAuth,
  login,
  logout,
  dateKey,
  addEvent,
  updateEvent,
  deleteEvent,
  restoreEvent,
  toggleDayTag,
  updateSettings,
  getTheme,
  setTheme,
} from './data.js';

const H = 36e5;
const D = 864e5;
const TAGS = ['Opvang', 'Oppas', 'Ziek'];
const SIDE_NAMES = {
  L: 'Borst links',
  R: 'Borst rechts',
  bottle: 'Fles',
};

const $ = id => document.getElementById(id);

let state = { events: [], days: {}, settings: { bo: false, lu: false } };
let authState = { user: null, ready: false };
let loginError = '';
let tab = 'Vandaag';
let view = 'Tabel';
let lastMl = 120;
let toastTimer = null;
let lastDeleted = null;

function applyInitialTheme() {
  const saved = getTheme();
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
  }
}

function toggleTheme() {
  const root = document.documentElement;
  const current =
    root.dataset.theme ||
    (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light');
  const next = current === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next;
  setTheme(next);
}

function dayStart(daysAgo = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - daysAgo);
  return +d;
}

function hm(ts) {
  return new Date(ts).toLocaleTimeString('nl-NL', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function dur(ms) {
  const m = Math.max(0, Math.round(ms / 6e4));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} u ${m % 60} min`;
}

function parseTimeTodayOrYesterday(hhmm, baseDayTs = dayStart(0)) {
  const [h, m] = hhmm.split(':').map(Number);
  const t = baseDayTs + h * H + m * 6e4;
  return t > Date.now() ? t - D : t;
}

function isBreast(e) {
  return e.type === 'feed' && (e.side === 'L' || e.side === 'R');
}

function openBreasts() {
  return state.events.filter(e => isBreast(e) && e.end === null);
}

function activeBreast() {
  return openBreasts().sort((a, c) => c.start - a.start)[0] || null;
}

function breastText(e) {
  if (e.end === null) return `${e.side} bezig`;
  return `${e.side} ${dur(e.end - e.start)}`;
}

function activeSleep() {
  return state.events.find(e => e.type === 'sleep' && e.end === null) || null;
}

function feedsOnDay(b) {
  return state.events
    .filter(e => e.type === 'feed' && e.start >= b && e.start < b + D)
    .sort((a, c) => a.start - c.start);
}

function feedSum(b) {
  return feedsOnDay(b).reduce(
    (total, e) => total + (isBreast(e) ? 0 : e.ml || 0),
    0
  );
}

function sleepsStartedOnDay(b) {
  return state.events
    .filter(e => e.type === 'sleep' && e.start >= b && e.start < b + D)
    .sort((a, c) => a.start - c.start);
}

function sleepMs(e) {
  return Math.max(0, (e.end ?? Date.now()) - e.start);
}

function sleepTotalStartedOnDay(b) {
  return sleepsStartedOnDay(b).reduce((total, e) => total + sleepMs(e), 0);
}

function sleptOverlapToday(b) {
  const now = Date.now();
  return state.events
    .filter(e => e.type === 'sleep')
    .reduce(
      (total, e) =>
        total + Math.max(0, Math.min(e.end ?? now, b + D) - Math.max(e.start, b)),
      0
    );
}

function eventsInDay(b) {
  return state.events.filter(
    e => e.start < b + D && (e.end ?? e.start) >= b
  );
}

function clockSpan(e, b) {
  const a = Math.max(0, (e.start - b) / 6e4);
  const z = Math.min(1440, ((e.end ?? Date.now()) - b) / 6e4);
  return [a, Math.max(4, z - a)];
}

function ringSvg() {
  const b = dayStart(0);
  const nowMin = (Date.now() - b) / 6e4;
  const arc = (color, startMin, len, r = 100, w = 22) =>
    `<circle cx="130" cy="130" r="${r}" pathLength="1440" stroke="var(--${color})" stroke-width="${w}" stroke-dasharray="${len} ${1440 - len}" stroke-dashoffset="${-startMin}" transform="rotate(-90 130 130)"/>`;

  const marks = eventsInDay(b)
    .map(e => {
      if (e.type === 'sleep') return arc('sl', ...clockSpan(e, b));
      if (e.type === 'feed') return arc('fd', clockSpan(e, b)[0], 9, 100, 34);
      return '';
    })
    .join('');

  return `<svg viewBox="0 0 260 260" role="img" aria-label="24-uursklok van vandaag">
    ${arc('line', 0, 1440)}
    ${marks}
    ${arc('ink', nowMin, 3, 100, 42)}
    <text x="130" y="18" font-size="12">0</text>
    <text x="249" y="134" font-size="12">6</text>
    <text x="130" y="254" font-size="12">12</text>
    <text x="11" y="134" font-size="12">18</text>
    <text x="130" y="124" font-size="28" font-weight="800">${dur(sleptOverlapToday(b))}</text>
    <text x="130" y="148" font-size="13">geslapen vandaag</text>
  </svg>`;
}

function eventLabel(e) {
  if (e.type === 'sleep') {
    return `Slaap, ${e.end === null ? 'bezig' : dur(e.end - e.start)}`;
  }
  if (e.type === 'feed') {
    if (isBreast(e)) {
      if (e.end === null) return `${e.side} bezig`;
      return `${e.side}, ${dur(e.end - e.start)} (tot ${hm(e.end)})`;
    }
    const base = SIDE_NAMES[e.side] || 'Fles';
    return `${base}, ${e.ml != null ? `${e.ml} ml` : 'hoeveelheid onbekend'}`;
  }
  return 'Luier';
}

function dayLabel(daysAgo) {
  if (!daysAgo) return 'vandaag';
  return new Date(dayStart(daysAgo)).toLocaleDateString('nl-NL', {
    weekday: 'short',
    day: 'numeric',
  });
}

function avgOverDaysWithData(values, hasDataFlags) {
  const valid = values.filter((_, i) => hasDataFlags[i]);
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function showToast(text, undoLabel, onUndo) {
  clearTimeout(toastTimer);
  const el = $('toast');
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);

  if (undoLabel && onUndo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = undoLabel;
    btn.onclick = () => {
      clearTimeout(toastTimer);
      el.hidden = true;
      onUndo();
    };
    el.appendChild(btn);
  }

  el.hidden = false;
  toastTimer = setTimeout(() => {
    el.hidden = true;
    lastDeleted = null;
  }, 5000);
}

function openSheet(html, onBind) {
  $('sheet-backdrop').hidden = false;
  const sheet = $('sheet');
  sheet.innerHTML = html;
  sheet.hidden = false;
  if (onBind) onBind(sheet);
}

function closeSheet() {
  $('sheet').hidden = true;
  $('sheet').innerHTML = '';
  $('sheet-backdrop').hidden = true;
}

function openFeedSheet(existing = null) {
  const isEdit = Boolean(existing);
  const currentTime = hm(existing ? existing.start : Date.now());
  let ml = existing && existing.ml != null ? existing.ml : lastMl;
  const showBo = state.settings.bo || existing?.side === 'L' || existing?.side === 'R';
  const baseDay = existing ? new Date(existing.start).setHours(0, 0, 0, 0) : dayStart(0);

  openSheet(
    `<h1>${isEdit ? 'Voeding aanpassen' : 'Voeding'}</h1>
    <label class="field">Tijd
      <input type="time" id="tm" value="${currentTime}">
    </label>
    ${
      showBo
        ? `<div class="two">
            <button type="button" data-side="L">Borst links</button>
            <button type="button" data-side="R">Borst rechts</button>
          </div>`
        : ''
    }
    <p class="ml-display"><span id="ml-val">${ml}</span> ml</p>
    <div class="step-row">
      ${[-25, -5, 5, 25]
        .map(n => `<button type="button" data-step="${n}">${n > 0 ? '+' : ''}${n}</button>`)
        .join('')}
    </div>
    <div class="two">
      <button type="button" id="btn-unknown">Weet ik niet</button>
      <button type="button" id="btn-save-bottle" class="big btn-fd" style="padding:12px">
        ${isEdit ? 'Bewaar' : 'Bewaar fles'}
      </button>
    </div>
    <button type="button" id="btn-cancel" class="btn-full" style="margin-bottom:0">Annuleer</button>`,
    sheet => {
      const tmInput = sheet.querySelector('#tm');
      const mlVal = sheet.querySelector('#ml-val');

      const resolveTime = () =>
        isEdit
          ? baseDay +
            Number(tmInput.value.split(':')[0]) * H +
            Number(tmInput.value.split(':')[1]) * 6e4
          : parseTimeTodayOrYesterday(tmInput.value);

      const safeResolve = () => {
        const t = resolveTime();
        return t > Date.now() ? t - D : t;
      };

      sheet.querySelectorAll('[data-step]').forEach(btn => {
        btn.onclick = () => {
          ml = Math.max(5, ml + Number(btn.dataset.step));
          mlVal.textContent = ml;
        };
      });

      sheet.querySelectorAll('[data-side]').forEach(btn => {
        btn.onclick = () => {
          const side = btn.dataset.side;
          if (isEdit) {
            const start = safeResolve();
            const patch = { start, side, ml: null };
            if (isBreast(existing) && existing.end != null) {
              patch.end = start + Math.max(0, existing.end - existing.start);
            }
            updateEvent(existing.id, patch);
          } else {
            startBreastFeed(side);
          }
          closeSheet();
        };
      });

      sheet.querySelector('#btn-unknown').onclick = () => {
        const start = safeResolve();
        if (isEdit) updateEvent(existing.id, { start, side: 'bottle', ml: null });
        else addEvent({ type: 'feed', start, side: 'bottle', ml: null });
        closeSheet();
      };

      sheet.querySelector('#btn-save-bottle').onclick = () => {
        const start = safeResolve();
        lastMl = ml;
        if (isEdit) updateEvent(existing.id, { start, side: 'bottle', ml });
        else addEvent({ type: 'feed', start, side: 'bottle', ml });
        closeSheet();
      };

      sheet.querySelector('#btn-cancel').onclick = closeSheet;
    }
  );
}

function openSleepSheet(existing = null) {
  const isEdit = Boolean(existing);
  const currentTime = hm(existing ? existing.start : Date.now());
  const isRunning = existing ? existing.end === null : false;
  const currentMinutes = existing && !isRunning
    ? Math.max(1, Math.round((existing.end - existing.start) / 6e4))
    : 45;
  const baseDay = existing ? new Date(existing.start).setHours(0, 0, 0, 0) : dayStart(0);

  openSheet(
    `<h1>${isEdit ? 'Slaap aanpassen' : 'Slaap achteraf'}</h1>
    <label class="field">Begintijd
      <input type="time" id="tm" value="${currentTime}">
    </label>
    ${
      isRunning
        ? ''
        : `<label class="field">Aantal minuten
            <input type="number" id="mn" value="${currentMinutes}" min="1">
          </label>`
    }
    <div class="two">
      <button type="button" id="btn-cancel">Annuleer</button>
      <button type="button" id="btn-save" class="big btn-sl" style="padding:12px">Bewaar slaap</button>
    </div>`,
    sheet => {
      const tmInput = sheet.querySelector('#tm');
      const mnInput = sheet.querySelector('#mn');

      sheet.querySelector('#btn-save').onclick = () => {
        let start = isEdit
          ? baseDay +
            Number(tmInput.value.split(':')[0]) * H +
            Number(tmInput.value.split(':')[1]) * 6e4
          : parseTimeTodayOrYesterday(tmInput.value);
        if (start > Date.now()) start -= D;

        if (isEdit) {
          const end = isRunning
            ? null
            : start + Math.max(1, Number(mnInput.value) || 1) * 6e4;
          updateEvent(existing.id, { start, end });
        } else {
          const end = start + Math.max(1, Number(mnInput.value) || 1) * 6e4;
          addEvent({ type: 'sleep', start, end });
        }
        closeSheet();
      };

      sheet.querySelector('#btn-cancel').onclick = closeSheet;
    }
  );
}

function openDiaperSheet(existing) {
  const baseDay = new Date(existing.start).setHours(0, 0, 0, 0);
  openSheet(
    `<h1>Luier aanpassen</h1>
    <label class="field">Tijd
      <input type="time" id="tm" value="${hm(existing.start)}">
    </label>
    <div class="two">
      <button type="button" id="btn-cancel">Annuleer</button>
      <button type="button" id="btn-save" class="big" style="background:var(--lu);padding:12px">Bewaar</button>
    </div>`,
    sheet => {
      const tmInput = sheet.querySelector('#tm');
      sheet.querySelector('#btn-save').onclick = () => {
        let start =
          baseDay +
          Number(tmInput.value.split(':')[0]) * H +
          Number(tmInput.value.split(':')[1]) * 6e4;
        if (start > Date.now()) start -= D;
        updateEvent(existing.id, { start });
        closeSheet();
      };
      sheet.querySelector('#btn-cancel').onclick = closeSheet;
    }
  );
}

function editEvent(event) {
  if (event.type === 'feed') openFeedSheet(event);
  else if (event.type === 'sleep') openSleepSheet(event);
  else openDiaperSheet(event);
}

function startBreastFeed(side) {
  const now = Date.now();
  const open = openBreasts();
  const active = activeBreast();
  if (active && active.side === side && open.length === 1) return;
  open.forEach(e => updateEvent(e.id, { end: now }));
  addEvent({ type: 'feed', start: now, end: null, side, ml: null });
}

function stopBreastFeed() {
  const now = Date.now();
  openBreasts().forEach(e => updateEvent(e.id, { end: now }));
}

function handleSleepToggle() {
  const z = activeSleep();
  if (z) {
    updateEvent(z.id, { end: Date.now() });
  } else {
    addEvent({ type: 'sleep', start: Date.now(), end: null });
  }
}

function handleDelete(id) {
  const removed = deleteEvent(id);
  if (!removed) return;
  lastDeleted = removed;
  showToast('Verwijderd', 'Ongedaan maken', () => {
    if (lastDeleted) {
      restoreEvent(lastDeleted);
      lastDeleted = null;
    }
  });
}

function renderToday() {
  const now = Date.now();
  const b = dayStart(0);
  const key = dateKey(b);
  const z = activeSleep();
  const bFeed = activeBreast();
  const lastFeed = state.events
    .filter(e => e.type === 'feed')
    .sort((a, c) => c.start - a.start)[0];
  const lastFinishedSleep = state.events
    .filter(e => e.type === 'sleep' && e.end != null)
    .sort((a, c) => c.end - a.end)[0];
  const lastFinishedBreast = state.events
    .filter(e => isBreast(e) && e.end != null)
    .sort((a, c) => c.start - a.start)[0];
  const feedLine = lastFeed
    ? `Laatste voeding: ${dur(now - lastFeed.start)} geleden`
    : 'Laatste voeding: –';
  const sleepLine = z
    ? `Slaapt nu: ${dur(now - z.start)}`
    : lastFinishedSleep
      ? `Laatste slaap: ${dur(now - lastFinishedSleep.end)} geleden`
      : 'Laatste slaap: –';
  const todayFeeds = feedsOnDay(b);
  const activeTags = state.days[key]?.tags || [];
  const todayItems = eventsInDay(b).sort((a, c) => c.start - a.start);
  const colorMap = { sleep: 'sl', feed: 'fd', diaper: 'lu' };

  return `
    <div style="margin-bottom:8px">
      <p class="m" style="margin:2px 0">${feedLine}</p>
      <p class="m" style="margin:2px 0">${sleepLine}</p>
    </div>
    ${ringSvg()}
    <p class="center"><b>${feedSum(b)} ml</b> in ${todayFeeds.length} ${todayFeeds.length === 1 ? 'voeding' : 'voedingen'}</p>
    ${
      bFeed
        ? `<div class="center" style="margin:8px 0">
            <p class="m" style="margin:4px 0"><b>${SIDE_NAMES[bFeed.side]}: ${dur(now - bFeed.start)}</b></p>
            <div class="two">
              <button type="button" class="big btn-fd" style="padding:12px" id="btn-breast-stop">Stop</button>
              <button type="button" id="btn-breast-switch">${bFeed.side === 'L' ? 'Rechts' : 'Links'}</button>
            </div>
          </div>`
        : ''
    }
    ${
      state.settings.bo && lastFinishedBreast
        ? `<p class="m center">Laatste borst: ${lastFinishedBreast.side === 'L' ? 'links' : 'rechts'}, duurde ${dur(lastFinishedBreast.end - lastFinishedBreast.start)}</p>`
        : ''
    }
    <div class="two">
      <button type="button" class="big btn-fd" id="btn-feed">Voeding</button>
      <button type="button" class="big btn-sl" id="btn-sleep">${z ? 'Wakker geworden' : 'Start slaap'}</button>
    </div>
    <button type="button" class="btn-full" id="btn-nap">Slaap achteraf invullen</button>
    <div class="chips">
      ${TAGS.map(
        t =>
          `<button type="button" class="${activeTags.includes(t) ? 'active' : ''}" data-tag="${t}">${t}</button>`
      ).join('')}
    </div>
    ${
      state.settings.lu
        ? `<button type="button" class="btn-full" id="btn-diaper">Luier verschoond</button>`
        : ''
    }
    <div id="today-list">
      ${todayItems
        .map(
          e => `<div class="row">
            <button type="button" class="row-main" data-edit="${e.id}" aria-label="Bewerk ${eventLabel(e)}">
              <b>${hm(e.start)}</b>
              <i class="dot" style="background:var(--${colorMap[e.type]})"></i>
              <span>${eventLabel(e)}</span>
            </button>
            <button type="button" class="row-del" data-del="${e.id}" aria-label="Verwijder">✕</button>
          </div>`
        )
        .join('')}
    </div>
  `;
}

function renderOverview() {
  const days = [0, 1, 2, 3, 4, 5, 6];
  let html = `
    <h1>Overzicht</h1>
    <div class="chips">
      ${['Tabel', 'Grafiek']
        .map(
          v =>
            `<button type="button" class="${v === view ? 'active' : ''}" data-view="${v}">${v}</button>`
        )
        .join('')}
    </div>
  `;

  if (view === 'Tabel') {
    const maxFeedRows = Math.max(1, ...days.map(n => feedsOnDay(dayStart(n)).length)) * 26;
    const maxSleepRows = Math.max(1, ...days.map(n => sleepsStartedOnDay(dayStart(n)).length)) * 26;
    const cell = (e, val) =>
      `<div class="table-item"><span class="m">${hm(e.start)}</span><span>${val}</span></div>`;

    html += `
      <div class="table-wrap">
        ${days
          .map(n => {
            const b = dayStart(n);
            const feeds = feedsOnDay(b);
            const sleeps = sleepsStartedOnDay(b);
            const totalMin = sleeps.reduce((sum, e) => sum + Math.round(sleepMs(e) / 6e4), 0);
            return `<div class="table-col">
              <b>${dayLabel(n)}</b>
              <p class="table-head-fd">Voeding</p>
              <div style="min-height:${maxFeedRows}px">
                ${feeds.map(e => cell(e, isBreast(e) ? breastText(e) : e.ml != null ? e.ml : '??')).join('')}
              </div>
              <div class="table-sum-fd"><b>${feedSum(b)} ml</b></div>
              <p class="table-head-sl">Slaap (min)</p>
              <div style="min-height:${maxSleepRows}px">
                ${sleeps.map(e => cell(e, Math.round(sleepMs(e) / 6e4))).join('')}
              </div>
              <div class="table-sum-sl"><b>${totalMin} min</b></div>
            </div>`;
          })
          .join('')}
      </div>
      <p class="m note">Veeg opzij voor eerdere dagen. Een slaapje telt bij de dag waarop het begon.</p>
    `;
  } else {
    const chart = (title, color, valueFn, hasDataFn, unit) => {
      const vals = days.map(n => valueFn(dayStart(n))).reverse();
      const flags = days.map(n => hasDataFn(dayStart(n))).reverse();
      const max = Math.max(1, ...vals);
      const avg = avgOverDaysWithData(vals.slice(0, 6), flags.slice(0, 6));
      const avgText = avg === null ? '–' : `${Math.round(avg)} ${unit}`;

      return `
        <p class="chart-title"><b>${title}</b> <span class="m">gemiddeld ${avgText}</span></p>
        <div class="chart-bars">
          ${vals
            .map((v, i) => {
              const label = 6 - i ? new Date(dayStart(6 - i)).getDate() : 'nu';
              const h = Math.round((v / max) * 105);
              return `<div class="chart-col">
                ${Math.round(v)}
                <div class="chart-bar" style="height:${h}px;background:var(--${color});opacity:${i === 6 ? 0.45 : 1}"></div>
                <span class="m">${label}</span>
              </div>`;
            })
            .join('')}
        </div>
      `;
    };

    html +=
      chart(
        'Voeding',
        'fd',
        feedSum,
        b => feedsOnDay(b).length > 0,
        'ml'
      ) +
      chart(
        'Slaap',
        'sl',
        b => sleepTotalStartedOnDay(b) / H,
        b => sleepsStartedOnDay(b).length > 0,
        'uur'
      ) +
      `<p class="m note">Vandaag is nog niet compleet en telt niet mee in het gemiddelde. Alleen dagen met data tellen mee. Een slaapje telt bij de dag waarop het begon.</p>`;
  }

  return html;
}

function renderLogin() {
  return `
    <h1>Ritme</h1>
    <p class="m note">Log in met het gezamenlijke ouder-account.</p>
    <form id="login-form">
      <label class="field" for="login-email">E-mailadres</label>
      <input id="login-email" type="email" autocomplete="email" required>
      <label class="field" for="login-password">Wachtwoord</label>
      <input id="login-password" type="password" autocomplete="current-password" required>
      ${loginError ? `<p class="note" style="color:var(--fd)">${loginError}</p>` : ''}
      <button type="submit" class="btn-sl btn-full" id="btn-login" style="margin-top:12px">Inloggen</button>
    </form>
  `;
}

function renderSettings() {
  return `
    <h1>Aanpassen</h1>
    <div class="two">
      <button type="button" id="btn-theme">Licht of donker</button>
      <button type="button" id="btn-bo">Borstvoeding: ${state.settings.bo ? 'aan' : 'uit'}</button>
      <button type="button" id="btn-lu">Luiers: ${state.settings.lu ? 'aan' : 'uit'}</button>
      <button type="button" id="btn-logout">Uitloggen</button>
    </div>
    <p class="m note">Ingelogd als ${authState.user?.email || ''}.</p>
  `;
}

function render() {
  const app = $('app');
  const nav = $('nav');

  if (!authState.ready) {
    nav.hidden = true;
    app.innerHTML = `<p class="m center" style="margin-top:40px">Laden…</p>`;
    return;
  }

  if (!authState.user) {
    nav.hidden = true;
    app.innerHTML = renderLogin();
    $('login-form').onsubmit = async e => {
      e.preventDefault();
      const email = $('login-email').value.trim();
      const password = $('login-password').value;
      const btn = $('btn-login');
      btn.disabled = true;
      loginError = '';
      try {
        await login(email, password);
      } catch {
        loginError = 'Inloggen mislukt. Controleer e-mailadres en wachtwoord.';
        render();
      }
    };
    return;
  }

  nav.hidden = false;
  if (tab === 'Vandaag') app.innerHTML = renderToday();
  else if (tab === 'Overzicht') app.innerHTML = renderOverview();
  else app.innerHTML = renderSettings();

  bindViewEvents();

  nav.innerHTML = ['Vandaag', 'Overzicht', 'Aanpassen']
    .map(
      t =>
        `<button type="button" class="${t === tab ? 'on' : ''}" data-tab="${t}">${t}</button>`
    )
    .join('');

  nav.querySelectorAll('[data-tab]').forEach(btn => {
    btn.onclick = () => {
      tab = btn.dataset.tab;
      render();
    };
  });
}

function bindViewEvents() {
  if (tab === 'Vandaag') {
    $('btn-feed').onclick = () => openFeedSheet();
    $('btn-sleep').onclick = handleSleepToggle;
    $('btn-nap').onclick = () => openSleepSheet();
    const stopBreastBtn = $('btn-breast-stop');
    if (stopBreastBtn) stopBreastBtn.onclick = stopBreastFeed;
    const switchBreastBtn = $('btn-breast-switch');
    if (switchBreastBtn) {
      switchBreastBtn.onclick = () => {
        const active = activeBreast();
        if (active) startBreastFeed(active.side === 'L' ? 'R' : 'L');
      };
    }
    const diaperBtn = $('btn-diaper');
    if (diaperBtn) {
      diaperBtn.onclick = () => addEvent({ type: 'diaper', start: Date.now() });
    }
    $('app').querySelectorAll('[data-tag]').forEach(btn => {
      btn.onclick = () => toggleDayTag(dayStart(0), btn.dataset.tag);
    });
    $('app').querySelectorAll('[data-edit]').forEach(btn => {
      btn.onclick = () => {
        const ev = state.events.find(e => e.id === btn.dataset.edit);
        if (ev) editEvent(ev);
      };
    });
    $('app').querySelectorAll('[data-del]').forEach(btn => {
      btn.onclick = () => handleDelete(btn.dataset.del);
    });
  } else if (tab === 'Overzicht') {
    $('app').querySelectorAll('[data-view]').forEach(btn => {
      btn.onclick = () => {
        view = btn.dataset.view;
        render();
      };
    });
  } else {
    $('btn-theme').onclick = toggleTheme;
    $('btn-bo').onclick = () => updateSettings({ bo: !state.settings.bo });
    $('btn-lu').onclick = () => updateSettings({ lu: !state.settings.lu });
    $('btn-logout').onclick = () => {
      closeSheet();
      logout();
    };
  }
}

$('sheet-backdrop').onclick = closeSheet;

applyInitialTheme();
subscribeAuth(next => {
  authState = next;
  if (next.user) loginError = '';
  render();
});
subscribe(next => {
  state = next;
  if (authState.user) render();
});

setInterval(() => {
  if (authState.user) render();
}, 30000);

if ('serviceWorker' in navigator) {
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
