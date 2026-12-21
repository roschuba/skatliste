import * as db from './db.js';
import {
  GAME_TYPES, DEFAULT_SETTINGS, newGame, uid, baseValue, describeGame, autoTriggers,
  finalPoints, computeEvening, formatEuro, formatDate,
} from './skat.js';

const APP_URL = 'https://skat.roschuba.de/';
const APP_VERSION = '0.2.1';

const state = {
  players: [],
  evenings: [],
  settings: { ...DEFAULT_SETTINGS },
  draft: null,       // Entwurf für "Neuer Abend"
  sheet: null,       // { kind: 'game'|'settlement'|'player', ... }
  update: { status: 'idle', version: null, message: '' },
};

const $app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const playerName = id => state.players.find(p => p.id === id)?.name ?? id;
const today = () => new Date().toISOString().slice(0, 10);
const signed = n => (n > 0 ? '+' : '') + n;
const cls = n => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');

// ---------- Persistenz ----------

async function load() {
  await db.open();
  state.players = await db.getAll('players');
  state.evenings = (await db.getAll('evenings')).sort((a, b) => b.date.localeCompare(a.date) || b.created?.localeCompare(a.created ?? '') || 0);
  const s = await db.getAll('settings');
  state.settings = { ...DEFAULT_SETTINGS, ...Object.fromEntries(s.map(x => [x.key, x.value])) };
}

async function saveEvening(ev) {
  ev.updated = new Date().toISOString();
  await db.put('evenings', ev);
  if (!state.evenings.includes(ev)) {
    state.evenings.unshift(ev);
    state.evenings.sort((a, b) => b.date.localeCompare(a.date));
  }
}

async function saveSetting(key, value) {
  state.settings[key] = value;
  await db.put('settings', { key, value });
}

// ---------- Router ----------

function route() {
  const [, view = 'home', id] = location.hash.split('/');
  return { view: view.replace('#', '') || 'home', id };
}

function render() {
  const { view, id } = route();
  let html;
  switch (view) {
    case 'new': html = viewNewEvening(); break;
    case 'evening': html = viewEvening(id); break;
    case 'stats': html = viewStats(); break;
    case 'settings': html = viewSettings(); break;
    default: html = viewHome();
  }
  $app.innerHTML = html + renderSheet() + '<div id="toast"></div>';
  window.scrollTo(0, 0);
}

function header(title, back, right = '') {
  return `<header class="topbar">
    ${back ? `<a class="back" href="${back}">‹</a>` : '<span class="back"></span>'}
    <h1>${esc(title)}</h1>
    <span class="right">${right}</span>
  </header>`;
}

// ---------- Startseite ----------

function viewHome() {
  const list = state.evenings.map(ev => {
    const c = computeEvening(ev, state.settings);
    const names = ev.players.map(playerName).join(', ');
    const results = c.perPlayer.map(p => `<span class="${cls(p.cents)}">${esc(playerName(p.id))} ${formatEuro(p.cents)}</span>`).join(' · ');
    return `<a class="card" href="#/evening/${ev.id}">
      <div class="card-head"><strong>${formatDate(ev.date)}</strong><span class="muted">${c.games.length} Spiele${ev.closed ? '' : ' · <b class="live">läuft</b>'}</span></div>
      <div class="muted small">${esc(names)}</div>
      <div class="small results">${results}</div>
    </a>`;
  }).join('');
  return header('Skatliste', null, `<a href="#/stats" title="Statistik">📊</a> <a href="#/settings" title="Einstellungen">⚙️</a>`) + `
    <main>
      <a class="btn primary big" href="#/new" data-action="start-new">＋ Neuer Spielabend</a>
      ${list || '<p class="muted center">Noch keine Spielabende. Lege einen neuen Abend an oder importiere eine Sicherung unter ⚙️ Einstellungen.</p>'}
    </main>`;
}

// ---------- Neuer Abend ----------

function viewNewEvening() {
  if (!state.draft) state.draft = { date: today(), players: [] };
  const d = state.draft;
  const avail = state.players.filter(p => p.active || d.players.includes(p.id));
  const chosen = d.players.map((pid, i) => `<li class="row">
      <span class="pos-badge">${i === 0 ? 'Geber' : i + 1}</span><span class="grow">${esc(playerName(pid))}</span>
      <button class="icon" data-action="draft-up" data-id="${pid}" ${i === 0 ? 'disabled' : ''}>▲</button>
      <button class="icon" data-action="draft-down" data-id="${pid}" ${i === d.players.length - 1 ? 'disabled' : ''}>▼</button>
      <button class="icon" data-action="draft-remove" data-id="${pid}">✕</button></li>`).join('');
  const pick = avail.filter(p => !d.players.includes(p.id)).map(p =>
    `<button class="chip" data-action="draft-add" data-id="${p.id}">${esc(p.name)}</button>`).join('');
  const ok = d.players.length >= 3 && d.players.length <= 5;
  return header('Neuer Spielabend', '#/') + `<main>
    <label class="field">Datum <input type="date" value="${d.date}" data-field="draft-date"></label>
    <h2>Sitzordnung <span class="muted small">(oben = erster Geber, dann reihum)</span></h2>
    <ul class="list">${chosen || '<li class="muted">Spieler unten antippen</li>'}</ul>
    <div class="chips">${pick} <button class="chip outline" data-action="add-player">＋ Neuer Spieler</button></div>
    <p class="muted small">${d.players.length} Spieler gewählt · 3 oder 4 Spieler üblich${d.players.length === 4 ? ' · der Geber setzt aus' : ''}</p>
    <button class="btn primary big" data-action="create-evening" ${ok ? '' : 'disabled'}>Abend starten</button>
  </main>`;
}

