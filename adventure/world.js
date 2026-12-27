/*
 * adventure/world.js — 外の動き（リアルタイム）。画面に依存しない。
 *   世界のルール（魔法・自然・シナジー・時間で変わるもの）は game/rules.js をそのまま呼ぶ。外と区画で法則は同じ。
 *     撃つ      … Rules.act（向きを渡すだけ。ターンの「行動済み」の印は、撃つ前に外す）
 *     時間      … Rules.timeTargets / Rules.timeStep（種類ごと・マスごと。秒数は adventure/settings.js）
 *   ここで書くのは外の戦闘（リアルタイムの移動・次に撃てるまでの間・スライムの動き・倒れたら立ち直る）。
 *   仲間は W.party（1人1魔法。地図の party で決まる）。地図の上に出ているのは W.active 番目の1人だけで、切り替えると同じ場所に次の仲間が出る。
 *   入口（地図の 1〜9）に入ろうとすると W.enter が立つ。区画へ行くときは save で今の外を控え、戻ったら back で続きから（クリアなら after へ）。
 *   仕掛け（地図の x・y・z。W.spots）: 穴をふさぐ岩・枯れ草が、魔法の結果としてなくなると穴が開き、W.encounter が立つ（画面がその場でステージに突入する。オーナー 12/26）。
 *     岩も枯れ草もルールの岩・草むらそのもの。「どの魔法を当てたか」は見ない。ふさいでいるものがなくなったかだけを見る。戻ったら settle。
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
  var ST = NODE ? require('./stages.js') : root.ADV_STAGES;
  var DIRS = R.DIRS, DIR_ORDER = R.DIR_ORDER;
  var HOT = { fire: true, smallfire: true, firewhirl: true };   // スライムが避けるマス（avoidFire）

  function key(x, y) { return x + ',' + y; }
  function dist(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

  // 地図 → 世界
  //   opts: { at: 着く所（'start'・入口の文字・[x, y]）, party: 前の地図から来た仲間（HP を引き継ぐ）, active, cleared, kills, falls,
  //           step: アドベンチャーモードの順番の何番目か（-1 なら順番の外。G に着いたら、ここまで） }
  function build(S, map, opts) {
    map = map || M.MAP;
    opts = opts || {};
    var rows = map.rows, w = rows[0].length, h = rows.length;
    var B = R.BALANCE;
    B.turnMode = 'single';   // 撃ったらすぐ起きる（構えない）
    B.breezeStays = !!(S.wind && S.wind.leave);   // 吹いたあとに風を残すか（外は切。オーナー 12/04）
    B.maxBoardSize = Math.max(B.maxBoardSize, w, h);   // 外の地図は区画の盤面より広い（このページの中だけ）
    var s = R.createState({ size: w, blank: true });
    if (h !== w) s.h = h; else delete s.h;
    s.tiles = [];
    s.enemyActs = false;     // 敵の手番はない（スライムはこのファイルが動かす）
    s.conditions = [];       // 勝ち負けで止まらない
    s.counters = {};
    var start = null, checks = [], goal = [], doors = [], spots = [];
    var slimes = [], foes = [], rocks = [];
    var FOE = { b: 'guard', H: 'hard', K: 'boss' };
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var ch = rows[y][x];
        s.tiles.push(M.LEGEND[ch] || 'empty');
        if (ch === '@') start = [x, y];
        else if (ch === 'C') checks.push([x, y]);
        else if (ch === 'G') goal.push([x, y]);
        else if (ch === 'S' || ch === 's') slimes.push({ x: x, y: y, guard: ch === 's' });
        else if (FOE[ch]) foes.push({ x: x, y: y, role: FOE[ch] });
        else if (ch === 'o') rocks.push([x, y]);
        else if (/[xyz]/.test(ch) && (map.spots || {})[ch]) {
          spots.push({ ch: ch, x: x, y: y, def: map.spots[ch], open: false });
          if (map.spots[ch].cover === 'grass') s.tiles[s.tiles.length - 1] = 'thicket';
          else rocks.push([x, y]);
        }
        else if (/[1-9]/.test(ch)) doors.push({ ch: ch, x: x, y: y, def: (map.doors || {})[ch] || {} });
      }
    }
    if (!start) start = [0, 0];
    var W = {
      s: s, map: map, mapId: map.id, w: w, h: h, t: 0,
      start: start, checks: checks, goal: goal, doors: doors, spots: spots, encounter: null, checkpoint: start.slice(),
      party: [], active: 0, unitId: null,   // 仲間（1人1魔法）。地図の上に出ているのは active の1人だけ
      pl: {},                 // 味方ごとの外の動き { moveT, shotT, hurtT }
      mob: {},                // スライムごとの外の動き { move, atk, aware, guard }
      clock: { acc: {}, age: {} },
      out: [], kills: opts.kills || 0, falls: opts.falls || 0, done: false, enter: null,
      step: typeof opts.step === 'number' ? opts.step : -1,
      cleared: opts.cleared || {},   // クリアした入口と仕掛け（'地図の id:文字'）
      S: S
    };
    // まとめの場所（G の先。stages.js の cut の四角に G がある）: 始まるまでは眺めるだけの景色。燃え移りが先に進まないよう、炎は絵だけにする
    W.scene = sceneOf(map, goal);
    if (W.scene) for (var sy = 0; sy < W.scene.h; sy++) for (var sx = 0; sx < W.scene.w; sx++) {
      var si = (W.scene.y + sy) * w + W.scene.x + sx;
      if (HOT[s.tiles[si]]) s.tiles[si] = 'empty';
    }
    var magics = map.party && map.party.length ? map.party : ['wind'];
    W.party = magics.map(function (m) {
      var old = (opts.party || []).filter(function (p) { return p.magic === m; })[0];
      return { magic: m, hp: old ? Math.max(1, Math.min(old.hp, S.player.hp)) : S.player.hp, burn: 0 };
    });
    var keep = opts.party && opts.party[opts.active] ? magics.indexOf(opts.party[opts.active].magic) : -1;
    W.active = keep >= 0 ? keep : 0;
    var at = spot(W, opts.at);
    W.checkpoint = at.slice();
    putLead(W, S, at, 'right');
    slimes.forEach(function (c) {
      var e = R.addEnemy(s, 'water', c.x, c.y, 'left');
      e.hp = e.maxHp = S.slime.hp;
      e.name = c.guard ? '番のスライム' : 'スライム';
      e.squish = true;   // 岩でつぶれる（ルールの押しの組み合わせ PUSH_TABLE）
      e.adv = { kind: 'slime', guard: c.guard };
    });
    // 押す区間の敵: その場から動かない。隣に来たら体当たり。風の直撃では倒しにくい（押して落とす）
    var FOE_NAME = { guard: '動かない敵', hard: '硬い敵', boss: '強い敵' };
    foes.forEach(function (c) {
      var e = R.addEnemy(s, 'water', c.x, c.y, 'down');
      e.hp = e.maxHp = S.foes[c.role + 'Hp'];
      e.name = FOE_NAME[c.role];
      e.adv = { kind: 'foe', role: c.role, still: c.role !== 'boss' };   // 強い敵だけ歩く（追ってくる）
    });
    // クリアした仕掛けのある地図にまた来た: ふさぎはもうない
    spots.forEach(function (p) {
      if (!W.cleared[doorKey(W, p)]) return;
      p.open = true;
      s.tiles[p.y * w + p.x] = 'empty';
      rocks = rocks.filter(function (c) { return c[0] !== p.x || c[1] !== p.y; });
      checks.push([p.x, p.y]);
    });
    rocks.forEach(function (c) { R.addObject(s, 'rock', c[0], c[1]); });
    return W;
  }
  // G が入っている切り取りの四角（なければ null）: { x, y, w, h, stage }
  function sceneOf(map, goal) {
    var hit = null;
    Object.keys(ST.LIST).forEach(function (id) {
      var c = ST.LIST[id].cut, r = ST.LIST[id].def.rows;
      if (c && c.map === map.id && goal.some(function (p) { return p[0] >= c.x && p[0] < c.x + r[0].length && p[1] >= c.y && p[1] < c.y + r.length; }))
        hit = { x: c.x, y: c.y, w: r[0].length, h: r.length, stage: 'adv:' + id };
    });
    return hit;
  }
  // 順番の次のステージを、今の外の上で始める（まとめ）。step: 順番の何番目か
  function goalEncounter(W, stage, step) {
    var u = lead(W);
    syncParty(W);
    W.done = false;
    W.encounter = { ch: 'G', goal: true, step: step, x: u ? u.x : W.start[0], y: u ? u.y : W.start[1], stage: stage, first: true };
  }
  // ---- 仕掛け
  function spotAt(W, x, y) { return W.spots.filter(function (p) { return p.x === x && p.y === y; })[0] || null; }
  function spotDone(W, p) { return !!W.cleared[doorKey(W, p)]; }
  // 穴がふさがっているか（岩が乗っている・枯れ草が残っている）
  function covered(W, p) {
    if (p.def.cover === 'grass') return R.getTile(W.s, p.x, p.y) === 'thicket';
    var u = R.unitAt(W.s, p.x, p.y);
    return !!(u && u.kind === 'rock');
  }
  // 口を開けている穴（まだクリアしていない）。敵も味方も上を歩けない
  function holeAt(W, x, y) { var p = spotAt(W, x, y); return p && p.open && !spotDone(W, p) && !covered(W, p) ? p : null; }
  function encounter(W, p, first) {
    if (W.encounter) return;
    syncParty(W);
    p.open = true;
    W.encounter = { ch: p.ch, x: p.x, y: p.y, cover: p.def.cover, stage: p.def.stage, first: !!first };
  }
  // ふさいでいるものがなくなった仕掛けがあれば、突入
  function watchSpots(W) {
    W.spots.forEach(function (p) { if (!p.open && !covered(W, p)) encounter(W, p, true); });
  }
  // ステージから外へ戻る。clear: 穴は静まり、立ち直る場所になる。仲間はみんな元気に／やめた: 穴は開いたまま（また撃つか、歩いて入れば突入）
  function settle(W, S, result) {
    var en = W.encounter; if (!en) return;
    if (en.goal) {   // まとめ: クリアしたら画面が順番の次へ進める。やめたら G の1歩手前（もう一度踏めば始まる）
      W.encounter = null;
      var g = lead(W), b = g && DIR_ORDER.map(function (d) { return [g.x + DIRS[d].dx, g.y + DIRS[d].dy]; }).filter(function (c) {
        return canWalk(W, c[0], c[1]) && !(W.scene && c[0] >= W.scene.x && c[0] < W.scene.x + W.scene.w && c[1] >= W.scene.y && c[1] < W.scene.y + W.scene.h); })[0];
      if (g) pl(W, g.id).hurtT = 0;
      if (result !== 'clear' && b) { g.x = b[0]; g.y = b[1]; }
      return;
    }
    var p = W.spots.filter(function (o) { return o.ch === en.ch; })[0];
    W.encounter = null;
    if (R.getTile(W.s, p.x, p.y) !== 'empty') W.s.tiles[p.y * W.w + p.x] = 'empty';   // 燃えた草は、穴に落ちてなくなる
    var u = lead(W);
    if (u) pl(W, u.id).hurtT = 0;   // 戻ってすぐ体当たりを受けないように
    if (result !== 'clear') return;
    W.cleared[doorKey(W, p)] = true;
    W.checks.push([p.x, p.y]);
    W.checkpoint = [p.x, p.y];
    W.party.forEach(function (m) { m.hp = S.player.hp; m.burn = 0; });
    if (u) { u.hp = u.maxHp; u.burn = 0; }
    emit(W, 'spot', [{ type: 'spotClear', cells: [[p.x, p.y]], text: '穴が静まった' }]);
  }
  // 見つけてクリアした仕掛けの数（ここまでの札に出す）。maps: 数える地図の id
  function found(W, maps) {
    var all = 0, n = 0;
    M.MAPS.forEach(function (m) {
      if (maps.indexOf(m.id) < 0) return;
      Object.keys(m.spots || {}).forEach(function (ch) { all++; if (W.cleared[m.id + ':' + ch]) n++; });
    });
    return { n: n, all: all };
  }
  function doorAt(W, x, y) { return W.doors.filter(function (d) { return d.x === x && d.y === y; })[0] || null; }
  function doorKey(W, d) { return W.mapId + ':' + d.ch; }
  // 着く所: 'start'（はじめの場所）・入口の文字（その入口のそば）・[x, y]
  function spot(W, at) {
    if (Array.isArray(at)) return at.slice();
    if (at && at !== 'start') {
      var d = W.doors.filter(function (o) { return o.ch === String(at); })[0];
      if (d) return freeNear(W, [d.x, d.y]);
    }
    return W.start.slice();
  }
  // 操作している仲間を地図に出す
  function putLead(W, S, at, facing) {
    var rec = W.party[W.active];
    var u = R.addAlly(W.s, rec.magic, at[0], at[1], facing || 'right');
    u.maxHp = S.player.hp;
    u.hp = Math.min(rec.hp, u.maxHp);
    u.burn = rec.burn || 0;
    W.unitId = u.id;
    return u;
  }

  function lead(W) { return R.findUnit(W.s, W.unitId); }
  function pl(W, id) { return W.pl[id] || (W.pl[id] = { moveT: 99, shotT: 99, hurtT: 99 }); }
  function emit(W, kind, events, before) { if (events && events.length) W.out.push({ t: W.t, kind: kind, events: events, before: before || null }); }
  // 出ている仲間の HP を、仲間の並びに写す
  function syncParty(W) { var u = lead(W), rec = W.party[W.active]; if (u && rec) { rec.hp = u.hp; rec.burn = u.burn || 0; } }

  // 仲間を切り替える（同じ場所・同じ向きで、次の仲間が出る）。step: +1 で次、-1 で前
  function switchMember(W, S, step) {
    if (W.party.length < 2) return false;
    var u = lead(W); if (!u) return false;
    syncParty(W);
    var p = pl(W, u.id);
    W.s.units = W.s.units.filter(function (o) { return o.id !== u.id; });
    W.active = (W.active + (step || 1) + W.party.length) % W.party.length;
    var nu = putLead(W, S, [u.x, u.y], u.facing);
    W.pl[nu.id] = p;
    emit(W, 'switch', [{ type: 'switch', id: nu.id, magic: nu.magic, cells: [[nu.x, nu.y]], text: R.magicName(nu.magic) + 'の仲間に交代した' }]);
    return true;
  }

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

  // 空いているマス（入口・炎・ユニットのいるマスは選ばない）で、c に近い所
  function freeNear(W, c) {
    var best = null;
    for (var r = 0; r < 6 && !best; r++) {
      for (var dy = -r; dy <= r && !best; dy++) for (var dx = -r; dx <= r && !best; dx++) {
        var x = c[0] + dx, y = c[1] + dy;
        if (Math.abs(dx) + Math.abs(dy) !== r || !R.inBounds(W.s, x, y)) continue;
        if (R.isPassable(R.getTile(W.s, x, y)) && !HOT[R.getTile(W.s, x, y)] && !R.unitAt(W.s, x, y) && !doorAt(W, x, y) && !holeAt(W, x, y)) best = [x, y];
      }
    }
    return best || c;
  }
  // 倒れた味方（ルールで消えた・体当たりで HP 0）は、最後に通った立ち直る場所から、仲間みんな HP いっぱいで
  function revive(W, S) {
    S = S || W.S;
    var u = lead(W);
    if (u && u.hp > 0) return;
    var at = freeNear(W, W.checkpoint), facing = u ? u.facing : 'right';
    W.party.forEach(function (p) { p.hp = S.player.hp; p.burn = 0; });
    if (u) { u.x = at[0]; u.y = at[1]; u.hp = u.maxHp; u.burn = 0; }
    else {
      var old = W.pl[W.unitId];
      u = putLead(W, S, at, facing);
      if (old) W.pl[u.id] = old;
    }
    W.falls++;
    pl(W, u.id).hurtT = 0;
    emit(W, 'revive', [{ type: 'revive', id: u.id, cells: [at], text: '立ち直った' }]);
  }

  // ---- 動く・向く・撃つ（操作している味方）
  function canWalk(W, x, y) {
    return R.inBounds(W.s, x, y) && R.isPassable(R.getTile(W.s, x, y)) && !R.unitAt(W.s, x, y) && !holeAt(W, x, y);
  }
  // 入口に入ろうとしたら、そこへは進まずに W.enter を立てる（画面が区画へ行く・ほかの地図へ移る）
  function walk(W, S, dir, turnOnly) {
    var u = lead(W); if (!u) return false;
    var p = pl(W, u.id);
    u.facing = dir;
    if (turnOnly || p.moveT < S.player.stepSec) return false;
    var x = u.x + DIRS[dir].dx, y = u.y + DIRS[dir].dy;
    var hole = holeAt(W, x, y);
    if (hole) { p.moveT = 0; encounter(W, hole, false); return false; }   // 開いた穴に入る: もう一度突入
    if (!canWalk(W, x, y)) return false;
    var d = doorAt(W, x, y);
    if (d) {
      p.moveT = 0;
      syncParty(W);
      W.enter = { ch: d.ch, door: d.def, key: doorKey(W, d), from: [u.x, u.y] };
      return false;
    }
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
    // 開いた穴に魔法が届いた: もう一度突入
    var cast = r.events.filter(function (e) { return e.type === 'cast'; })[0];
    var hit = cast && cast.cells.map(function (c) { return holeAt(W, c[0], c[1]); }).filter(Boolean)[0];
    take(W, r, 'shot', before);
    if (hit) encounter(W, hit, false);
    var u2 = R.findUnit(W.s, u.id); if (u2) u2.acted = false;
    return true;
  }

  // ---- 地図から地図へ・区画へ行って戻る
  // 区画へ行く前に、今の外をそのまま控える（区画から戻ったら、同じ外の続きから）
  function save(W) {
    syncParty(W);
    return JSON.parse(JSON.stringify({ mapId: W.mapId, s: W.s, checkpoint: W.checkpoint, party: W.party, active: W.active, unitId: W.unitId,
      cleared: W.cleared, kills: W.kills, falls: W.falls, step: W.step,
      open: W.spots.filter(function (p) { return p.open; }).map(function (p) { return p.ch; }) }));
  }
  function load(S, data) {
    var map = M.find(data && data.mapId);
    if (!map) return null;
    var W = build(S, map);
    W.s = data.s; W.checkpoint = data.checkpoint; W.party = data.party; W.active = data.active; W.unitId = data.unitId;
    W.cleared = data.cleared || {}; W.kills = data.kills || 0; W.falls = data.falls || 0;
    W.step = typeof data.step === 'number' ? data.step : -1;
    W.spots.forEach(function (p) {
      p.open = (data.open || []).indexOf(p.ch) >= 0;
      if (spotDone(W, p)) W.checks.push([p.x, p.y]);
    });
    if (!lead(W)) revive(W, S);
    return W;
  }
  // ほかの地図へ（仲間の HP・クリアした入口・数えは持っていく）。dest: { map, at }
  function travel(W, S, dest) {
    var map = dest && M.find(dest.map);
    if (!map) return W;
    syncParty(W);
    return build(S, map, { at: dest.at, party: W.party, active: W.active, cleared: W.cleared, kills: W.kills, falls: W.falls });
  }
  // 区画から戻ってきた: trip = { world: save(W), ch: 入口の文字 }、result = 'clear'（クリアした）か、それ以外（やめて戻った）
  //   クリア: その入口をクリアにして、after に従う（ほかの地図へ／'end' ならここまで／なしなら入口の前）。やめた: 入口の前
  function back(S, trip, result) {
    var W = load(S, trip && trip.world);
    if (!W) return null;
    var d = W.doors.filter(function (o) { return o.ch === trip.ch; })[0];
    if (!d || result !== 'clear') return W;
    W.cleared[doorKey(W, d)] = true;
    var after = d.def.after;
    if (after === 'end') { W.done = true; W.finished = true; return W; }   // finished: 順番の次へは進まず、ここまで
    if (after && after.map) return travel(W, S, after);
    return W;
  }

  // ---- アドベンチャーモードの順番（course は ADV_MAP.course(並べ替えた順) の結果）
  //   順番の i 番目へ進む。W は今の外（区画が最初のときは null）。返すもの:
  //     { kind: 'map', world }                … 地図。仲間の HP・倒した数・クリアした入口を持っていく
  //     { kind: 'stage', stage, name, step, world } … 区画のステージ（画面が外を控えて区画のページへ）
  //     { kind: 'end', world }                … 順番の最後のあと（ここまで）
  function stepAt(S, course, i, W) {
    var st = course[i];
    if (!st) { if (W) W.done = true; return { kind: 'end', world: W }; }
    if (st.map) {
      var map = M.find(st.map);
      if (!map) return stepAt(S, course, i + 1, W);   // ない地図は飛ばす
      if (W) syncParty(W);
      return { kind: 'map', world: build(S, map, W ? { party: W.party, active: W.active, cleared: W.cleared, kills: W.kills, falls: W.falls, step: i } : { step: i }) };
    }
    return { kind: 'stage', stage: st.stage, name: st.name || '', step: i, world: W };
  }
  // 外の終わり（G）に着いた: 順番の次へ。順番の外の地図（step が -1。#map= で開いた・順番から外れた）は、ここまで
  function nextStep(W, S, course) {
    if (W.step < 0) { W.done = true; return { kind: 'end', world: W }; }
    return stepAt(S, course, W.step + 1, W);
  }
  // 順番の区画から戻ってきた: trip = { world: save(W) か null, step: その区画の番 }
  //   クリア: 次へ。やめた: 前の地図の G の上から（外がなければ { kind: 'title' }。最初の画面へ）
  function backStep(S, course, trip, result) {
    var W = trip && trip.world ? load(S, trip.world) : null;
    if (result === 'clear') return stepAt(S, course, trip.step + 1, W);
    return W ? { kind: 'map', world: W } : { kind: 'title' };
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
      // 強い敵（オーナー 12/04「強い敵は移動してくる、攻撃を食らったらやられてしまう」）: 気づくと追ってくる。
      //   隣に来たら構え（bossWindup 秒）、そのあと1発で倒す体当たり。押して出口の道に入っても、自分で歩いて出てくる
      var boss = e.adv.role === 'boss';
      var notice = boss ? S.foes.bossNotice : e.adv.guard ? S.slime.guardNotice : S.slime.notice;
      if (!m.aware && d <= notice) m.aware = true;
      if (!m.aware && !e.adv.guard && e.adv.kind === 'slime' && S.slime.alert > 0 && R.enemiesOf(W.s).some(function (o) { return o !== e && W.mob[o.id] && W.mob[o.id].aware && dist(o, e) <= S.slime.alert; })) m.aware = true;   // 気づいた仲間の近くにいたら、いっしょに気づく（番をするスライムは持ち場を離れない）
      if (m.aware && d > Math.max(S.slime.forget, notice)) m.aware = false;
      var still = !!e.adv.still;
      var atkSec = boss ? S.foes.bossWindup : still ? S.foes.attackSec : S.slime.attackSec;
      m.near = d === 1;
      if (d === 1) {   // 隣にいたら体当たり
        faceTo(e, u);
        if (m.atk >= atkSec) { m.atk = 0; hurt(W, S, u, boss ? S.foes.bossDamage : still ? S.foes.damage : S.slime.damage, e); u = lead(W); if (!u) return; }
        return;
      }
      m.atk = boss ? 0 : Math.min(m.atk, atkSec * 0.5);   // 隣に来てから、少し間をおいて最初の体当たり（強い敵は構えの秒数まるごと）
      if (still) return;   // 動かない敵・硬い敵は歩かない
      if (!m.aware || m.move < (boss ? S.foes.bossStepSec : S.slime.stepSec)) return;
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
      text: (by.name || 'スライム') + 'の体当たりで' + amount + 'ダメージ（残りHP ' + Math.max(0, u.hp) + '）' }]);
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

  // 1こま進める。input: { dir: 押している向き（なければ null）, turnOnly: 向きだけ変える, shoot: 撃つを押した, swap: 仲間を切り替える }
  //   入口に入ろうとした（W.enter）・外の終わり（W.done）・仕掛けが開いた（W.encounter）のあとは止まる（画面が先へ進める）
  function update(W, S, dt, input) {
    W.S = S;
    R.BALANCE.breezeStays = !!(S.wind && S.wind.leave);
    if (W.done || W.enter || W.encounter) return;
    W.t += dt;
    Object.keys(W.pl).forEach(function (id) { var p = W.pl[id]; p.moveT += dt; p.shotT += dt; p.hurtT += dt; });
    input = input || {};
    if (input.dir) walk(W, S, input.dir, input.turnOnly);
    else { var u = lead(W); if (u) pl(W, u.id).moveT = Math.max(pl(W, u.id).moveT, S.player.stepSec); }   // 離したら、次に押したときすぐ歩ける
    if (input.swap) switchMember(W, S, 1);
    if (input.shoot) shoot(W, S);
    watchSpots(W);
    if (W.encounter) return;
    slimes(W, S, dt);
    clock(W, S, dt);
    watchSpots(W);   // 時間で燃え移ったときも同じ
  }

  var api = { build: build, update: update, take: take, lead: lead, walk: walk, shoot: shoot, switchMember: switchMember, save: save, load: load, travel: travel, back: back, stepAt: stepAt, nextStep: nextStep, backStep: backStep, syncParty: syncParty, doorAt: doorAt, holeAt: holeAt, covered: covered, spotDone: spotDone, settle: settle, goalEncounter: goalEncounter, found: found, clock: clock, slimes: slimes, distField: distField, HOT: HOT };
  if (NODE) module.exports = api;
  else root.ADV_WORLD = api;
})(this);
