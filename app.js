import {
  CELL,
  FILTERS,
  LINEUP_GAMES,
  MIN_ROUNDS,
  NEAR,
  SETUPS,
  bestAgainst,
  count,
  countCells,
  listHabits,
  middleOf,
  nearSite,
  operatorOptions,
  operatorTeam,
  operatorUsers,
  opponentsOf,
  options,
  othersOf,
  pct,
  plural,
  project,
  projectSquare,
  scoutTeam,
  title,
} from './logic.js';

const $ = id => document.getElementById(id);
const PAGE = 12;
const VIEWS = ['scout', 'habits', 'operator', 'cloud9', 'method'];
const SCOPES = { own: 'Cloud9 players', opponents: 'Opponents they faced' };
const LEVEL_TEXT = {
  confirmed: ['Confirmed', 'Picked from earlier games, then seen again in later games more often than chance would explain, in all six ways we measured it.'],
  weak: ['Weak', 'Tested in later games and did not pass all six ways. Do not rely on these.'],
  count: ['Count only', `Not tested: too few rounds or games, no square used often enough, or used on attack. Just a count, with no claim. Listed from ${MIN_ROUNDS} rounds up.`],
};
const FILTER_TEXT = {
  league: 'League',
  team: 'Team',
  player: 'Player',
  map: 'Map',
  agent: 'Agent',
  side: 'Side',
  ability: 'Ability',
  patch: 'Patch'
};
const HEAT = [[0.4, '#0d366b'], [0.2, '#1b5fc1'], [0.1, '#5a94df'], [0.05, '#9cc2f0'], [0, '#cfe1f7']];
const HEAT_TEXT = ['40% or more', '20-40%', '10-20%', '5-10%', 'under 5%'];

const state = { view: 'scout', team: null, scope: 'own', filters: {}, picked: null, open: new Set(), opMap: null };
let data, opponents;
const inScope = {
  own: h => data.cloud9.includes(h.team),
  opponents: h => opponents.has(h.player) && !data.cloud9.includes(h.team),
};

/** Small element builder. Text always goes in as text, never as HTML. */
function el(tag, props = {}, ...kids) {
  const svg = ['svg', 'g', 'path', 'rect', 'circle', 'text'].includes(tag);
  const node = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v != null && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat(Infinity).filter(k => k != null));
  return node;
}

const nameOf = {
  league: i => data.leagues[i].name,
  team: i => data.teams[i].name,
  player: i => data.players[i].name,
  map: i => title(data.maps[i].name),
  agent: i => title(data.agents[i] || 'Unknown'),
  side: i => ['Defense', 'Attack'][i],
  ability: i => title(data.abilities[i].id),
  patch: i => data.patches[i],
};
const place = (map, point) => {
  const s = nearSite(data.maps[map], point);
  return s ? `about ${Math.round(s.metres)} m from ${s.letter}` : '';
};
const signed = v => `${v < 0 ? '\u2212' : '+'}${Math.abs(100 * v).toFixed(1)}`;
const share = (x, n) => (n ? pct(x / n) : 'none');
const SIDES = ['Defense', 'Attack'];
const badge = level => el('span', { class: `badge ${level}`, 'aria-hidden': 'true' });
const rate = r => `${pct(r.x / r.n)}, margin ${pct(r.ci[0])}-${pct(r.ci[1])}`;

// Claim

function drawClaim() {
  const [gc, vct] = data.leagues, [same, moved, mate] = gc.source, lo = -0.03, hi = 0.14;
  const left = v => `${100 * (v - lo) / (hi - lo)}%`;
  $('claim-text').textContent = `Players tend to keep their own spots for traps, cameras and turrets, even after changing team. Teammates on the same agent share them only a little.`;
  const line = (s, name, note) => el('div', { class: 'line' },
    el('div', { class: 'name' }, name, el('small', {}, note)),
    el('div', { class: 'track', style: `--zero:${left(0)}` }, el('i', {
      class: 'span',
      style: `left:${left(s.lo)};width:${100 * (s.hi - s.lo) / (hi - lo)}%`
    }), el('i', { class: 'dot', style: `left:${left(s.diff)}` })),
    el('div', { class: 'value' }, `${signed(s.diff)} points`, el('small', {}, `${signed(s.lo)} to ${signed(s.hi)}`)));
  const low = Math.min(...gc.ways.map(w => w.source[1].diff)), high = Math.max(...gc.ways.map(w => w.source[1].diff));
  $('evidence').replaceChildren(
    el('div', { class: 'evidence' },
      line(same, 'Same player, same team', plural(same.players, 'player')),
      line(moved, 'Same player, new team', plural(moved.players, 'player')),
      line(mate, 'Teammate, same agent', plural(mate.players, 'player'))),
    el('figcaption', {}, `How much more often two setups share the same 5 m square than setups from unrelated players on the same map and ability. Bars are 95% margins; the line is zero. Measured six ways, the middle row stays between ${signed(low)} and ${signed(high)} and always above zero. ${gc.name}, ${gc.series} series. In ${vct.name} the first and last rows look alike (${signed(vct.source[0].diff)} and ${signed(vct.source[2].diff)}), but no player there changed team.`));
}