// ---------- Spieltisch ----------

function viewEvening(id) {
  const ev = state.evenings.find(e => e.id === id);
  if (!ev) return header('Nicht gefunden', '#/') + '<main><p>Dieser Abend existiert nicht.</p></main>';
  const c = computeEvening(ev, state.settings);
  const n = ev.players.length;

  const head = (label, fn, klass = '') => `<tr class="${klass}"><th class="sticky">${label}</th><th></th>${c.perPlayer.map(p => `<th class="${cls(fn(p))}">${fn(p) === 0 && klass !== 'count' ? '–' : fn(p)}</th>`).join('')}</tr>`;
  const rows = c.games.map(g => {
    const dealerIdx = ev.players.indexOf(g.dealer);
    const cells = ev.players.map((pid, i) => {
      const isSolo = g.soloist === pid;
      return `<td class="${i === dealerIdx ? 'dealer' : ''} ${isSolo ? cls(g.points) : ''}">${isSolo ? g.points : ''}</td>`;
    }).join('');
    const bockMark = g.bock ? '🐐' : '';
    const trig = g.triggers.length || g.bockAdd ? `<span class="trig" title="Bockrunde ausgelöst">+${g.bockAfter}</span>` : (g.bockAfter ? `<span class="muted small">${g.bockAfter}</span>` : '');
    return `<tr data-action="edit-game" data-ev="${ev.id}" data-id="${g.id}" class="${g.soloist ? '' : 'passed'}">
      <td class="sticky nr">${g.nr}</td><td class="bock">${bockMark}${trig}</td>${cells}</tr>`;
  }).join('');

  const bockInfo = c.bockRemaining > 0 ? `<span class="pill bock">🐐 Bock – noch ${c.bockRemaining} Spiel${c.bockRemaining === 1 ? '' : 'e'}</span>` : '';
  const nextInfo = ev.closed ? '<span class="pill">Abgeschlossen</span>' : `<span class="pill">Spiel ${c.nextNr} · Geber: ${esc(playerName(c.nextDealer))}</span>`;

  return header(formatDate(ev.date), '#/', `<button class="icon" data-action="evening-menu" data-id="${ev.id}">⋯</button>`) + `
  <main class="table-main">
    <div class="status">${nextInfo} ${bockInfo}</div>
    <div class="table-wrap">
      <table class="score">
        <thead>
          <tr><th class="sticky"></th><th>Bock</th>${ev.players.map(pid => `<th class="name">${esc(playerName(pid))}</th>`).join('')}</tr>
          ${`<tr class="euro"><th class="sticky">€</th><th></th>${c.perPlayer.map(p => `<th class="${cls(p.cents)}">${formatEuro(p.cents)}</th>`).join('')}</tr>`}
          ${head('Anzahl', p => p.count, 'count')}
          ${head('Summe', p => p.sum, 'sum')}
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <p class="muted small center">Graue Zelle = Geber${n === 4 ? ' (setzt aus)' : ''} · Zeile antippen zum Korrigieren</p>
  </main>
  <footer class="bottombar">
    <button class="btn" data-action="show-settlement" data-id="${ev.id}">Abrechnung</button>
    ${ev.closed ? `<button class="btn" data-action="reopen-evening" data-id="${ev.id}">Wieder öffnen</button>`
      : `<button class="btn primary grow" data-action="new-game" data-id="${ev.id}">＋ Spiel eintragen</button>`}
  </footer>`;
}

// ---------- Spiel-Sheet (Rechner) ----------

