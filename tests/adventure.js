/*
 * 外（アドベンチャー。adventure.html）のテスト。  node tests/adventure.js
 *   ルールの時間の部品（Rules.timeTargets・timeStep）が、ターン終了と同じ動きをすること。
 *   外の地図の置き方の約束（風が火山に届かない・燃え広がりが山に届かない）。
 *   外の動き（adventure/world.js）: 風でスライムを倒す・炎の門で燃え広がり・時間の進め方3つ・倒れたら立ち直る。
 *   画面（adventure/game.js）は node では動かないので、内蔵ブラウザで確かめる。オーナー 12/04
 */
var R = require('../game/rules.js');
var B = R.BALANCE;
var AS = require('../adventure/settings.js');
var AM = require('../adventure/map.js');
var AW = require('../adventure/world.js');

var passed = 0, failed = [];
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ' + name); }
  catch (e) { failed.push(name); console.log('  NG  ' + name); console.log('        ' + (e && e.message)); }
}
function eq(a, b, msg) { var x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error((msg ? msg + ': ' : '') + 'expected ' + y + ' but got ' + x); }
function ok(c, msg) { if (!c) throw new Error(msg || 'assertion failed'); }
function S0() { return AS.clone(AS.DEFAULTS); }
function run(W, S, sec, input) { var n = Math.round(sec / 0.05); for (var i = 0; i < n; i++) AW.update(W, S, 0.05, input); }
function place(W, x, y, dir) { var u = AW.lead(W); u.x = x; u.y = y; u.facing = dir; return u; }
function slimeAt(W, x, y) { var u = R.unitAt(W.s, x, y); return u && u.side === 'enemy' ? u : null; }

// 時間で変わるものが一通りある盤面
function busy() {
  var s = R.createState({ size: 8, blank: true });
  s.enemyActs = false; s.conditions = [];
  R.setTile(s, 1, 1, 'fire'); R.setTile(s, 2, 1, 'forest'); R.setTile(s, 1, 2, 'forest');
  R.setTile(s, 4, 4, 'smallfire'); R.setTile(s, 5, 4, 'breeze'); R.setTile(s, 6, 4, 'gale'); R.setTile(s, 6, 6, 'petals');
  R.setTile(s, 0, 7, 'volcano');
  var a = R.addAlly(s, 'wind', 1, 1, 'up'); a.hp = 9;
  var e = R.addEnemy(s, 'water', 1, 7, 'up'); e.hp = 9;   // 火山の隣
  var e2 = R.addEnemy(s, 'water', 5, 5, 'up'); e2.hp = 9; e2.burn = 2;
  return s;
}

console.log('\n■ ルールの時間の部品（ターン終了と同じ）');
test('timeStep "all" はターン終了の時間の処理と同じ盤面・HP になる', function () {
  var s = busy();
  var a = R.timeStep(s, 'all'), b = R.endTurn(s);
  ok(a.ok && b.ok);
  eq(a.state.tiles, b.state.tiles, '地形');
  eq(a.state.units.map(function (u) { return [u.id, u.hp, u.burn]; }), b.state.units.map(function (u) { return [u.id, u.hp, u.burn]; }), 'HP と火傷');
});
test('timeTargets: 種類ごとに、いま起きうるマス・者を返す', function () {
  var s = busy();
  eq(R.timeTargets(s, 'catch').length, 2, '炎の隣の森');
  eq(R.timeTargets(s, 'breeze'), [[5, 4]]);
  eq(R.timeTargets(s, 'gale'), [[6, 4]]);
  eq(R.timeTargets(s, 'smallfire'), [[4, 4]]);
  eq(R.timeTargets(s, 'fireDamage'), ['P1'], '炎の上の味方');
  eq(R.timeTargets(s, 'heat'), ['E2'], '火山の隣の敵');
  eq(R.timeTargets(s, 'burn'), ['E3'], '火傷の敵');
});
test('timeStep: その種類だけ起き、only でマスを絞れる', function () {
  var s = busy();
  var r = R.timeStep(s, 'breeze');
  eq(R.getTile(r.state, 5, 4), 'empty'); eq(R.getTile(r.state, 6, 4), 'gale', 'ほかの種類は起きない'); eq(R.getTile(r.state, 2, 1), 'forest');
  r = R.timeStep(s, 'catch', [[2, 1]]);
  eq(R.getTile(r.state, 2, 1), 'fire'); eq(R.getTile(r.state, 1, 2), 'forest', '絞った外は燃え移らない');
  r = R.timeStep(s, 'fireDamage', ['P1']);
  eq(R.findUnit(r.state, 'P1').hp, 9 - B.fireTileDamage);
  eq(R.findUnit(s, 'P1').hp, 9, '受け取った状態は書き換えない');
  ok(!R.timeStep(s, 'nothing').ok, '知らない種類は断る');
});

