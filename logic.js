// Counting behind the page. No DOM here, so the tests can check it.
export const CELL = 5; // metres
export const MIN_ROUNDS = 5; // fewer rounds than this are not listed
export const LEVELS = ['confirmed', 'weak', 'count'];
export const FILTERS = ['league', 'team', 'player', 'map', 'agent', 'side', 'ability', 'patch'];

// The page data is made of totals (src/aggregate.mjs): there are no games or rounds in it, only how many.

/** Named values for one setup row, one Operator row or one kill, so they all filter the same way. */
const readSetup = (d, r) => ({
  player: r[0], ability: r[2], side: r[3], team: r[6], agent: d.abilities[r[2]].agent,
  map: d.where[r[1]][0], league: d.where[r[1]][1], patch: d.where[r[1]][2],
});
const readHeld = (d, r) => ({
  player: r[0], side: r[2], team: r[5], agent: r[6],
  map: d.where[r[1]][0], league: d.where[r[1]][1], patch: d.where[r[1]][2],
});
const readVisit = (d, [player, place, ability, side, team]) => readSetup(d, [player, place, ability, side, null, null, team]);
export const SETUPS = { rows: 'rows', read: readSetup };
export const HELD = { rows: 'held', read: readHeld };
export const KILLS = { rows: 'kills', read: readHeld };

const matches = (v, filters, skip) => FILTERS.every(f => f === skip || filters[f] == null || v[f] === undefined || v[f] === filters[f]);

export const select = (d, kind, filters) => d[kind.rows].filter(r => matches(kind.read(d, r), filters));

/** For each filter, the values that still give rows with the other filters as they are. `keep` limits the rows of the view. */
export function options(d, kind, filters, keep = () => true) {
  const out = Object.fromEntries(FILTERS.map(f => [f, new Set()]));
  for (const r of d[kind.rows]) {
    const v = kind.read(d, r), missed = FILTERS.filter(f => filters[f] != null && v[f] !== undefined && v[f] !== filters[f]);
    if (missed.length > 1 || !keep(v, r)) continue;
    for (const f of missed.length ? missed : FILTERS) if (v[f] !== undefined) out[f].add(v[f]);
  }
  return out;
}

/** Same, for the Operator view: only rounds with an Operator held, or games with an Operator kill. */
export function operatorOptions(d, filters) {
  const held = options(d, HELD, filters, (v, r) => r[4] > 0), kills = options(d, KILLS, filters);
  return Object.fromEntries(FILTERS.map(f => [f, new Set([...held[f], ...kills[f]])]));
}

export const NEAR = 5; // metres: how close counts as the same spot for a tested habit
/** The build marks each setup with the tested habits it is close to. The page itself only knows 5 m squares. */
export const isNear = (r, test) => r[8]?.includes(test.no) ?? false;

/** Rounds behind a list of setup rows, or kills behind a list of kill rows. Both keep their count in column 7. */
export const rounds = rows => rows.reduce((a, r) => a + r[7], 0);

/** Adds up [square, count] pairs. */
export function countCells(squares) {
  const cells = new Map();
  for (const [c, n] of squares) cells.set(c, (cells.get(c) ?? 0) + n);
  return cells;
}

/** Most used square. Ties go to the lower name, as in src/habits.mjs. */
export const topCell = cells => [...cells].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0];

const at = r => [`${r[4]},${r[5]}`, r[7]];
export const middleOf = cell => cell.split(',').map(c => (Number(c) + 0.5) * CELL);
const groupKey = (v) => `${v.league}|${v.player}|${v.map}|${v.ability}|${v.side}`;

/**
 * One entry per player, map, ability, side and league.
 * Tested entries keep the numbers of the full test. `selection` always follows the filters.
 */