function gameSheet(sh) {
  const ev = state.evenings.find(e => e.id === sh.evId);
  const g = sh.game;
  const c = computeEvening({ ...ev, games: sh.isNew ? [...ev.games, g] : ev.games.map(x => x.id === g.id ? g : x) }, state.settings);
  const cg = c.games.find(x => x.id === g.id);
  const n = ev.players.length;
  const dealer = cg.dealer;
  const set = (field, val) => `data-action="g-set" data-field="${field}" data-val="${val}"`;
  const tog = (field, label, disabled = false) => `<button class="chip ${g[field] ? 'on' : ''}" ${set(field, g[field] ? 0 : 1)} ${disabled ? 'disabled' : ''}>${label}</button>`;

  const players = ev.players.map(pid => {
    const isDealer = n === 4 && pid === dealer;
    return `<button class="chip ${g.soloist === pid ? 'on' : ''}" ${set('soloist', pid)} ${isDealer ? 'disabled title="Geber setzt aus"' : ''}>${esc(playerName(pid))}${isDealer ? ' (Geber)' : ''}</button>`;
  }).join('') + `<button class="chip ${g.soloist === null ? 'on' : ''}" ${set('soloist', '')}>Eingepasst</button>`;

  let body = '';
  if (g.soloist) {
    const types = Object.entries(GAME_TYPES).map(([k, t]) =>
      `<button class="chip type ${k} ${g.type === k ? 'on' : ''}" ${set('type', k)}>${t.sym} ${t.name}</button>`).join('');
    const isNull = g.type === 'null';
    const maxSp = g.type === 'grand' ? 4 : 11;
    const bv = baseValue(g);
    const triggers = autoTriggers(g, bv.value, state.settings);
    const pts = finalPoints(g, bv.value, cg.bock, state.settings);
    const calc = isNull ? `Null${g.hand ? ' Hand' : ''}${g.ouvert ? ' Ouvert' : ''} = ${bv.value}`
      : `${GAME_TYPES[g.type].name} ${bv.parts.join(' + ')} = ${bv.base} × ${bv.multiplier} = <b>${bv.value}</b>`;
    const mods = [g.kontra && '× 2 Kontra', g.re && '× 2 Re', cg.bock && '× 2 Bock', !g.won && (state.settings.lostDouble ? '× 2 verloren' : 'verloren')].filter(Boolean).join(' · ');

    body = `
      <h3>Spielart</h3><div class="chips">${types}</div>
      ${isNull ? '' : `<h3>Spitzen</h3><div class="stepper">
        <button class="icon" ${set('spitzen', Math.max(1, Math.abs(g.spitzen) - 1) * Math.sign(g.spitzen || 1))}>−</button>
        <button class="chip ${g.spitzen > 0 ? 'on' : ''}" ${set('spitzen', Math.abs(g.spitzen))}>mit</button>
        <span class="num">${Math.abs(g.spitzen)}</span>
        <button class="chip ${g.spitzen < 0 ? 'on' : ''}" ${set('spitzen', -Math.abs(g.spitzen))}>ohne</button>
        <button class="icon" ${set('spitzen', Math.min(maxSp, Math.abs(g.spitzen) + 1) * Math.sign(g.spitzen || 1))}>＋</button>
      </div>`}
      <h3>Zusätze</h3><div class="chips">
        ${tog('hand', 'Hand')}
        ${isNull ? tog('ouvert', 'Ouvert') : `${tog('schneider', 'Schneider')}${tog('schneiderAngesagt', 'Schn. angesagt')}${tog('schwarz', 'Schwarz')}${tog('schwarzAngesagt', 'Schw. angesagt')}${tog('ouvert', 'Ouvert')}`}
      </div>
      <div class="chips">${tog('kontra', 'Kontra')}${tog('re', 'Re', !g.kontra)}</div>
      <h3>Ergebnis</h3>
      <div class="row">
        <button class="chip big ${g.won ? 'on pos' : ''}" ${set('won', 1)}>Gewonnen</button>
        <button class="chip big ${!g.won ? 'on neg' : ''}" ${set('won', 0)}>Verloren</button>
        ${isNull ? '' : `<label class="augen">Augen <input type="number" inputmode="numeric" min="0" max="120" value="${g.augen ?? ''}" placeholder="–" data-field="g-augen"></label>`}
      </div>
      <h3>Bock</h3>
      <div class="chips">
        <span class="pill ${cg.bock ? 'bock' : ''}">${cg.bock ? '🐐 Dieses Spiel ist ein Bockspiel (×2)' : 'kein Bockspiel'}</span>
        ${triggers.map(t => `<span class="pill trig">🐐 löst Bockrunde aus: ${t}</span>`).join('')}
        <button class="chip ${g.bockAdd ? 'on' : ''}" ${set('bockAdd', g.bockAdd ? 0 : (state.settings.bockRoundSize || n))}>Bockrunde manuell auslösen</button>
      </div>
      <div class="calc">
        <div>${calc}</div>
        ${mods ? `<div class="muted">${mods}</div>` : ''}
        <div class="result ${cls(pts)}">${signed(pts)} Punkte für ${esc(playerName(g.soloist))}</div>
      </div>`;
  } else {
    body = `<p class="muted">Eingepasst – kein Spiel, der Geber wechselt trotzdem.</p>
      <div class="chips"><button class="chip ${g.bockAdd ? 'on' : ''}" ${set('bockAdd', g.bockAdd ? 0 : (state.settings.bockRoundSize || n))}>Bockrunde manuell auslösen</button></div>`;
  }

  const manual = g.mode === 'manual' ? `<p class="warn">Importiertes Spiel mit festem Endwert <b>${g.points}</b>. <button class="link" ${set('mode', 'calc')}>In Rechner umwandeln</button></p>` : '';

  return `<div class="sheet-head">
      <button class="link" data-action="close-sheet">Abbrechen</button>
      <strong>Spiel ${cg.nr} · Geber ${esc(playerName(dealer))}</strong>
      <button class="link strong" data-action="save-game">Sichern</button>
    </div>
    <div class="sheet-body">
      ${manual}
      <h3>Alleinspieler</h3><div class="chips">${players}</div>
      ${g.mode === 'manual' && g.soloist ? `<label class="field">Punkte (Endwert) <input type="number" inputmode="numeric" value="${g.points}" data-field="g-points"></label>` : body}
      <label class="field">Notiz <input type="text" value="${esc(g.note)}" data-field="g-note" placeholder="optional"></label>
      ${sh.isNew ? '' : `<button class="btn danger" data-action="delete-game">Spiel löschen</button>`}
    </div>`;
}