// Filters

function drawFilters() {
  const operator = state.view === 'operator', focused = document.activeElement?.id;
  const open = operator ? operatorOptions(data, state.filters) : options(data, SETUPS, state.filters, state.view === 'cloud9' ? inScope[state.scope] : undefined);
  const fields = FILTERS.map(f => {
    const off = operator && f === 'ability';
    const values = [...open[f]].filter(v => nameOf[f](v) !== 'Unknown').sort((a, b) => (f === 'side' || f === 'league' ? a - b : String(nameOf[f](a)).localeCompare(String(nameOf[f](b)), 'en', { numeric: true })));
    const box = el('select', {
        id: `f-${f}`,
        disabled: off,
        class: state.filters[f] != null && !off ? 'on' : null,
        onchange: e => setFilter(f, e.target.value)
      },
      el('option', { value: '' }, off ? 'Not used here' : 'All'), values.map(v => el('option', { value: v }, nameOf[f](v))));
    box.value = off ? '' : state.filters[f] ?? '';
    return el('label', { for: `f-${f}` }, FILTER_TEXT[f], box);
  });
  const none = !Object.keys(state.filters).length;
  $('filters').replaceChildren(...fields, el('button', {
    type: 'button',
    class: 'plain',
    id: 'clear',
    disabled: none,
    onclick: () => {
      state.filters = {};
      state.picked = null;
      draw();
      $('f-league').focus();
    }
  }, 'Clear filters'));
  if (focused?.startsWith('f-')) $(focused).focus();
}

function setFilter(f, value) {
  if (value === '') delete state.filters[f];
  else state.filters[f] = Number(value);
  draw();
}

// Lists

/** One tab stop per list; arrow keys move and select. */
function rowButton(key, picked, content, label) {
  return el('button', {
    type: 'button',
    class: 'row',
    'data-key': key,
    'aria-pressed': String(key === picked),
    'aria-label': label,
    tabindex: key === picked ? 0 : -1,
    onclick: () => pick(key)
  }, content);
}

function pick(key, focus = false) {
  state.picked = key;
  draw();
  const row = [...document.querySelectorAll('.row')].find(r => r.dataset.key === key);
  if (focus || document.activeElement === document.body) row?.focus({ preventScroll: !focus });
  if (!focus && matchMedia('(max-width: 980px)').matches) $('detail').scrollIntoView({ block: 'start' });
}

$('list').addEventListener('keydown', e => {
  const rows = [...document.querySelectorAll('.row')], i = rows.indexOf(document.activeElement);
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
  if (i < 0 || to === undefined) return;
  e.preventDefault();
  if (rows[to]) pick(rows[to].dataset.key, true);
});

function limited(id, items, render) {
  const shown = state.open.has(id) || id === 'confirmed' ? items : items.slice(0, PAGE), rest = items.length - shown.length;
  return [...shown.map(render), rest ? el('button', {
    type: 'button', class: 'plain more', onclick: () => {
      state.open.add(id);
      draw();
    }
  }, `Show ${count(rest)} more`) : null];
}

function habitRow(h) {
  const who = nameOf.player(h.player),
    what = `${nameOf.map(h.map)}, ${nameOf.ability(h.ability).toLowerCase()}${h.side ? ' on attack' : ''}`;
  const t = h.test ?? h.selection, rounds = `${t.x} of ${plural(t.n, 'round')}, ${plural(t.games, h.test ? 'later game' : 'game')}`;
  const left = el('span', {}, el('b', {}, who), ` ${what}`, el('small', { class: 'num' }, h.test ? rounds : `${nameOf.team(h.team)}, ${place(h.map, h.point)}`));
  if (!h.test) return rowButton(h.key, state.picked, [left, el('span', { class: 'num' }, `${t.x} of ${plural(t.n, 'round')}`, el('small', {}, plural(t.games, 'game')))], `${who}, ${what}, ${rounds}, count only`);
  const { ci, others } = h.test, own = t.x / t.n, base = others.x / others.n;
  const bar = el('span', { class: 'bar' },
    el('i', { class: 'span', style: `left:${100 * ci[0]}%;width:${100 * (ci[1] - ci[0])}%` }), el('i', {
      class: 'others',
      style: `left:${100 * base}%`
    }), el('i', { class: 'dot', style: `left:${100 * own}%` }));
  const right = el('span', {}, bar, el('small', { class: 'num' }, `${pct(own)} (${pct(ci[0])}-${pct(ci[1])}), others ${pct(base)}`));
  return rowButton(h.key, state.picked, [left, right], `${who}, ${what}, ${rounds}, ${pct(own)}, margin ${pct(ci[0])} to ${pct(ci[1])}, others ${pct(base)}, ${h.level}`);
}

