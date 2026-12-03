/*
 * adventure/world.js — 外の動き（リアルタイム）。画面に依存しない。
 *   世界のルール（魔法・自然・シナジー・時間で変わるもの）は game/rules.js をそのまま呼ぶ。外と区画で法則は同じ。
 *     撃つ      … Rules.act（向きを渡すだけ。ターンの「行動済み」の印は、撃つ前に外す）
 *     時間      … Rules.timeTargets / Rules.timeStep（種類ごと・マスごと。秒数は adventure/settings.js）
 *   ここで書くのは外の戦闘（リアルタイムの移動・次に撃てるまでの間・スライムの動き・倒れたら立ち直る）。
 *   撃つ人は W.party の W.active 番目。今は風の魔法使い1人だけ（あとで仲間が増えたら切り替えられるように並びで持つ）。
 *
 *   W.s は今の盤面（ルールの状態）。ルールの関数は受け取った状態を書き換えず、新しい状態を返す。
 *   起きたことは W.out に { t, kind, events, before } で積む（画面が見せ方に使い、読んだら空にする）。
 * ブラウザでは グローバル変数 ADV_WORLD、node では module.exports で読める。
 */
(function (root) {
  'use strict';
  var NODE = typeof module !== 'undefined' && module.exports;
  var R = NODE ? require('../game/rules.js') : root.Rules;
  var M = NODE ? require('./map.js') : root.ADV_MAP;
  var DIRS = R.DIRS, DIR_ORDER = R.DIR_ORDER;
  var HOT = { fire: true, smallfire: true, firewhirl: true };   // スライムが避けるマス（avoidFire）

  function key(x, y) { return x + ',' + y; }
  function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

  // 地図 → 世界
  function build(S, map) {
    map = map || M.MAP;
    var rows = map.rows, w = rows[0].length, h = rows.length;
    var B = R.BALANCE;
    B.turnMode = 'single';   // 撃ったらすぐ起きる（構えない）
    B.maxBoardSize = Math.max(B.maxBoardSize, w, h);   // 外の地図は区画の盤面より広い（このページの中だけ）
    var s = R.createState({ size: w, blank: true });
    if (h !== w) s.h = h; else delete s.h;
    s.tiles = [];
    s.enemyActs = false;     // 敵の手番はない（スライムはこのファイルが動かす）
    s.conditions = [];       // 勝ち負けで止まらない
    s.counters = {};
    var start = null, checks = [], goal = [];
    var slimes = [];
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var ch = rows[y][x];
        s.tiles.push(M.LEGEND[ch] || 'empty');
        if (ch === '@') start = [x, y];
        else if (ch === 'C') checks.push([x, y]);
        else if (ch === 'G') goal.push([x, y]);
        else if (ch === 'S' || ch === 's') slimes.push({ x: x, y: y, guard: ch === 's' });
      }
    }
    if (!start) start = [0, 0];
    var W = {
      s: s, map: map, w: w, h: h, t: 0,
      start: start, checks: checks, goal: goal, checkpoint: start.slice(),
      party: [], active: 0,
      pl: {},                 // 味方ごとの外の動き { moveT, shotT, hurtT }
      mob: {},                // スライムごとの外の動き { move, atk, aware, guard }
      clock: { acc: {}, age: {} },
      out: [], kills: 0, falls: 0, done: false, S: S
    };
    var me = R.addAlly(s, 'wind', start[0], start[1], 'right');
    me.hp = me.maxHp = S.player.hp;
    W.party.push(me.id);
    slimes.forEach(function (c) {
      var e = R.addEnemy(s, 'water', c.x, c.y, 'left');
      e.hp = e.maxHp = S.slime.hp;
      e.name = c.guard ? '番のスライム' : 'スライム';
      e.adv = { kind: 'slime', guard: c.guard };
    });
    return W;
  }

  function lead(W) { return R.findUnit(W.s, W.party[W.active]); }
  function pl(W, id) { return W.pl[id] || (W.pl[id] = { moveT: 99, shotT: 99, hurtT: 99 }); }
  function emit(W, kind, events, before) { if (events && events.length) W.out.push({ t: W.t, kind: kind, events: events, before: before || null }); }

  // ルールが返した新しい状態を受け取る。倒れた味方は立ち直らせる
  function take(W, r, kind, before) {
    if (!r || !r.ok) return false;
    W.s = r.state;
    r.events.forEach(function (e) { if (e.type === 'death' && e.side === 'enemy') W.kills++; });
    r.events.forEach(function (e) {   // 撃たれたスライムは気づく
      if (e.type === 'damage' && e.side === 'enemy' && W.mob[e.id]) W.mob[e.id].aware = true;
    });
    emit(W, kind, r.events, before);
    revive(W);
    return true;
  }

  // 倒れた味方（ルールで消えた・体当たりで HP 0）は、最後に通った立ち直る場所から、HP いっぱいで
  function freeNear(W, c) {
    var best = null;
    for (var r = 0; r < 6 && !best; r++) {
      for (var dy = -r; dy <= r && !best; dy++) for (var dx = -r; dx <= r && !best; dx++) {
        var x = c[0] + dx, y = c[1] + dy;
        if (Math.abs(dx) + Math.abs(dy) !== r || !R.inBounds(W.s, x, y)) continue;
        if (R.isPassable(R.getTile(W.s, x, y)) && !HOT[R.getTile(W.s, x, y)] && !R.unitAt(W.s, x, y)) best = [x, y];
      }
    }
    return best || c;
  }
  function revive(W, S) {
    S = S || W.S;
    W.party.forEach(function (id, i) {
      var u = R.findUnit(W.s, id);
      if (u && u.hp > 0) return;
      var at = freeNear(W, W.checkpoint);
      if (u) { u.x = at[0]; u.y = at[1]; u.hp = u.maxHp; u.burn = 0; }
      else {
        u = R.addAlly(W.s, 'wind', at[0], at[1], 'right');
        u.hp = u.maxHp = S.player.hp;
        W.pl[u.id] = W.pl[id];
        W.party[i] = u.id;
      }
      W.falls++;
      pl(W, u.id).hurtT = 0;
      emit(W, 'revive', [{ type: 'revive', id: u.id, cells: [at], text: '立ち直った' }]);
    });
  }

  // ---- 動く・向く・撃つ（操作している味方）
  function canWalk(W, x, y) {
    return R.inBounds(W.s, x, y) && R.isPassable(R.getTile(W.s, x, y)) && !R.unitAt(W.s, x, y);
  }
  function walk(W, S, dir, turnOnly) {
    var u = lead(W); if (!u) return false;
    var p = pl(W, u.id);
    u.facing = dir;
    if (turnOnly || p.moveT < S.player.stepSec) return false;
    var x = u.x + DIRS[dir].dx, y = u.y + DIRS[dir].dy;
    if (!canWalk(W, x, y)) return false;
    var from = [u.x, u.y];
    u.x = x; u.y = y;
    p.moveT = 0;
    emit(W, 'move', [{ type: 'move', id: u.id, from: from, to: [x, y] }]);
    W.checks.forEach(function (c) { if (c[0] === x && c[1] === y) W.checkpoint = c.slice(); });
    if (W.goal.some(function (c) { return c[0] === x && c[1] === y; })) W.done = true;
    return true;
  }
  function shoot(W, S) {
    var u = lead(W); if (!u) return false;
    var p = pl(W, u.id);
    if (p.shotT < S.player.shotSec) return false;
    u.acted = false;   // 外にターンはない。いつでも撃てる
    var before = W.s.tiles.slice();
    var r = R.act(W.s, u.id, { dir: u.facing });
    if (!r.ok) return false;
    p.shotT = 0;
    take(W, r, 'shot', before);
    var u2 = R.findUnit(W.s, u.id); if (u2) u2.acted = false;
    return true;
  }

  // ---- スライム
  // 操作している味方までの歩数（壁・避けるマスは通らない。ユニットは通れるものとして数える）
  function distField(W, S, goal) {
    var f = {}, q = [[goal.x, goal.y]];
    f[key(goal.x, goal.y)] = 0;
    while (q.length) {
      var c = q.shift(), d = f[key(c[0], c[1])];
      for (var i = 0; i < 4; i++) {
        var D = DIRS[DIR_ORDER[i]], x = c[0] + D.dx, y = c[1] + D.dy, k = key(x, y);
        if (f[k] !== undefined || !R.inBounds(W.s, x, y)) continue;
        var t = R.getTile(W.s, x, y);
        if (!R.isPassable(t) || (S.slime.avoidFire && HOT[t])) continue;
        f[k] = d + 1; q.push([x, y]);
      }
    }
    return f;
  }
  function slimeStep(W, S, e, target, field) {
    var best = null, bestD = Infinity, here = field[key(e.x, e.y)];
    DIR_ORDER.forEach(function (dn) {
      var x = e.x + DIRS[dn].dx, y = e.y + DIRS[dn].dy;
      if (!canWalk(W, x, y)) return;
      if (S.slime.avoidFire && HOT[R.getTile(W.s, x, y)]) return;
      var d = field[key(x, y)];
      if (here !== undefined) { if (d !== undefined && d < here && d < bestD) { best = dn; bestD = d; } }
      else {   // 道がないときは、まっすぐ近づける所へ（炎の門の向こうにたまる）
        var m = Math.abs(target.x - x) + Math.abs(target.y - y);
        if (m < dist(e, target) && m < bestD) { best = dn; bestD = m; }
      }
    });
    if (!best) return;
    var from = [e.x, e.y];
    e.facing = best;
    e.x += DIRS[best].dx; e.y += DIRS[best].dy;
    emit(W, 'move', [{ type: 'move', id: e.id, from: from, to: [e.x, e.y] }]);
  }
  function faceTo(e, t) {
    var dx = t.x - e.x, dy = t.y - e.y;
    e.facing = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
  }
  function slimes(W, S, dt) {
    var u = lead(W); if (!u) return;
    var field = null;
    R.enemiesOf(W.s).forEach(function (e) {
      if (!e.adv) return;
      var m = W.mob[e.id] || (W.mob[e.id] = { move: 0, atk: 0, aware: false });
      m.move += dt; m.atk += dt;
      var d = dist(e, u);
      var notice = e.adv.guard ? S.slime.guardNotice : S.slime.notice;
      if (!m.aware && d <= notice) m.aware = true;
      if (!m.aware && !e.adv.guard && S.slime.alert > 0 && R.enemiesOf(W.s).some(function (o) { return o !== e && W.mob[o.id] && W.mob[o.id].aware && dist(o, e) <= S.slime.alert; })) m.aware = true;   // 気づいた仲間の近くにいたら、いっしょに気づく（番をするスライムは持ち場を離れない）
      if (m.aware && d > Math.max(S.slime.forget, notice)) m.aware = false;
      if (d === 1) {   // 隣にいたら体当たり
        faceTo(e, u);
        if (m.atk >= S.slime.attackSec) { m.atk = 0; hurt(W, S, u, S.slime.damage, e); u = lead(W); if (!u) return; }
        return;
      }
      m.atk = Math.min(m.atk, S.slime.attackSec * 0.5);   // 隣に来てから、少し間をおいて最初の体当たり
      if (!m.aware || m.move < S.slime.stepSec) return;
      m.move = 0;
      if (!field) field = distField(W, S, u);
      slimeStep(W, S, e, u, field);
    });
  }
  function hurt(W, S, u, amount, by) {
    var p = pl(W, u.id);
    if (p.hurtT < S.player.hurtSec || amount <= 0) return;
    p.hurtT = 0;
    u.hp -= amount;
    emit(W, 'slime', [{ type: 'damage', id: u.id, side: u.side, amount: amount, src: 'slime', cells: [[u.x, u.y]], from: [by.x, by.y],
      text: 'スライムの体当たりで' + amount + 'ダメージ（残りHP ' + Math.max(0, u.hp) + '）' }]);
    if (u.hp <= 0) revive(W, S);
  }

  // ---- 時間（自然の変化）。秒数は S.time。0 は起きない
  //   together: ◯秒おきに、ターン終了と同じ順で全部（Rules.timeStep 'all'）
  //   kind:     種類ごとに◯秒おき、その種類を全部
  //   cell:     マス（者）ごとに、そうなってから◯秒で、そのマス（者）だけ。燃え尽きは数えなので◯秒おき
  function clock(W, S, dt) {
    var T = S.time, c = W.clock;
    if (T.mode === 'together') {
      if (!(T.together > 0)) return;
      c.acc.all = (c.acc.all || 0) + dt;
      if (c.acc.all >= T.together) { c.acc.all -= T.together; take(W, R.timeStep(W.s, 'all'), 'time'); }
      return;
    }
    R.TIME_PARTS.forEach(function (part) {
      var sec = T.parts[part];
      if (!(sec > 0)) { delete c.age[part]; c.acc[part] = 0; return; }
      if (T.mode === 'kind' || part === 'burnOut') {
        c.acc[part] = (c.acc[part] || 0) + dt;
        if (c.acc[part] >= sec) { c.acc[part] -= sec; take(W, R.timeStep(W.s, part), 'time'); }
        return;
      }
      var unit = !!R.TIME_UNIT_PARTS[part];
      var targets = R.timeTargets(W.s, part);
      var old = c.age[part] || {}, age = {}, due = [];
      targets.forEach(function (t) {
        var k = unit ? t : key(t[0], t[1]);
        age[k] = (old[k] || 0) + dt;
        if (age[k] >= sec) { due.push(t); age[k] = unit ? age[k] - sec : 0; }   // 者に起きるもの（ダメージ）は、続くかぎり◯秒ごと
      });
      c.age[part] = age;
      if (due.length) take(W, R.timeStep(W.s, part, due), 'time');
    });
  }

  // 1こま進める。input: { dir: 押している向き（なければ null）, turnOnly: 向きだけ変える, shoot: 撃つを押した }
  function update(W, S, dt, input) {
    W.S = S;
    if (W.done) return;
    W.t += dt;
    Object.keys(W.pl).forEach(function (id) { var p = W.pl[id]; p.moveT += dt; p.shotT += dt; p.hurtT += dt; });
    input = input || {};
    if (input.dir) walk(W, S, input.dir, input.turnOnly);
    else { var u = lead(W); if (u) pl(W, u.id).moveT = Math.max(pl(W, u.id).moveT, S.player.stepSec); }   // 離したら、次に押したときすぐ歩ける
    if (input.shoot) shoot(W, S);
    slimes(W, S, dt);
    clock(W, S, dt);
  }

  var api = { build: build, update: update, lead: lead, walk: walk, shoot: shoot, clock: clock, slimes: slimes, distField: distField, HOT: HOT };
  if (NODE) module.exports = api;
  else root.ADV_WORLD = api;
})(this);