function settlementSheet(sh) {
  const ev = state.evenings.find(e => e.id === sh.evId);
  const c = computeEvening(ev, state.settings);
  const rows = c.perPlayer.map(p => `<tr><td>${esc(playerName(p.id))}</td><td>${p.count}</td><td>${p.won}/${p.lost}</td><td class="${cls(p.sum)}">${p.sum}</td><td>${p.tenths}</td><td class="${cls(p.cents)}"><b>${formatEuro(p.cents)}</b></td></tr>`).join('');
  const payers = c.perPlayer.filter(p => p.cents < 0);
  const takers = c.perPlayer.filter(p => p.cents > 0);
  const pot = payers.reduce((s, p) => s - p.cents, 0);
  const line = (p, verb) => `<li><span class="grow">${esc(playerName(p.id))} ${verb}</span><b class="${cls(p.cents)}">${formatEuro(Math.abs(p.cents))}</b></li>`;
  const text = `Skat ${formatDate(ev.date)}\n` + c.perPlayer.map(p => `${playerName(p.id)}: ${formatEuro(p.cents)} (${p.sum} Pkt, ${p.count} Spiele)`).join('\n');
  return `<div class="sheet-head"><span></span><strong>Abrechnung ${formatDate(ev.date)}</strong><button class="link strong" data-action="close-sheet">Fertig</button></div>
    <div class="sheet-body">
      <table class="plain"><thead><tr><th>Spieler</th><th>Spiele</th><th>G/V</th><th>Punkte</th><th>Zehntel</th><th>Euro</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">1 Punkt = 0,1 Cent · jeder zahlt jedem Mitspieler dessen Zehntel${state.settings.excelRounding ? ' (gerundet wie in der Excel)' : ''}</p>
      <h3>Auf den Tisch legen</h3>
      <ul class="pay">${payers.map(p => line(p, 'legt')).join('') || '<li class="muted">niemand</li>'}</ul>
      <h3>Vom Tisch nehmen ${pot ? `<span class="muted">(${formatEuro(pot)} liegen auf dem Tisch)</span>` : ''}</h3>
      <ul class="pay">${takers.map(p => line(p, 'nimmt')).join('') || '<li class="muted">niemand</li>'}</ul>
      <div class="row">
        <button class="btn" data-action="share" data-text="${esc(text)}">Teilen</button>
        ${ev.closed ? '' : `<button class="btn primary grow" data-action="close-evening" data-id="${ev.id}">Abend abschließen</button>`}
      </div>
    </div>`;
}

function playerSheet(sh) {
  return `<div class="sheet-head"><button class="link" data-action="close-sheet">Abbrechen</button><strong>${sh.id ? 'Spieler bearbeiten' : 'Neuer Spieler'}</strong><button class="link strong" data-action="save-player">Sichern</button></div>
    <div class="sheet-body">
      <label class="field">Name <input type="text" value="${esc(sh.name)}" data-field="p-name" autofocus></label>
      <label class="check"><input type="checkbox" ${sh.active ? 'checked' : ''} data-field="p-active"> Aktiv (in der Auswahl anzeigen)</label>
    </div>`;
}

function menuSheet(sh) {
  const ev = state.evenings.find(e => e.id === sh.evId);
  return `<div class="sheet-head"><span></span><strong>${formatDate(ev.date)}</strong><button class="link strong" data-action="close-sheet">Schließen</button></div>
    <div class="sheet-body">
      <label class="field">Datum <input type="date" value="${ev.date}" data-field="ev-date"></label>
      <label class="field">Bemerkung <input type="text" value="${esc(ev.note ?? '')}" data-field="ev-note"></label>
      <button class="btn danger" data-action="delete-evening" data-id="${ev.id}">Abend löschen</button>
    </div>`;
}

function shareAppSheet() {
  const url = APP_URL;
  return `<div class="sheet-head"><span></span><strong>App weitergeben</strong><button class="link strong" data-action="close-sheet">Fertig</button></div>
    <div class="sheet-body center">
      <p class="muted small">Mitspieler scannen den Code mit der iPhone-Kamera, öffnen den Link in Safari und wählen „Teilen → Zum Home-Bildschirm“.</p>
      <img class="qr" src="icons/qr.svg" alt="QR-Code mit Link zur App">
      <p class="url"><a href="${url}" target="_blank" rel="noopener">${esc(url.replace(/^https?:\/\//, ''))}</a></p>
      <div class="row">
        <button class="btn grow" data-action="copy" data-text="${esc(url)}">Link kopieren</button>
        <button class="btn primary grow" data-action="share" data-text="${esc('Skatliste – unsere Skat-App: ' + url)}" data-url="${esc(url)}">Teilen</button>
      </div>
    </div>`;
}