export function listHabits(d, filters) {
  const tested = new Map(d.habits.map((h, no) => [groupKey({ ...h, side: 0 }), { ...h, no }])), groups = new Map(), full = new Map(),
    games = new Map();
  for (const r of d.visits) {
    const v = readVisit(d, r), k = groupKey(v);
    if (matches(v, filters)) games.set(k, (games.get(k) ?? 0) + r[5]);
  }
  for (const r of d.rows) {
    const v = readSetup(d, r), k = groupKey(v);
    full.set(k, (full.get(k) ?? 0) + r[7]);
    if (!matches(v, filters)) continue;
    if (!groups.has(k)) groups.set(k, { key: k, ...v, rows: [] });
    groups.get(k).rows.push(r);
  }
  const out = [];
  for (const g of groups.values()) {
    const test = tested.get(g.key), n = rounds(g.rows);
    if (!test && n < MIN_ROUNDS) continue;
    const cells = countCells(g.rows.map(at)), spot = topCell(cells);
    out.push({
      key: g.key, player: g.player, map: g.map, ability: g.ability, side: g.side, league: g.league, agent: g.agent,
      team: g.rows.at(-1)[6], level: test?.level ?? 'count', test, spot, cells,
      point: test ? test.center.map(v => v / 100) : middleOf(spot), most: cells.get(spot),
      selection: {
        x: test ? rounds(g.rows.filter(r => isNear(r, test))) : cells.get(spot),
        n,
        games: games.get(g.key)
      },
      cut: n < full.get(g.key),
    });
  }
  const lift = h => (h.test ? h.test.x / h.test.n - h.test.others.x / h.test.others.n : 0);
  return out.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || lift(b) - lift(a) || a.side - b.side || b.selection.n - a.selection.n || (a.key < b.key ? -1 : 1));
}

/** Everyone else in the league with the same ability, map and side. Follows the patch filter only. */
export function othersOf(d, h, filters) {
  const rows = select(d, SETUPS, {
    league: h.league,
    map: h.map,
    ability: h.ability,
    side: h.side,
    patch: filters.patch
  }).filter(r => r[0] !== h.player);
  const cells = countCells(rows.map(at));
  return {
    cells,
    x: h.test ? rounds(rows.filter(r => isNear(r, h.test))) : cells.get(h.spot) ?? 0,
    n: rounds(rows),
    players: new Set(rows.map(r => r[0])).size
  };
}

/** Who held an Operator, by side: index 0 is defense, 1 is attack. Sorted by defense first. */
export function operatorUsers(d, filters) {
  const users = new Map(), side = () => ({ rounds: 0, held: 0, games: 0, kills: 0 });
  const user = r => {
    if (!users.has(r[0])) users.set(r[0], { player: r[0], team: r[5], sides: [side(), side()], spots: [new Map(), new Map()] });
    return users.get(r[0]);
  };
  for (const r of select(d, HELD, filters)) {
    const u = user(r), s = u.sides[r[2]];
    u.team = r[5];
    s.rounds += r[3];
    s.held += r[4];
    s.games += r[7];
  }
  for (const r of select(d, KILLS, filters)) {
    const u = user(r), map = d.where[r[1]][0], spots = u.spots[r[2]];
    u.sides[r[2]].kills += r[7];
    if (!spots.has(map)) spots.set(map, []);
    spots.get(map).push([`${r[3]},${r[4]}`, r[7]]);
  }
  return [...users.values()].filter(u => u.sides.some(s => s.held || s.kills)).sort((a, b) => b.sides[0].held - a.sides[0].held || b.sides[1].held - a.sides[1].held || b.sides[0].kills - a.sides[0].kills || b.sides[1].kills - a.sides[1].kills || a.player - b.player);
}

/**
 * How one team (or all of them, with null) shares the Operator, by side. `next` counts pairs of rounds in a row, same game and side,
 * that both had one; `moved` are the pairs where nobody held it in both. Player and agent filters do not apply.
 */