console.log('\n■ 外の地図の置き方');
var S = S0(), W0 = AW.build(S);
function walkable(s, x, y) { return R.inBounds(s, x, y) && R.isPassable(R.getTile(s, x, y)); }
function windReach() { return B.breezeLength + (B.grow.enabled ? B.grow.galeLength : 0); }
test('風が火山に届かない（どこに立って、どちらを向いても）', function () {
  var s = W0.s, bad = [];
  for (var y = 0; y < W0.h; y++) for (var x = 0; x < W0.w; x++) {
    if (!walkable(s, x, y)) continue;
    R.DIR_ORDER.forEach(function (d) {
      for (var i = 1; i <= windReach(); i++) {
        var cx = x + R.DIRS[d].dx * i, cy = y + R.DIRS[d].dy * i;
        if (!R.inBounds(s, cx, cy)) break;
        var t = R.getTile(s, cx, cy);
        if (t === 'volcano') { bad.push([x, y, d]); break; }
        if (!R.isPassable(t) || t === 'fire' || t === 'smallfire') break;
      }
    });
  }
  eq(bad, []);
});
test('燃え広がりが山・火山に届かない（炎に風を当てられる向きすべて）', function () {
  var s = W0.s, bad = [], len = B.spread.maxLength + (B.grow.enabled ? B.grow.galeSpreadBonus : 0);
  for (var y = 0; y < W0.h; y++) for (var x = 0; x < W0.w; x++) {
    if (R.getTile(s, x, y) !== 'fire') continue;
    R.DIR_ORDER.forEach(function (d) {
      var D = R.DIRS[d];
      var b1 = walkable(s, x - D.dx, y - D.dy), b2 = walkable(s, x - 2 * D.dx, y - 2 * D.dy) && R.getTile(s, x - D.dx, y - D.dy) === 'empty';
      if (!b1 && !b2) return;   // そちらから風を当てられる場所がない
      for (var i = 1; i <= len; i++) {
        var cx = x + D.dx * i, cy = y + D.dy * i;
        if (!R.inBounds(s, cx, cy)) break;
        var t = R.getTile(s, cx, cy);
        if (t === 'mountain' || t === 'volcano') { bad.push([x, y, d]); break; }
      }
    });
  }
  eq(bad, []);
});
test('はじめの場所から外の終わりまで歩いて行ける（炎の上も通れる）', function () {
  var s = W0.s, seen = {}, q = [W0.start], k = function (c) { return c[0] + ',' + c[1]; };
  seen[k(W0.start)] = true;
  while (q.length) {
    var c = q.shift();
    R.DIR_ORDER.forEach(function (d) {
      var n = [c[0] + R.DIRS[d].dx, c[1] + R.DIRS[d].dy];
      if (!seen[k(n)] && walkable(s, n[0], n[1])) { seen[k(n)] = true; q.push(n); }
    });
  }
  ok(W0.goal.length && W0.goal.every(function (g) { return seen[k(g)]; }));
});
test('区間ごとの中身: 区間1 は炎なし・スライム、区間2 は炎のそばに番のスライム、区間3 はスライムの群れ', function () {
  var s = W0.s, fire = function (x0, x1) { var n = 0; for (var y = 0; y < W0.h; y++) for (var x = x0; x <= x1; x++) if (R.getTile(s, x, y) === 'fire') n++; return n; };
  var mobs = function (x0, x1, guard) { return R.enemiesOf(s).filter(function (e) { return e.x >= x0 && e.x <= x1 && !!e.adv.guard === guard; }).length; };
  eq(fire(0, 21), 0); ok(mobs(0, 21, false) >= 3);
  ok(fire(22, 39) >= 3); ok(mobs(22, 39, true) >= 4);
  ok(fire(40, 59) >= 3); ok(mobs(40, 59, false) >= 8);
});