function renderSheet() {
  const sh = state.sheet;
  if (!sh) return '';
  const kinds = { game: gameSheet, settlement: settlementSheet, player: playerSheet, menu: menuSheet, shareApp: shareAppSheet };
  return `<div class="backdrop" data-action="close-sheet"></div><section class="sheet">${kinds[sh.kind](sh)}</section>`;
}

// ---------- Statistik ----------

function viewStats() {
  const agg = {};
  const years = {};
  for (const ev of state.evenings) {
    const c = computeEvening(ev, state.settings);
    const y = ev.date.slice(0, 4);
    for (const p of c.perPlayer) {
      const a = agg[p.id] ??= { evenings: 0, games: 0, won: 0, lost: 0, sum: 0, cents: 0, best: null };
      a.evenings++; a.games += p.count; a.won += p.won; a.lost += p.lost; a.sum += p.sum; a.cents += p.cents;
      years[y] ??= {}; years[y][p.id] = (years[y][p.id] ?? 0) + p.cents;
    }
    for (const g of c.games) {
      if (!g.soloist) continue;
      const a = agg[g.soloist];
      if (!a.best || g.points > a.best.points) a.best = { points: g.points, date: ev.date, desc: describeGame(g) };
    }
  }
  const ids = Object.keys(agg).sort((a, b) => agg[b].cents - agg[a].cents);
  const rows = ids.map(id => {
    const a = agg[id];
    const quote = a.won + a.lost ? Math.round(100 * a.won / (a.won + a.lost)) + ' %' : '–';
    return `<tr><td>${esc(playerName(id))}</td><td>${a.evenings}</td><td>${a.games}</td><td>${quote}</td><td class="${cls(a.sum)}">${a.sum}</td><td class="${cls(a.cents)}"><b>${formatEuro(a.cents)}</b></td></tr>`;
  }).join('');
  const yearIds = ids;
  const yrows = Object.keys(years).sort().reverse().map(y =>
    `<tr><td>${y}</td>${yearIds.map(id => `<td class="${cls(years[y][id] ?? 0)}">${years[y][id] != null ? formatEuro(years[y][id]) : ''}</td>`).join('')}</tr>`).join('');
  const best = ids.filter(id => agg[id].best).map(id => `<li>${esc(playerName(id))}: <b>${agg[id].best.points}</b> (${esc(agg[id].best.desc)}, ${formatDate(agg[id].best.date)})</li>`).join('');
  const totalGames = state.evenings.reduce((s, e) => s + e.games.length, 0);
  return header('Statistik', '#/') + `<main>
    <p class="muted">${state.evenings.length} Abende · ${totalGames} Spiele</p>
    <div class="table-wrap"><table class="plain"><thead><tr><th>Spieler</th><th>Abende</th><th>Spiele</th><th>Siegquote</th><th>Punkte</th><th>Gesamt</th></tr></thead><tbody>${rows}</tbody></table></div>
    <h2>Pro Jahr</h2>
    <div class="table-wrap"><table class="plain"><thead><tr><th>Jahr</th>${yearIds.map(id => `<th>${esc(playerName(id))}</th>`).join('')}</tr></thead><tbody>${yrows}</tbody></table></div>
    <h2>Höchstes Spiel</h2><ul class="plain-list">${best}</ul>
  </main>`;
}

// ---------- Einstellungen ----------

function updateView() {
  const { status, version, message } = state.update;
  const busy = status === 'checking' || status === 'installing';
  return `<h2>App-Version</h2>
    <p>Installierte Version: <strong>${esc(APP_VERSION)}</strong></p>
    <button class="btn" data-action="check-update" ${busy ? 'disabled' : ''}>${status === 'checking' ? 'Prüfe …' : 'Auf Update prüfen'}</button>
    ${status === 'available' || status === 'installing' ? `<button class="btn primary" data-action="install-update" ${busy ? 'disabled' : ''}>${status === 'installing' ? 'Update wird installiert …' : `Update auf ${esc(version)} installieren`}</button>` : ''}
    <p class="muted small" role="status">${esc(message)}</p>`;
}

function renderUpdate() {
  const section = document.getElementById('app-version');
  if (section) section.innerHTML = updateView();
}