function drawHabits(list) {
  if (!list.some(h => h.key === state.picked)) state.picked = list[0]?.key ?? null;
  const groups = [['confirmed', 'confirmed'], ['weak', 'weak'], ['count', 'count', 0], ['count-attack', 'count', 1]];
  const parts = groups.map(([id, level, side]) => {
    const items = list.filter(h => h.level === level && (side === undefined || h.side === side));
    if (!items.length) return null;
    const [name, text] = LEVEL_TEXT[level];
    return el('div', { class: 'level' },
      el('h2', {}, badge(level), `${name}${side === undefined ? '' : side ? ', attack' : ', defense'} (${count(items.length)})`),
      side && list.some(h => h.level === 'count' && !h.side) ? null : el('p', {}, text),
      level === 'count' ? null : el('p', {
        class: 'key',
        'aria-hidden': 'true'
      }, el('span', {}, 'Player'), el('span', { class: 'k-span' }, '95% margin'), el('span', { class: 'k-others' }, 'Other players')),
      limited(id, items, habitRow));
  });
  $('list').replaceChildren(...(list.length ? parts.filter(Boolean) : [emptyNote('No habits match these filters.')]));
  drawHabitDetail(list.find(h => h.key === state.picked));
}

const emptyNote = text => el('p', { class: 'empty' }, `${text} Set one of the filters back to "All", or clear them.`);

// Maps

const outlines = new Map();

function outline(i) {
  if (!outlines.has(i)) {
    const m = data.maps[i];
    let path = '', box = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < m.outline.length; k += 2) {
      const [x, y, s] = projectSquare(m.turn, m.outline[k], m.outline[k + 1], 2);
      path += `M${x} ${y}h${s}v${s}h-${s}z`;
      box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + s), Math.max(box[3], y + s)];
    }
    outlines.set(i, { path, box });
  }
  return outlines.get(i);
}

/** The bare map: shape, plant areas and which end is whose. `layers` go between the floor and the letters, `marks` on top. */
function mapFrame(i, label, layers, marks) {
  const m = data.maps[i], { path, box } = outline(i), pad = 9, mid = (box[0] + box[2]) / 2;
  return el('svg', {
      class: 'map',
      viewBox: `${box[0] - 3} ${box[1] - pad} ${box[2] - box[0] + 6} ${box[3] - box[1] + 2 * pad}`,
      role: 'img',
      'aria-label': label
    },
    el('path', { class: 'floor', d: path }),
    layers,
    m.sites.map(s => {
      const [x, y] = project(m.turn, s.x, s.y);
      return el('g', { class: 'site' }, el('circle', { cx: x, cy: y, r: 9 }), el('text', { x, y: y - 10.5 }, s.letter));
    }),
    marks,
    el('text', { class: 'end', x: mid, y: box[1] - 3.5 }, 'Defenders start this end'),
    el('text', { class: 'end', x: mid, y: box[3] + 6.5 }, 'Attackers start this end'));
}

function drawMap(i, cells, total, unit, label, h) {
  const { turn } = data.maps[i];
  const heat = [...cells].map(([cell, n]) => {
    const [x, y, s] = projectSquare(turn, ...cell.split(',').map(Number), CELL), part = n / total;
    const text = `${n} of ${plural(total, unit)} (${pct(part)}), ${place(i, middleOf(cell))}`;
    return el('rect', {
      x: x + 0.2,
      y: y + 0.2,
      width: s - 0.4,
      height: s - 0.4,
      rx: 0.6,
      fill: HEAT.find(step => part >= step[0])[1],
      onpointermove: e => showTip(e, text),
      onpointerleave: hideTip
    });
  });
  let ring = null;
  if (h) {
    const [x, y] = project(turn, ...h.point);
    ring = h.test
      ? [el('circle', { class: 'spot wide', cx: x, cy: y, r: 7.5 }), el('circle', { class: `spot ${h.level}`, cx: x, cy: y, r: NEAR })]
      : el('rect', { class: 'spot count', x: x - 3.3, y: y - 3.3, width: 6.6, height: 6.6, rx: 1 });
  }
  return mapFrame(i, label, el('g', { class: 'heat' }, heat), ring);
}

function showTip(e, text) {
  const tip = $('tip');
  tip.textContent = text;
  tip.hidden = false;
  tip.style.left = `${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.min(e.clientY + 14, innerHeight - tip.offsetHeight - 8)}px`;
}

function hideTip() {
  $('tip').hidden = true;
}

const heatScale = (what, ring) => el('div', { class: 'scale' }, el('span', {}, `${what} in each 5 m square:`),
  HEAT.map(([, color], i) => el('span', {}, el('i', { style: `background:${color}` }), HEAT_TEXT[i])).reverse(), ring);

// Details

const tableOf = (caption, head, rows) => el('div', { class: 'scroll' }, el('table', {}, caption ? el('caption', {}, caption) : null,
  el('thead', {}, el('tr', {}, head.map(x => el('th', { scope: 'col' }, x)))),
  el('tbody', {}, rows.map(([name, ...cells]) => el('tr', {}, el('th', { scope: 'row' }, name), cells.map(c => el('td', {}, c)))))));
const ofRounds = (x, n) => `${count(x)} of ${plural(n, 'round')}`;