export function operatorTeam(d, team, filters) {
  const sides = [0, 1].map(() => ({ rounds: 0, had: 0, holders: new Map(), next: 0, moved: 0 }));
  const fits = v => ['league', 'map', 'side', 'patch'].every(f => filters[f] == null || filters[f] === v[f]);
  for (const [place, t, side, played, had, next, moved, held] of d.ops) {
    const [map, league, patch] = d.where[place];
    if ((team !== null && t !== team) || !fits({ side, map, league, patch })) continue;
    const s = sides[side];
    s.rounds += played;
    s.had += had;
    s.next += next;
    s.moved += moved;
    for (const [p, n] of held) s.holders.set(p, (s.holders.get(p) ?? 0) + n);
  }
  return sides;
}

export const LINEUP_GAMES = 5;

/** One team on one page: its latest players, and what they did in all their games, map by map. */
export function scoutTeam(d, team, all = listHabits(d, { side: 0 })) {
  const { games, from, to, league } = d.teams[team], played = new Map(d.teams[team].maps), lineup = new Set(d.teams[team].lineup);
  const habits = all.filter(h => lineup.has(h.player)), users = new Map();
  const maps = [...new Set([...played.keys(), ...habits.map(h => h.map)])].map(map => {
    const here = habits.filter(h => h.map === map);
    if (!users.has(map)) users.set(map, operatorUsers(d, { map }).filter(u => lineup.has(u.player) && u.sides.some(s => s.held)));
    return {
      map, games: played.get(map) ?? 0,
      confirmed: here.filter(h => h.level === 'confirmed'),
      usual: here.filter(h => h.level !== 'confirmed').sort((a, b) => b.selection.n - a.selection.n),
      operator: users.get(map),
    };
  }).filter(m => m.confirmed.length || m.usual.length || m.operator.length);
  maps.sort((a, b) => b.games - a.games || b.confirmed.length - a.confirmed.length || b.usual.length - a.usual.length);
  return { team, games, from, to, league, lineup: [...lineup], maps };
}

/**
 * The confirmed habit of an opponent of these teams with the widest gap to other players.
 * `facing` is what it looked like against each of them. Only for the teams in `d.cloud9`.
 */
export function bestAgainst(d, teams) {
  const met = opponentsOf(d, teams);
  const [h] = listHabits(d, {}).filter(x => x.level === 'confirmed' && met.has(x.player) && !teams.includes(x.team));
  return h ? { ...h, facing: teams.map(t => d.facing[d.cloud9.indexOf(t)][h.test.no]) } : null;
}

/** Players who faced any of these teams, in any game of the data. Only for the teams in `d.cloud9`. */
export const opponentsOf = (d, teams) => new Set(teams.flatMap(t => d.met[d.cloud9.indexOf(t)] ?? []));

/** Nearest plant area to a point in metres. */
export function nearSite(map, [cx, cy]) {
  return map.sites.map(s => ({ letter: s.letter, metres: Math.hypot(s.x - cx, s.y - cy) })).sort((a, b) => a.metres - b.metres)[0];
}

/** Map metres to drawing metres: seen from above, not mirrored, attackers at the bottom. */
export function project(turn, x, y) {
  let p = [y, -x];
  for (let k = 0; k < turn; k++) p = [-p[1], p[0]];
  return p;
}

/** Corner and size on the drawing of a square that is `size` metres wide on the map. */
export function projectSquare(turn, cx, cy, size) {
  const [ax, ay] = project(turn, cx * size, cy * size), [bx, by] = project(turn, (cx + 1) * size, (cy + 1) * size);
  return [Math.min(ax, bx), Math.min(ay, by), size];
}

export const pct = v => `${Math.round(100 * v)}%`;
export const count = n => n.toLocaleString('en-US');
export const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;
export const title = s => s.split(/([\s/-])/).map(w => (w ? w[0].toUpperCase() + w.slice(1) : w)).join('').replaceAll('-', ' ');