function viewSettings() {
  const s = state.settings;
  const players = state.players.map(p => `<li class="row" data-action="edit-player" data-id="${p.id}"><span class="grow ${p.active ? '' : 'muted'}">${esc(p.name)}</span><span class="muted small">${p.active ? '' : 'inaktiv'} ›</span></li>`).join('');
  const sel = (key, opts) => `<select data-setting="${key}">${opts.map(([v, l]) => `<option value="${v}" ${String(s[key]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return header('Einstellungen', '#/') + `<main>
    <h2>Spieler</h2>
    <ul class="list">${players}</ul>
    <button class="btn" data-action="add-player">＋ Neuer Spieler</button>

    <h2>Regeln</h2>
    <label class="setting">Verlorenes Spiel zählt doppelt ${sel('lostDouble', [[true, 'Ja'], [false, 'Nein']])}</label>
    <label class="setting">Bockrunde = Anzahl Spiele ${sel('bockRoundSize', [[0, 'Spieleranzahl'], [3, '3'], [4, '4'], [5, '5']])}</label>
    <label class="setting">Bock ab einfachem Spielwert ${sel('bockValueThreshold', [[0, 'aus'], [72, '≥ 72'], [96, '≥ 96'], [100, '≥ 100'], [120, '≥ 120']])}</label>
    <label class="setting">Bock bei 60 Augen ${sel('bockOnSixty', [[true, 'Ja'], [false, 'Nein']])}</label>
    <label class="setting">Bock bei Kontra ${sel('bockKontra', [['lost', 'wenn Alleinspieler Kontra-Spiel verliert'], ['always', 'bei jedem Kontra'], ['off', 'nie']])}</label>
    <label class="setting">Zehntel runden (wie Excel) ${sel('excelRounding', [[true, 'Ja'], [false, 'Nein, exakt']])}</label>

    <h2>Daten</h2>
    <div class="row wrap">
      <button class="btn" data-action="export">Sicherung exportieren (JSON)</button>
      <label class="btn">Sicherung importieren <input type="file" accept="application/json,.json" data-field="import-file" hidden></label>
    </div>
    <p class="muted small">${state.evenings.length} Abende · ${state.evenings.reduce((s, e) => s + e.games.length, 0)} Spiele gespeichert. Die Daten liegen nur auf diesem Gerät – regelmäßig exportieren!</p>
    <button class="btn danger" data-action="wipe">Alle Daten löschen</button>

    <h2>App weitergeben</h2>
    <button class="btn" data-action="share-app">📱 QR-Code &amp; Link für Mitspieler anzeigen</button>
    <section id="app-version">${updateView()}</section>
  </main>`;
}

// ---------- Aktionen ----------

function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2200);
}

function compareVersions(a, b) {
  const parse = value => {
    if (typeof value !== 'string' || !/^\d+\.\d+\.\d+$/.test(value)) throw new Error('Ungültige Versionsangabe auf dem Server');
    const parts = value.split('.').map(Number);
    if (!parts.every(Number.isSafeInteger)) throw new Error('Ungültige Versionsangabe auf dem Server');
    return parts;
  };
  const left = parse(a), right = parse(b);
  for (let i = 0; i < left.length; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

async function checkUpdate() {
  state.update = { status: 'checking', version: null, message: 'Suche nach einer neueren Version …' };
  renderUpdate();
  try {
    const response = await fetch(`version.json?check=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Server antwortet mit HTTP ${response.status}`);
    const data = await response.json();
    const comparison = compareVersions(data?.version, APP_VERSION);
    state.update = comparison > 0
      ? { status: 'available', version: data.version, message: `Version ${data.version} ist verfügbar.` }
      : { status: 'current', version: null, message: comparison < 0 ? 'Auf dem Server liegt eine ältere Version.' : 'Die App ist auf dem neuesten Stand.' };
  } catch (error) {
    console.error('Versionsprüfung fehlgeschlagen:', error);
    state.update = { status: 'error', version: null, message: `Versionsprüfung fehlgeschlagen: ${error.message}` };
  }
  renderUpdate();
}

function waitForActivation(worker) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Die Aktivierung dauert zu lange. Bitte erneut versuchen.')), 30000);
    function finish(error) {
      clearTimeout(timer);
      worker.removeEventListener('statechange', check);
      if (error) reject(error); else resolve();
    }
    function check() {
      if (worker.state === 'activated') finish();
      else if (worker.state === 'redundant') finish(new Error('Das Update konnte nicht aktiviert werden.'));
    }
    worker.addEventListener('statechange', check);
    check();
  });
}

function workerVersion(worker) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error('Die installierte App-Version konnte nicht überprüft werden.'));
    }, 5000);
    channel.port1.onmessage = event => {
      clearTimeout(timer);
      channel.port1.close();
      resolve(event.data);
    };
    worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}

async function installUpdate() {
  const version = state.update.version;
  state.update = { status: 'installing', version, message: 'Das Update wird geladen …' };
  renderUpdate();
  try {
    if (!('serviceWorker' in navigator)) throw new Error('Dieser Browser unterstützt keine Offline-Updates.');
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration) throw new Error('Die Offline-App ist noch nicht bereit. Bitte die App neu öffnen.');
    await registration.update();
    const worker = registration.installing || registration.waiting || registration.active;
    if (!worker) throw new Error('Das Update konnte nicht geladen werden.');
    if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
    await waitForActivation(worker);
    const installed = await workerVersion(registration.active || worker);
    if (compareVersions(installed, version) < 0) throw new Error('Die neue Version ist auf dem Server noch nicht vollständig verfügbar.');
    location.reload();
  } catch (error) {
    console.error('Update fehlgeschlagen:', error);
    state.update = { status: 'available', version, message: `Update fehlgeschlagen: ${error.message}` };
    renderUpdate();
  }
}