function drawHabitDetail(h) {
  if (!h) return $('detail').replaceChildren();
  const who = nameOf.player(h.player), ability = nameOf.ability(h.ability).toLowerCase(), others = othersOf(data, h, state.filters),
    sel = h.selection, t = h.test, where = place(h.map, h.point), all = !h.cut, league = data.leagues[h.league];
  const say = t
    ? `In later games ${who} used the ${ability} within ${NEAR} m of the marked point, ${where}, in ${t.x} of ${plural(t.n, 'round')} (${rate(t)}). Other players on the same agent did so in ${pct(t.others.x / t.others.n)}.${h.level === 'weak' ? ` It passed ${t.ways.filter(w => w.pass).length} of 6 ways of measuring, so it may be chance.` : ''}`
    : `${who} used the ${ability} from the marked square, ${where}, in ${sel.x} of ${plural(sel.n, 'round')}. This was not tested, so it may be chance.`;
  const rows = t ? [
    [`Later games (${plural(t.games, 'game')}), the test`, ofRounds(t.x, t.n), rate(t), `${ofRounds(t.wide.x, t.wide.n)}, ${rate(t.wide)}`],
    [`Earlier games (${plural(t.earlierGames, 'game')}), used to pick the spot`, ofRounds(t.earlier.x, t.earlier.n), share(t.earlier.x, t.earlier.n), `${ofRounds(t.wide.earlier.x, t.wide.earlier.n)}, ${share(t.wide.earlier.x, t.wide.earlier.n)}`],
    [`Other players (${t.otherPlayers})`, ofRounds(t.others.x, t.others.n), share(t.others.x, t.others.n), `${ofRounds(t.wide.others.x, t.wide.others.n)}, ${share(t.wide.others.x, t.wide.others.n)}`],
  ] : [[`${all ? 'All games' : 'In this selection'} (${plural(sel.games, 'game')})`, ofRounds(sel.x, sel.n), 'Not tested']];
  if (!t && others.n) rows.push([`Other players (${others.players})`, ofRounds(others.x, others.n), 'Count only']);
  if (t && !all) rows.push([`In this selection (${plural(sel.games, 'game')})`, ofRounds(sel.x, sel.n), 'Not tested', '']);
  const top = [...h.cells].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 5);
  $('detail').replaceChildren(
    el('h2', {}, `${who}: ${ability} on ${nameOf.map(h.map)}`),
    el('p', { class: 'tag' }, badge(h.level), `${LEVEL_TEXT[h.level][0]} \u2013 ${nameOf.team(h.team)}, ${nameOf.agent(h.agent)}, ${nameOf.side(h.side).toLowerCase()}`),
    el('p', { class: 'say' }, say),
    el('div', { class: 'maps' },
      el('div', {}, el('h3', {}, who), el('p', {}, `${plural(sel.n, 'round')} in ${plural(sel.games, 'game')}${all ? '' : ', this selection'}`), drawMap(h.map, h.cells, sel.n, 'round', `Where ${who} stood. The marked spot: ${sel.x} of ${sel.n} rounds, ${where}.`, h)),
      el('div', {}, el('h3', {}, 'Other players'), el('p', {}, `${plural(others.n, 'round')} by ${plural(others.players, 'player')}`), drawMap(h.map, others.cells, others.n, 'round', `Where other players stood. The marked spot: ${others.x} of ${others.n} rounds.`, h))),
    heatScale('Share of rounds', t
      ? [el('span', {}, el('i', { class: `ring round ${h.level}` }), `Within ${NEAR} m`), el('span', {}, el('i', { class: 'ring round wide' }), 'Within 7.5 m')]
      : el('span', {}, el('i', { class: 'ring count' }), 'Most used square')),
    tableOf(t ? 'Rounds close to the marked point' : 'The marked square', t ? ['', `Within ${NEAR} m`, 'Share', 'Within 7.5 m'] : ['', 'Used in', 'Share'], rows),
    t ? el('details', {
        class: 'ways',
        open: h.level === 'weak'
      }, el('summary', {}, `Six ways of measuring: ${t.ways.filter(w => w.pass).length} passed`),
      tableOf(null, ['Same spot means', who, 'Other players', 'Result'], t.ways.map((w, i) => [league.ways[i].label, ofRounds(w.x, w.n), share(w.others.x, w.others.n), `${w.pass ? 'Passed' : 'Failed'}, q ${w.q < 0.001 ? '< 0.001' : `= ${w.q.toFixed(3)}`}`])),
      el('p', { class: 'fine' }, `A way passes with q at most 0.05, after correcting for the ${league.tested} habits tested in ${league.name}, and at least 15 points above other players. A habit needs all six.${all ? '' : ' These come from the full test and do not change with the filters.'}`)) : null,
    el('details', {}, el('summary', {}, `Most used squares for ${who}`),
      tableOf(null, ['Square', who, 'Other players'], top.map(([c, n]) => [place(h.map, middleOf(c)), `${n} of ${sel.n} (${share(n, sel.n)})`, `${others.cells.get(c) ?? 0} of ${count(others.n)} (${share(others.cells.get(c) ?? 0, others.n)})`]))));
}

// Scout a team