console.log('\n■ 外の動き');
test('風の直撃でスライムが倒れ、運ばれる', function () {
  var S = S0(), W = AW.build(S);
  place(W, 7, 5, 'right');   // 2マス右に (9,5) のスライム
  ok(slimeAt(W, 9, 5));
  run(W, S, 0.05, { shoot: true });
  ok(!slimeAt(W, 9, 5) && !slimeAt(W, 10, 5), '倒れた');
  eq(W.kills, 1);
  eq(R.getTile(W.s, 8, 5), 'breeze', '風が残る');
});
test('いつでも撃てる（次に撃てるまでの間のあと、もう一度）', function () {
  var S = S0(), W = AW.build(S);
  place(W, 3, 3, 'down');
  ok(AW.shoot(W, S)); ok(!AW.shoot(W, S), 'すぐは撃てない');
  run(W, S, S.player.shotSec + 0.05, {});
  ok(AW.shoot(W, S), '間のあとは撃てる');
});
test('スライムを狙うと、風の通り道の炎で燃え広がりが起き、番のスライムが倒れる', function () {
  var S = S0(), W = AW.build(S);
  place(W, 21, 4, 'right');   // 右に炎の門 (22,4)、その向こうに番 (23,4)(24,4)
  run(W, S, 0.05, { shoot: true });
  ok(!slimeAt(W, 23, 4) && !slimeAt(W, 24, 4), '倒れた');
  eq([23, 24, 25].map(function (x) { return R.getTile(W.s, x, 4); }), ['smallfire', 'smallfire', 'smallfire']);
  eq(R.getTile(W.s, 22, 4), 'fire', '元の炎はそのまま');
  ok(W.out.some(function (o) { return o.events.some(function (e) { return e.type === 'finisher' && e.name === '燃え広がり'; }); }));
});
test('マスごと: 風・小さな炎は、できてからの秒数で消える', function () {
  var S = S0(), W = AW.build(S);
  place(W, 21, 10, 'right');
  run(W, S, 0.05, { shoot: true });
  eq(R.getTile(W.s, 23, 10), 'smallfire');
  run(W, S, S.time.parts.smallfire - 0.3, {});
  eq(R.getTile(W.s, 23, 10), 'smallfire', 'まだ');
  run(W, S, 0.5, {});
  eq(R.getTile(W.s, 23, 10), 'empty', '消えた');
  place(W, 3, 3, 'down');
  run(W, S, 1, {}); run(W, S, 0.05, { shoot: true });
  eq(R.getTile(W.s, 3, 4), 'breeze');
  run(W, S, S.time.parts.breeze + 0.1, {});
  eq(R.getTile(W.s, 3, 4), 'empty');
});
test('種類ごと・まとめて・0 は起きない', function () {
  var S = S0(); S.time.mode = 'kind'; S.time.parts.breeze = 2;
  var W = AW.build(S); place(W, 3, 3, 'down');
  run(W, S, 1.5, {}); run(W, S, 0.05, { shoot: true });   // 1.55 秒に撃つ → 2 秒の区切りで消える
  run(W, S, 0.5, {});
  eq(R.getTile(W.s, 3, 4), 'empty', '種類ごとは◯秒おきに全部（撃ってからの長さによらない）');
  S = S0(); S.time.mode = 'together'; S.time.together = 1;
  W = AW.build(S); place(W, 3, 3, 'down'); run(W, S, 0.05, { shoot: true });
  run(W, S, 0.8, {}); eq(R.getTile(W.s, 3, 4), 'breeze');
  run(W, S, 0.3, {}); eq(R.getTile(W.s, 3, 4), 'empty');
  S = S0(); S.time.parts.breeze = 0;
  W = AW.build(S); place(W, 3, 3, 'down'); run(W, S, 0.05, { shoot: true });
  run(W, S, 10, {}); eq(R.getTile(W.s, 3, 4), 'breeze', '0 は起きない');
});
test('炎の上にいると◯秒ごとにダメージ（味方にも同じ）', function () {
  var S = S0(); S.slime.damage = 0;   // 隣の番のスライムの体当たりは数えない
  var W = AW.build(S);
  var u = place(W, 22, 4, 'left');
  var hp = u.hp;
  run(W, S, S.time.parts.fireDamage + 0.05, {});
  eq(AW.lead(W).hp, hp - B.fireTileDamage);
});
test('スライムは気づくと追ってきて、隣で体当たり。HP 0 で立ち直る場所へ', function () {
  var S = S0(); S.player.hp = 1;
  var W = AW.build(S);
  place(W, 9, 7, 'up');   // (9,5) のスライムから2マス
  run(W, S, 3, {});
  ok(W.falls >= 1, '倒れて立ち直った');
  var u = AW.lead(W);
  eq([u.x, u.y], W.checkpoint); eq(u.hp, 1);
});
test('スライムは炎を避けるので、炎の門の向こうにたまる', function () {
  var S = S0(), W = AW.build(S);
  var far = R.enemiesOf(W.s).filter(function (e) { return e.x > 40; }).map(function (e) { return e.id; });
  place(W, 39, 7, 'right');
  run(W, S, 8, {});
  ok(far.every(function (id) { var e = R.findUnit(W.s, id); return e && e.x > 40; }), '門を越えない');
  ok(slimeAt(W, 41, 7), '門のすぐ向こうにいる');
});
test('番をするスライムは、仲間に呼ばれても持ち場を離れない', function () {
  var S = S0(), W = AW.build(S);
  place(W, 20, 7, 'up');   // 区間1 のスライムは気づいて寄ってくる。番 (23,4) は2マス先の炎の向こう
  run(W, S, 4, {});
  ok(slimeAt(W, 23, 4) && slimeAt(W, 24, 4), '番はそのまま');
});
test('外の終わりに着くと止まる', function () {
  var S = S0(), W = AW.build(S);
  place(W, 57, 7, 'right');
  R.enemiesOf(W.s).forEach(function (e) { e.adv.guard = true; });
  run(W, S, 0.05, { dir: 'right' });
  ok(W.done);
});

console.log('\n■ 外の設定');
test('覚えていた値をそろえる（知らない項目・型の違い・範囲の外）', function () {
  var m = AS.merge({ time: { mode: 'weird', parts: { breeze: 99 } }, player: { hp: '3' }, foo: 1 });
  eq(m.time.mode, AS.DEFAULTS.time.mode); eq(m.time.parts.breeze, 20); eq(m.player.hp, AS.DEFAULTS.player.hp);
  ok(!('foo' in m));
  eq(AS.diff(m), { time: { parts: { breeze: 20 } } });
});
test('設定の項目は、はじめの値をすべて持つ', function () {
  AS.ITEMS.forEach(function (it) { ok(AS.get(AS.DEFAULTS, it.path) !== undefined, it.path); });
});

console.log('\n' + passed + ' 件成功 / ' + failed.length + ' 件失敗');
if (failed.length) process.exit(1);
