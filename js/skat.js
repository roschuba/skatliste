// Reiner Rechenkern ohne UI: Spielwert, Bock-Zähler, Abrechnung.

export const GAME_TYPES = {
  kreuz: { name: 'Kreuz', sym: '♣', base: 12 },
  pik:   { name: 'Pik',   sym: '♠', base: 11 },
  herz:  { name: 'Herz',  sym: '♥', base: 10 },
  karo:  { name: 'Karo',  sym: '♦', base: 9 },
  grand: { name: 'Grand', sym: 'G', base: 24 },
  null:  { name: 'Null',  sym: 'N', base: null },
};

export const NULL_VALUES = { plain: 23, hand: 35, ouvert: 46, handOuvert: 59 };

export const DEFAULT_SETTINGS = {
  lostDouble: true,          // verlorenes Spiel zählt doppelt
  bockRoundSize: 0,          // 0 = Spieleranzahl
  bockValueThreshold: 100,   // einfacher Spielwert >= X löst Bockrunde aus
  bockOnSixty: true,         // 60 Augen löst Bockrunde aus
  bockKontra: 'lost',        // 'lost' = Alleinspieler verliert Kontra-Spiel | 'always' | 'off'
  excelRounding: true,       // Zehntel runden wie in der Excel
};

export function uid() {
  return (crypto.randomUUID && crypto.randomUUID()) || Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function newGame(overrides = {}) {
  return {
    id: uid(),
    mode: 'calc',          // 'calc' = per Rechner, 'manual' = Endwert eingetippt / importiert
    soloist: null,         // Spieler-ID oder null = eingepasst
    type: 'grand',
    spitzen: 1,
    hand: false,
    schneider: false,
    schneiderAngesagt: false,
    schwarz: false,
    schwarzAngesagt: false,
    ouvert: false,
    kontra: false,
    re: false,
    won: true,
    augen: null,
    bockAdd: 0,            // manuell ausgelöste zusätzliche Bockspiele
    points: 0,             // bei mode 'manual' der Endwert
    note: '',
    ...overrides,
  };
}

export function roundHalfAway(x) {
  return Math.sign(x) * Math.round(Math.abs(x));
}

// Einfacher Spielwert ohne Bock, Kontra und Verlust-Verdopplung.
export function baseValue(g) {
  if (g.type === 'null') {
    const value = g.hand && g.ouvert ? NULL_VALUES.handOuvert
      : g.hand ? NULL_VALUES.hand
      : g.ouvert ? NULL_VALUES.ouvert
      : NULL_VALUES.plain;
    return { base: value, multiplier: 1, value, parts: [] };
  }
  const parts = [`${g.spitzen >= 0 ? 'mit' : 'ohne'} ${Math.abs(g.spitzen)}`, 'Spiel'];
  let multiplier = Math.abs(g.spitzen) + 1;
  for (const [key, label] of [
    ['hand', 'Hand'], ['schneider', 'Schneider'], ['schneiderAngesagt', 'angesagt'],
    ['schwarz', 'Schwarz'], ['schwarzAngesagt', 'angesagt'], ['ouvert', 'Ouvert'],
  ]) {
    if (g[key]) { multiplier += 1; parts.push(label); }
  }
  const base = GAME_TYPES[g.type].base;
  return { base, multiplier, value: base * multiplier, parts };
}

export function describeGame(g) {
  if (g.mode === 'manual') return g.note || 'Endwert aus Excel';
  const t = GAME_TYPES[g.type];
  if (g.type === 'null') {
    return ['Null', g.hand && 'Hand', g.ouvert && 'Ouvert'].filter(Boolean).join(' ');
  }
  const { parts } = baseValue(g);
  const extras = [g.kontra && 'Kontra', g.re && 'Re'].filter(Boolean);
  return [t.name, ...parts.filter(p => p !== 'Spiel'), ...extras].join(' ');
}

export function autoTriggers(g, value, settings) {
  if (g.mode !== 'calc' || !g.soloist) return [];
  const t = [];
  if (settings.bockValueThreshold > 0 && value >= settings.bockValueThreshold) t.push(`Spielwert ≥ ${settings.bockValueThreshold}`);
  if (settings.bockOnSixty && g.augen === 60) t.push('60 Augen');
  // Kontra gibt immer ein Gegenspieler; "verlorenes Kontra" = Alleinspieler verliert das Kontra-Spiel.
  if (g.kontra && (settings.bockKontra === 'always' || (settings.bockKontra === 'lost' && !g.won))) t.push('Kontra verloren');
  return t;
}

export function finalPoints(g, value, bock, settings) {
  let v = value;
  if (g.kontra) v *= 2;
  if (g.re) v *= 2;
  if (bock) v *= 2;
  if (!g.won) v *= settings.lostDouble ? -2 : -1;
  return v;
}

// Berechnet alles Abgeleitete eines Abends: Geber, Bock, Punkte, Summen, Euro, Abrechnung.
export function computeEvening(evening, settings) {
  const n = evening.players.length;
  const roundSize = settings.bockRoundSize > 0 ? settings.bockRoundSize : n;
  let counter = 0;

  const games = evening.games.map((g, i) => {
    const nr = i + 1;
    const dealer = evening.players[(nr - 1) % n];
    const playing = !!g.soloist;
    const bock = playing && counter > 0;
    let value = null, points = 0, triggers = [];
    if (g.mode === 'manual') {
      points = playing ? g.points : 0;
    } else if (playing) {
      value = baseValue(g).value;
      triggers = autoTriggers(g, value, settings);
      points = finalPoints(g, value, bock, settings);
    }
    if (bock) counter -= 1;
    counter = Math.max(0, counter + triggers.length * roundSize + (g.bockAdd || 0));
    return { ...g, nr, dealer, bock, value, points, triggers, bockAfter: counter };
  });

  const perPlayer = evening.players.map(pid => {
    const own = games.filter(g => g.soloist === pid);
    const sum = own.reduce((s, g) => s + g.points, 0);
    return { id: pid, count: own.length, sum, won: own.filter(g => g.points > 0).length, lost: own.filter(g => g.points < 0).length };
  });

  // Excel-Logik: jeder zahlt jedem Mitspieler dessen Zehntel (1 Punkt = 0,1 Cent).
  const tenths = perPlayer.map(p => settings.excelRounding ? roundHalfAway(p.sum / 10) : p.sum / 10);
  const total = tenths.reduce((a, b) => a + b, 0);
  perPlayer.forEach((p, i) => { p.tenths = tenths[i]; p.cents = n * tenths[i] - total; });

  const nextNr = games.length + 1;
  return {
    games, perPlayer,
    bockRemaining: counter,
    nextDealer: evening.players[(nextNr - 1) % n],
    nextNr,
  };
}

export function formatEuro(cents) {
  return (cents / 100).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
}

export function formatDate(iso) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