/** Numbered marks, moved apart where they would cover each other. A thin line leads back to the true spot. */
function numbered(i, marks) {
  const { turn } = data.maps[i], gap = 8.4;
  const at = marks.map(m => ({ ...m, home: project(turn, ...m.point), pos: project(turn, ...m.point) }));
  for (let step = 0; step < 60; step++) for (let a = 0; a < at.length; a++) for (let b = a + 1; b < at.length; b++) {
    const [p, q] = [at[a].pos, at[b].pos], d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d >= gap) continue;
    const angle = d > 0.01 ? Math.atan2(q[1] - p[1], q[0] - p[0]) : (a + b) * 2.4, move = (gap - d) / 2 + 0.05;
    at[a].pos = [p[0] - Math.cos(angle) * move, p[1] - Math.sin(angle) * move];
    at[b].pos = [q[0] + Math.cos(angle) * move, q[1] + Math.sin(angle) * move];
  }
  return [
    at.filter(m => m.level === 'confirmed').map(m => el('circle', { class: 'spot confirmed', cx: m.home[0], cy: m.home[1], r: NEAR })),
    at.map(m => el('path', { class: 'lead-line', d: `M${m.home}L${m.pos}` })),
    at.map(m => el('g', { class: `pin ${m.level}` }, el('circle', { cx: m.pos[0], cy: m.pos[1], r: 3.8 }), el('text', {
      x: m.pos[0],
      y: m.pos[1] + 1.8
    }, m.no))),
  ];
}

let sheets; // the data never changes, so every team is worked out once
function scoutable() {
  const habits = sheets ?? listHabits(data, { side: 0 });
  sheets ??= data.teams.map((_, i) => scoutTeam(data, i, habits)).filter(s => s.maps.length);
  return sheets;
}

function drawScout() {
  const teams = scoutable(), first = bestAgainst(data, data.cloud9)?.team,
    s = teams.find(x => x.team === state.team) ?? teams.find(x => x.team === first) ?? teams.find(x => x.maps.some(m => m.confirmed.length)) ?? teams[0];
  state.team = s.team;
  const pickTeam = el('select', {
      id: 'scout-team', onchange: e => {
        state.team = Number(e.target.value);
        draw();
        $('scout-team').focus();
      }
    },
    data.leagues.map((l, i) => el('optgroup', { label: l.name }, teams.filter(x => x.league === i).sort((a, b) => nameOf.team(a.team).localeCompare(nameOf.team(b.team), 'en')).map(x => el('option', { value: x.team }, nameOf.team(x.team))))));
  pickTeam.value = s.team;
  const found = s.maps.flatMap(m => m.confirmed);
  const list = (items, first, text) => el('ol', { start: first }, items.map(h => el('li', {}, text(h))));
  const what = h => [el('b', {}, nameOf.player(h.player)), ` ${nameOf.ability(h.ability).toLowerCase()}`];
  const block = m => {
    const pins = [...m.confirmed.map(h => ({ point: h.point, level: 'confirmed' })), ...m.usual.map(h => ({
      point: middleOf(h.spot),
      level: 'count'
    }))].map((p, i) => ({ ...p, no: i + 1 }));
    const name = nameOf.map(m.map),
      op = side => m.operator.filter(u => u.sides[side].held).sort((a, b) => b.sides[side].held - a.sides[side].held)
        .map(u => `${nameOf.player(u.player)} ${u.sides[side].held} of ${plural(u.sides[side].rounds, 'round')} (${plural(u.sides[side].games, 'game')})`).join('; ') || 'nobody';
    return el('section', { class: pins.length ? 'sheet' : 'sheet bare', 'aria-label': name },
      el('div', { class: 'sheet-head' }, el('h3', {}, name), el('p', {}, m.games ? `${plural(m.games, 'game')} by this team` : 'No games by this team. From its players\u2019 games elsewhere.')),
      pins.length ? el('div', { class: 'sheet-map' }, mapFrame(m.map, `${name}: numbered spots, listed next to the map.`, null, numbered(m.map, pins))) : null,
      el('div', { class: 'sheet-text' },
        m.confirmed.length ? [el('h4', {}, badge('confirmed'), 'Confirmed habits'), list(m.confirmed, 1, h => [...what(h), `, ${place(h.map, h.point)}: ${ofRounds(h.test.x, h.test.n)} in ${plural(h.test.games, 'later game')} (${rate(h.test)}). Others ${pct(h.test.others.x / h.test.others.n)}.`])] : el('p', {}, 'No confirmed habit on this map.'),
        el('h4', {}, badge('count'), 'Most used spots on defense, count only'),
        m.usual.length ? list(m.usual, m.confirmed.length + 1, h => [...what(h), `, ${place(h.map, middleOf(h.spot))}: ${ofRounds(h.most, h.selection.n)}, ${plural(h.selection.games, 'game')}${h.level === 'weak' ? ' (tested, not confirmed)' : ''}`]) : el('p', {}, `No device used in ${MIN_ROUNDS} rounds or more.`),
        el('h4', {}, badge('count'), 'Operator, count only'),
        el('p', {}, el('b', {}, 'Defense: '), `${op(0)}.`), el('p', {}, el('b', {}, 'Attack: '), `${op(1)}.`)));
  };
  $('scout').replaceChildren(
    el('div', { class: 'scout-bar' }, el('label', { for: 'scout-team' }, 'Team to scout', pickTeam), el('button', {
      type: 'button',
      class: 'plain',
      onclick: () => print()
    }, 'Print or save as PDF')),
    el('h2', {}, nameOf.team(s.team)),
    el('p', { class: 'say' }, `${plural(s.games, 'game')} in the data, ${s.from} to ${s.to}. Players from the last ${plural(Math.min(LINEUP_GAMES, s.games), 'game')}: ${s.lineup.map(nameOf.player).join(', ')}.`),
    el('p', { class: 'say' }, found.length ? `${plural(found.length, 'confirmed habit')} on ${plural(new Set(found.map(h => h.map)).size, 'map')}. Everything else is a count, so it may be chance.` : 'No confirmed habit for these players. Everything below is a count, so it may be chance.'),
    el('p', { class: 'fine' }, `Counts use each player's most used ${CELL} m square and all of their games in the data, including games for earlier teams. Confirmed habits count rounds within ${NEAR} m of the spot. All marks show where the player stood, not where the device ended up.`),
    ...s.maps.map(block));
}