function applyImplications(g, field) {
  if (g.type === 'null') return;
  if (field === 'schneiderAngesagt' && g.schneiderAngesagt) { g.hand = true; g.schneider = true; }
  if (field === 'schwarz' && g.schwarz) g.schneider = true;
  if (field === 'schwarzAngesagt' && g.schwarzAngesagt) { g.hand = true; g.schneider = true; g.schneiderAngesagt = true; g.schwarz = true; }
  if (field === 'ouvert' && g.ouvert) { g.hand = true; g.schneider = true; g.schneiderAngesagt = true; g.schwarz = true; g.schwarzAngesagt = true; }
  if (field === 'hand' && !g.hand) { g.schneiderAngesagt = false; g.schwarzAngesagt = false; g.ouvert = false; }
  if (field === 'schneider' && !g.schneider) { g.schneiderAngesagt = false; g.schwarz = false; g.schwarzAngesagt = false; g.ouvert = false; }
  if (field === 'kontra' && !g.kontra) g.re = false;
  if (field === 'augen' && g.augen != null) {
    g.won = g.augen >= 61;
    g.schneider = g.augen >= 90 || g.augen <= 30;
    if (!g.schneider) { g.schwarz = false; }
  }
}

const actions = {
  'check-update': checkUpdate,
  'install-update': installUpdate,
  'start-new': () => { state.draft = null; },
  'draft-add': d => { state.draft.players.push(d.id); render(); },
  'draft-remove': d => { state.draft.players = state.draft.players.filter(x => x !== d.id); render(); },
  'draft-up': d => { const a = state.draft.players, i = a.indexOf(d.id); [a[i - 1], a[i]] = [a[i], a[i - 1]]; render(); },
  'draft-down': d => { const a = state.draft.players, i = a.indexOf(d.id); [a[i + 1], a[i]] = [a[i], a[i + 1]]; render(); },
  'create-evening': async () => {
    const ev = { id: uid(), date: state.draft.date, players: [...state.draft.players], games: [], note: '', closed: false, created: new Date().toISOString() };
    await saveEvening(ev);
    state.draft = null;
    location.hash = `#/evening/${ev.id}`;
  },
  'new-game': d => {
    state.sheet = { kind: 'game', evId: d.id, isNew: true, game: newGame() };
    render();
  },
  'edit-game': d => {
    const ev = state.evenings.find(e => e.id === d.ev);
    const g = ev.games.find(x => x.id === d.id);
    state.sheet = { kind: 'game', evId: ev.id, isNew: false, game: JSON.parse(JSON.stringify(g)) };
    render();
  },
  'g-set': d => {
    const g = state.sheet.game;
    const numeric = ['spitzen', 'bockAdd'];
    const bools = ['hand', 'schneider', 'schneiderAngesagt', 'schwarz', 'schwarzAngesagt', 'ouvert', 'kontra', 're', 'won'];
    if (d.field === 'soloist') g.soloist = d.val || null;
    else if (numeric.includes(d.field)) g[d.field] = Number(d.val);
    else if (bools.includes(d.field)) g[d.field] = d.val === '1';
    else g[d.field] = d.val;
    if (d.field === 'type' && g.type === 'grand' && Math.abs(g.spitzen) > 4) g.spitzen = 4 * Math.sign(g.spitzen);
    if (d.field === 'type' && g.type === 'null') { g.schneider = g.schneiderAngesagt = g.schwarz = g.schwarzAngesagt = false; }
    applyImplications(g, d.field);
    render();
  },
  'save-game': async () => {
    const sh = state.sheet;
    const ev = state.evenings.find(e => e.id === sh.evId);
    if (sh.isNew) ev.games.push(sh.game);
    else ev.games = ev.games.map(x => x.id === sh.game.id ? sh.game : x);
    await saveEvening(ev);
    state.sheet = null;
    render();
    toast(sh.isNew ? 'Spiel eingetragen' : 'Spiel geändert');
  },
  'delete-game': async () => {
    if (!confirm('Dieses Spiel löschen? Die Nummerierung rückt nach.')) return;
    const ev = state.evenings.find(e => e.id === state.sheet.evId);
    ev.games = ev.games.filter(x => x.id !== state.sheet.game.id);
    await saveEvening(ev);
    state.sheet = null; render();
  },
  'show-settlement': d => { state.sheet = { kind: 'settlement', evId: d.id }; render(); },
  'close-evening': async d => {
    const ev = state.evenings.find(e => e.id === d.id);
    ev.closed = true; await saveEvening(ev); state.sheet = null; render(); toast('Abend abgeschlossen');
  },
  'reopen-evening': async d => {
    const ev = state.evenings.find(e => e.id === d.id);
    ev.closed = false; await saveEvening(ev); render();
  },
  'evening-menu': d => { state.sheet = { kind: 'menu', evId: d.id }; render(); },
  'delete-evening': async d => {
    if (!confirm('Diesen Spielabend mit allen Spielen löschen?')) return;
    await db.del('evenings', d.id);
    state.evenings = state.evenings.filter(e => e.id !== d.id);
    state.sheet = null; location.hash = '#/';
  },
  'share': async d => {
    try {
      if (navigator.share) await navigator.share(d.url ? { title: 'Skatliste', text: d.text, url: d.url } : { text: d.text });
      else { await navigator.clipboard.writeText(d.text); toast('In Zwischenablage kopiert'); }
    } catch { /* abgebrochen */ }
  },
  'copy': async d => {
    try { await navigator.clipboard.writeText(d.text); toast('Link kopiert'); } catch { toast('Kopieren nicht möglich'); }
  },
  'share-app': () => { state.sheet = { kind: 'shareApp' }; render(); },
  'close-sheet': () => { state.sheet = null; render(); },
  'add-player': () => { state.sheet = { kind: 'player', id: null, name: '', active: true }; render(); },
  'edit-player': d => { const p = state.players.find(x => x.id === d.id); state.sheet = { kind: 'player', ...p }; render(); },
  'save-player': async () => {
    const sh = state.sheet;
    const name = sh.name.trim();
    if (!name) return toast('Bitte Namen eingeben');
    const p = { id: sh.id || name.toLowerCase().replace(/[^a-z0-9äöü]/g, '') || uid(), name, active: sh.active };
    if (!sh.id && state.players.some(x => x.id === p.id)) p.id = uid();
    await db.put('players', p);
    const i = state.players.findIndex(x => x.id === p.id);
    if (i >= 0) state.players[i] = p; else state.players.push(p);
    if (state.draft && !sh.id) state.draft.players.push(p.id);
    state.sheet = null; render();
  },
  'export': () => {
    const data = { version: 1, exported: new Date().toISOString(), players: state.players, settings: state.settings, evenings: state.evenings };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `skatliste-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  'wipe': async () => {
    if (!confirm('Wirklich ALLE Abende, Spieler und Einstellungen löschen?')) return;
    await Promise.all(['players', 'evenings', 'settings'].map(db.clear));
    await load(); render();
  },
};

async function importData(data) {
  const existingPlayers = new Set(state.players.map(p => p.id));
  const newPlayers = (data.players || []).filter(p => !existingPlayers.has(p.id));
  if (newPlayers.length) { await db.putMany('players', newPlayers); state.players.push(...newPlayers); }
  const evenings = (data.evenings || []).map(ev => ({ note: '', closed: true, ...ev }));
  await db.putMany('evenings', evenings);
  if (data.settings) {
    for (const [k, v] of Object.entries(data.settings)) if (k in DEFAULT_SETTINGS) await saveSetting(k, v);
  }
  await load();
  return evenings.length;
}

$app.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  if (el.tagName !== 'A') e.preventDefault();
  fn(el.dataset, el);
});

$app.addEventListener('change', async e => {
  const el = e.target;
  if (el.dataset.setting) {
    let v = el.value;
    if (v === 'true') v = true; else if (v === 'false') v = false; else if (!isNaN(v) && v !== '') v = Number(v);
    await saveSetting(el.dataset.setting, v); render(); return;
  }
  if (el.dataset.field === 'import-file' && el.files[0]) {
    try {
      const n = await importData(JSON.parse(await el.files[0].text()));
      toast(`${n} Abende importiert`); render();
    } catch (err) { toast('Datei ungültig: ' + err.message); }
    return;
  }
  if (el.dataset.field === 'ev-date' || el.dataset.field === 'ev-note') {
    const ev = state.evenings.find(x => x.id === state.sheet.evId);
    if (el.dataset.field === 'ev-date') ev.date = el.value; else ev.note = el.value;
    await saveEvening(ev);
    state.evenings.sort((a, b) => b.date.localeCompare(a.date));
    return;
  }
});

$app.addEventListener('input', e => {
  const el = e.target;
  const f = el.dataset.field;
  if (!f) return;
  if (f === 'draft-date') state.draft.date = el.value;
  else if (f === 'g-augen') {
    const g = state.sheet.game;
    g.augen = el.value === '' ? null : Math.max(0, Math.min(120, Number(el.value)));
    applyImplications(g, 'augen');
    const pos = el.selectionStart;
    render();
    const again = document.querySelector('[data-field="g-augen"]');
    if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch { /* number input */ } }
  }
  else if (f === 'g-points') state.sheet.game.points = Number(el.value) || 0;
  else if (f === 'g-note') state.sheet.game.note = el.value;
  else if (f === 'p-name') state.sheet.name = el.value;
  else if (f === 'p-active') state.sheet.active = el.checked;
});

window.addEventListener('hashchange', () => { state.sheet = null; render(); });

(async function init() {
  await load();
  db.persistStorage();
  render();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(error => console.error('Offline-App konnte nicht registriert werden:', error));
  }
})();