function drawOperator() {
  const users = operatorUsers(data, state.filters).map(u => ({ ...u, key: `op|${u.player}` })),
    shown = [0, 1].filter(s => state.filters.side == null || state.filters.side === s);
  if (!users.some(u => u.key === state.picked)) state.picked = users[0]?.key ?? null;
  const all = operatorTeam(data, state.filters.team ?? null, state.filters);
  $('summary').replaceChildren(el('p', {}, 'Who holds an Operator when the barriers drop, how often, and where they stood for their Operator kills. Defense comes first. These are counts only: nothing here was tested.'),
    el('p', {}, `When a team had one two rounds in a row, it went to someone else ${shown.map(s => `${count(all[s].moved)} of ${plural(all[s].next, 'time')} on ${SIDES[s].toLowerCase()}`).join(' and ')}. So it mostly stays with one player.`));
  $('list').replaceChildren(...(users.length ? [el('div', { class: 'level' }, el('h2', {}, badge('count'), `Operator users (${count(users.length)})`), el('p', {}, `Sorted by rounds held on ${SIDES[shown[0]].toLowerCase()}.`),
    limited('operator', users, u => {
      const who = nameOf.player(u.player),
        held = shown.map(s => `${SIDES[s]} ${count(u.sides[s].held)} of ${plural(u.sides[s].rounds, 'round')}`);
      return rowButton(u.key, state.picked, [el('span', {}, el('b', {}, who), el('small', {}, nameOf.team(u.team))), el('span', { class: 'num' }, held[0], held[1] ? el('small', {}, held[1]) : null)], `${who}, held on ${held.join(', ')}`);
    }))] : [emptyNote('Nobody held an Operator with these filters.')]));
  const u = users.find(x => x.key === state.picked);
  if (!u) return $('detail').replaceChildren();
  const who = nameOf.player(u.player), kills = m => shown.reduce((a, s) => a + (u.spots[s].get(m) ?? []).reduce((b, [, n]) => b + n, 0), 0);
  const maps = [...new Set(shown.flatMap(s => [...u.spots[s].keys()]))].sort((a, b) => kills(b) - kills(a)),
    map = maps.includes(state.opMap) ? state.opMap : maps[0];
  const team = operatorTeam(data, u.team, state.filters),
    holders = [...new Set(shown.flatMap(s => [...team[s].holders.keys()]))].sort((a, b) => (team[shown[0]].holders.get(b) ?? 0) - (team[shown[0]].holders.get(a) ?? 0));
  $('detail').replaceChildren(
    el('h2', {}, `${who} with the Operator`), el('p', { class: 'tag' }, badge('count'), `Count only \u2013 ${nameOf.team(u.team)}`),
    tableOf(null, ['', 'Held one when barriers dropped', 'Games', 'Operator kills'], shown.map(s => [SIDES[s], `${ofRounds(u.sides[s].held, u.sides[s].rounds)} (${share(u.sides[s].held, u.sides[s].rounds)})`, u.sides[s].games, u.sides[s].kills])),
    el('h3', {}, `Does it change hands at ${nameOf.team(u.team)}?`),
    ...shown.map(s => {
      const t = team[s], [lead] = [...t.holders].sort((a, b) => b[1] - a[1]);
      return el('p', { class: 'say' }, el('b', {}, `${SIDES[s]}: `), t.had
        ? `the team had one in ${ofRounds(t.had, t.rounds)}. ${nameOf.player(lead[0])} held it in ${lead[1]} of those ${t.had}. ${t.next ? `When two rounds in a row had one, it went to someone else ${t.moved} of ${plural(t.next, 'time')}.` : 'It never had one two rounds in a row.'}`
        : `the team never had one in ${plural(t.rounds, 'round')}.`);
    }),
    holders.length ? tableOf(`Everyone who held one for ${nameOf.team(u.team)}, out of the rounds with an Operator`, ['', ...shown.map(s => SIDES[s])], holders.map(p => [nameOf.player(p), ...shown.map(s => `${team[s].holders.get(p) ?? 0} of ${team[s].had}`)])) : null,
    maps.length ? el('div', { class: 'scope', role: 'group', 'aria-label': 'Map' }, maps.map(m => el('button', {
      type: 'button',
      class: 'plain',
      id: `op-${m}`,
      'aria-pressed': String(m === map),
      onclick: () => {
        state.opMap = m;
        draw();
        $(`op-${m}`).focus();
      }
    }, `${nameOf.map(m)} (${kills(m)})`))) : el('p', {}, 'No Operator kills with these filters.'),
    maps.length ? el('div', { class: `maps${shown.length === 1 ? ' one' : ''}` }, shown.map(s => {
      const cells = countCells(u.spots[s].get(map) ?? []), n = [...cells.values()].reduce((a, v) => a + v, 0);
      return el('div', {}, el('h3', {}, `${SIDES[s]}: where ${who} stood for Operator kills`), el('p', {}, `${plural(n, 'kill')} on ${nameOf.map(map)}`), drawMap(map, cells, n, 'kill', `${SIDES[s]}: ${n} Operator kills on ${nameOf.map(map)}.`));
    })) : null,
    maps.length ? heatScale('Share of kills') : null);
}

/** The most telling confirmed habit among the opponents one team has faced, with every number it rests on. */
function takeaway(team) {
  const h = bestAgainst(data, [team]);
  if (!h) return null;
  const { test: t, facing: [f] } = h, who = nameOf.player(h.player), us = nameOf.team(team),
    ability = nameOf.ability(h.ability).toLowerCase();
  return el('section', { class: 'takeaway', 'aria-label': `For ${us}` },
    el('h2', {}, `For ${us}: on ${nameOf.map(h.map)}, expect ${who}'s ${ability} from the same place`),
    el('p', {}, `${who} (${nameOf.team(h.team)}) used it within ${NEAR} m of one point, ${place(h.map, h.point)}, in ${ofRounds(t.x, t.n)} of later games on defense: ${rate(t)}, ${plural(t.games, 'game')}. Other players did so in ${pct(t.others.x / t.others.n)} of ${plural(t.others.n, 'round')}.${f.n ? ` Against ${us} it was ${ofRounds(f.x, f.n)}, in ${plural(f.games, 'game')}${f.counted ? ', already counted above' : ''}.` : ''}`),
    el('p', {}, 'Use it to know where to look first in the replays and before entering. We did not test whether countering it wins rounds.'),
    el('button', {
      type: 'button', class: 'plain', onclick: () => {
        state.scope = 'opponents';
        state.filters = {};
        pick(h.key, true);
      }
    }, 'Show it on the map'));
}

function drawCloud9() {
  const own = data.cloud9;
  const all = listHabits(data, {}).filter(h => h.test), confirmed = f => all.filter(h => h.level === 'confirmed' && f(h));
  const mine = confirmed(inScope.own), theirs = confirmed(inScope.opponents);
  const teamLine = i => {
    const had = mine.filter(h => h.team === i), tried = all.filter(h => h.team === i).length;
    if (!tried) return `${nameOf.team(i)} has none: no spot there met the conditions for a test.`;
    const named = had.map(h => `${nameOf.player(h.player)}'s ${nameOf.ability(h.ability).toLowerCase()} on ${nameOf.map(h.map)}`);
    return `${nameOf.team(i)} has ${plural(had.length, 'confirmed habit')} out of ${tried} tested${had.length ? `: ${named.join('; ')}` : ''}.`;
  };
  $('summary').replaceChildren(
    ...own.map(takeaway).filter(Boolean),
    el('div', {
        class: 'scope',
        role: 'group',
        'aria-label': 'Whose habits'
      }, Object.entries(SCOPES).map(([k, text]) => el('button', {
        type: 'button',
        class: 'plain',
        id: `scope-${k}`,
        'aria-pressed': String(state.scope === k),
        onclick: () => {
          state.scope = k;
          state.picked = null;
          draw();
          $(`scope-${k}`).focus();
        }
      }, text)),
      own.map(i => el('button', {
        type: 'button', class: 'plain', onclick: () => {
          state.filters = { team: i };
          go('operator');
        }
      }, `${nameOf.team(i)} with the Operator`))),
    ...own.map(i => el('p', {}, teamLine(i))), el('p', {}, `Opponents they faced have ${plural(theirs.length, 'confirmed habit')}, from ${plural(new Set(theirs.map(h => h.player)).size, 'player')}.`));
  drawHabits(listHabits(data, state.filters).filter(inScope[state.scope]));
}

function drawMethod() {
  const p = t => el('p', {}, t), h = t => el('h2', {}, t), li = t => el('li', {}, t);
  $('method').replaceChildren(
    h('What counts as a setup'), p('The first time a player uses a trap, camera, turret, wall or similar device in a defending round, up to 15 seconds after the barriers drop. Each ability counts once per round.'),
    h('Do players repeat themselves?'),
    ...data.leagues.map(l => p(`${l.name}: a player's three usual squares from earlier games caught ${pct(l.own)} of ${count(l.scored)} later setups (margin ${pct(l.ownCi[0])}-${pct(l.ownCi[1])}). Everyone else's three usual squares caught ${pct(l.generic)}. ${l.series} series.`)),
    h('How one habit is confirmed'), el('ul', {},
      li('The square is picked from the first 70% of the player\'s games on that map.'), li('Only the later games score it.'),
      li('Whole games are compared, not single rounds, because rounds in one game are alike.'), li('It must beat other players by at least 15 points.'),
      li('It is scored six ways: in the original 5 m square, with the grid moved half a square in each direction, and within 5 m and 7.5 m of the spot. It must pass all six.'),
      li(`Each result is corrected for every habit tried: ${data.leagues.map(l => `${l.confirmed} of ${l.tested} passed all six in ${l.name}`).join(', ')}.`)),
    h('What the stricter check changed'),
    p(`With one fixed grid, ${data.leagues.map(l => `${plural(l.squareOnly, 'habit')} passed in ${l.name}`).join(' and ')}. Some of them owed it to where a square happened to end: other players stood just across the line. The six ways were written down before they were run.`),
    ...data.leagues.map(l => tableOf(`${l.name}: points above unrelated players, with 95% margins`, ['Same spot means', 'Same player, same team', 'Same player, new team', 'Teammate, same agent', 'Habits passed'],
      l.ways.map(w => [w.label, ...w.source.map(s => (s.pairs ? `${signed(s.diff)} (${signed(s.lo)} to ${signed(s.hi)})` : 'no such players')), `${w.passed} of ${l.tested}`]))),
    h('What to keep in mind'), el('ul', {},
      li('Positions are where the player stood, not where the device landed.'), li('Each habit rests on 2 to 4 later games, so the margins are wide.'),
      li('Guessing which site a team will attack from early actions was tried first. It failed, so it is not here.'), li('Nothing here says that countering a habit wins rounds. That was not tested.'),
      li('Map shapes, plant areas and distances come from player positions. The letters A, B and C were added by hand.')));
}

// Page

function go(view) {
  state.view = view;
  state.picked = null;
  draw();
}

/** The address keeps the view and filters, so a view can be reloaded or bookmarked. IDs, not positions, are stored. */
function writeAddress() {
  const q = new URLSearchParams();
  if (state.view === 'scout') q.set('team', data.teams[state.team].id);
  else for (const [f, v] of Object.entries(state.filters)) q.set(f, ['team', 'player'].includes(f) ? data[`${f}s`][v].id : f === 'league' ? data.leagues[v].id : f === 'side' ? v : nameOf[f](v));
  if (state.view === 'cloud9' && state.scope !== 'own') q.set('scope', state.scope);
  history.replaceState(null, '', `#${state.view}${q.size ? `?${q}` : ''}`);
}

function readAddress() {
  const [view, query] = location.hash.slice(1).split('?'), q = new URLSearchParams(query);
  state.view = VIEWS.includes(view) ? view : 'scout';
  state.scope = q.get('scope') in SCOPES ? q.get('scope') : 'own';
  state.filters = {};
  if (state.view === 'scout') {
    const i = data.teams.findIndex(t => t.id === q.get('team'));
    if (i >= 0) state.team = i;
    return;
  }
  const lists = {
    league: data.leagues.map(l => l.id),
    team: data.teams.map(t => t.id),
    player: data.players.map(p => p.id),
    side: ['0', '1']
  };
  for (const f of FILTERS) {
    const list = lists[f] ?? data[f === 'ability' ? 'abilities' : f === 'patch' ? 'patches' : `${f}s`].map((_, i) => nameOf[f](i)),
      i = q.has(f) ? list.indexOf(q.get(f)) : -1;
    if (i >= 0) state.filters[f] = i;
  }
}

function draw() {
  hideTip();
  const { view } = state, method = view === 'method', scout = view === 'scout';
  for (const b of document.querySelectorAll('nav button')) b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  for (const id of ['filters', 'summary', 'board']) $(id).hidden = method || scout;
  $('method').hidden = !method;
  $('scout').hidden = !scout;
  if (scout) drawScout();
  writeAddress();
  if (scout) return;
  if (method) return drawMethod();
  drawFilters();
  if (view === 'operator') return drawOperator();
  if (view === 'cloud9') return drawCloud9();
  const list = listHabits(data, state.filters), n = l => list.filter(h => h.level === l).length;
  $('summary').replaceChildren(el('p', {}, `${n('confirmed')} confirmed, ${n('weak')} weak and ${count(n('count'))} untested player spots match. Pick one to see it on the map.`));
  drawHabits(list);
}

for (const b of document.querySelectorAll('nav button')) b.addEventListener('click', () => go(b.dataset.view));
$('filters').addEventListener('submit', e => e.preventDefault());
addEventListener('hashchange', () => {
  readAddress();
  draw();
});

try {
  data = await (await fetch('data/app.json')).json(); // a missing file is not JSON, so it lands below too
  opponents = opponentsOf(data, data.cloud9);
  readAddress();
  drawClaim();
  draw();
} catch (error) {
  console.error(error);
  $('summary').textContent = 'The page data could not be loaded. Run "npm run build", then reload.';
}
