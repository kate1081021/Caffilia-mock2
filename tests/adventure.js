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
var AST = require('../adventure/stages.js');
var SIO = require('../game/stages_io.js');
var AW = require('../adventure/world.js');
var KAZAN = AM.find('kazan');   // 火山地帯（一覧の最初は「風で押す」）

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
var S = S0(), W0 = AW.build(S, KAZAN);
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
test('はじめの場所から入口まで歩いて行ける（炎の上も通れる）', function () {
  var s = W0.s, seen = {}, q = [W0.start], k = function (c) { return c[0] + ',' + c[1]; };
  seen[k(W0.start)] = true;
  while (q.length) {
    var c = q.shift();
    R.DIR_ORDER.forEach(function (d) {
      var n = [c[0] + R.DIRS[d].dx, c[1] + R.DIRS[d].dy];
      if (!seen[k(n)] && walkable(s, n[0], n[1])) { seen[k(n)] = true; q.push(n); }
    });
  }
  var ends = W0.goal.concat(W0.doors.map(function (d) { return [d.x, d.y]; }));
  ok(ends.length && ends.every(function (g) { return seen[k(g)]; }));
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
  var S = S0(), W = AW.build(S, KAZAN);
  place(W, 7, 5, 'right');   // 2マス右に (9,5) のスライム
  ok(slimeAt(W, 9, 5));
  run(W, S, 0.05, { shoot: true });
  ok(!slimeAt(W, 9, 5) && !slimeAt(W, 10, 5), '倒れた');
  eq(W.kills, 1);
  eq(R.getTile(W.s, 8, 5), 'empty', '風は何も残さない（外のはじめの値。オーナー 12/04）');
  S.wind.leave = true;
  W = AW.build(S, KAZAN); place(W, 7, 5, 'right'); run(W, S, 0.05, { shoot: true });
  eq(R.getTile(W.s, 8, 5), 'breeze', '設定で入にすると残る');
});
test('いつでも撃てる（次に撃てるまでの間のあと、もう一度）', function () {
  var S = S0(), W = AW.build(S, KAZAN);
  place(W, 3, 3, 'down');
  ok(AW.shoot(W, S)); ok(!AW.shoot(W, S), 'すぐは撃てない');
  run(W, S, S.player.shotSec + 0.05, {});
  ok(AW.shoot(W, S), '間のあとは撃てる');
});
test('スライムを狙うと、風の通り道の炎で燃え広がりが起き、番のスライムが倒れる', function () {
  var S = S0(), W = AW.build(S, KAZAN);
  place(W, 21, 4, 'right');   // 右に炎の門 (22,4)、その向こうに番 (23,4)(24,4)
  run(W, S, 0.05, { shoot: true });
  ok(!slimeAt(W, 23, 4) && !slimeAt(W, 24, 4), '倒れた');
  eq([23, 24, 25].map(function (x) { return R.getTile(W.s, x, 4); }), ['smallfire', 'smallfire', 'smallfire']);
  eq(R.getTile(W.s, 22, 4), 'fire', '元の炎はそのまま');
  ok(W.out.some(function (o) { return o.events.some(function (e) { return e.type === 'finisher' && e.name === '燃え広がり'; }); }));
});
test('マスごと: 風・小さな炎は、できてからの秒数で消える', function () {
  var S = S0(); S.wind.leave = true;   // 風を残して、消えるまでを見る
  var W = AW.build(S, KAZAN);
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
  var S = S0(); S.wind.leave = true; S.time.mode = 'kind'; S.time.parts.breeze = 2;
  var W = AW.build(S, KAZAN); place(W, 3, 3, 'down');
  run(W, S, 1.5, {}); run(W, S, 0.05, { shoot: true });   // 1.55 秒に撃つ → 2 秒の区切りで消える
  run(W, S, 0.5, {});
  eq(R.getTile(W.s, 3, 4), 'empty', '種類ごとは◯秒おきに全部（撃ってからの長さによらない）');
  S = S0(); S.wind.leave = true; S.time.mode = 'together'; S.time.together = 1;
  W = AW.build(S, KAZAN); place(W, 3, 3, 'down'); run(W, S, 0.05, { shoot: true });
  run(W, S, 0.8, {}); eq(R.getTile(W.s, 3, 4), 'breeze');
  run(W, S, 0.3, {}); eq(R.getTile(W.s, 3, 4), 'empty');
  S = S0(); S.wind.leave = true; S.time.parts.breeze = 0;
  W = AW.build(S, KAZAN); place(W, 3, 3, 'down'); run(W, S, 0.05, { shoot: true });
  run(W, S, 10, {}); eq(R.getTile(W.s, 3, 4), 'breeze', '0 は起きない');
});
test('炎の上にいると◯秒ごとにダメージ（味方にも同じ）', function () {
  var S = S0(); S.slime.damage = 0;   // 隣の番のスライムの体当たりは数えない
  var W = AW.build(S, KAZAN);
  var u = place(W, 22, 4, 'left');
  var hp = u.hp;
  run(W, S, S.time.parts.fireDamage + 0.05, {});
  eq(AW.lead(W).hp, hp - B.fireTileDamage);
});
test('スライムは気づくと追ってきて、隣で体当たり。HP 0 で立ち直る場所へ', function () {
  var S = S0(); S.player.hp = 1;
  var W = AW.build(S, KAZAN);
  place(W, 9, 7, 'up');   // (9,5) のスライムから2マス
  run(W, S, 3, {});
  ok(W.falls >= 1, '倒れて立ち直った');
  var u = AW.lead(W);
  eq([u.x, u.y], W.checkpoint); eq(u.hp, 1);
});
test('スライムは炎を避けるので、炎の門の向こうにたまる', function () {
  var S = S0(), W = AW.build(S, KAZAN);
  var far = R.enemiesOf(W.s).filter(function (e) { return e.x > 40; }).map(function (e) { return e.id; });
  place(W, 39, 7, 'right');
  run(W, S, 8, {});
  ok(far.every(function (id) { var e = R.findUnit(W.s, id); return e && e.x > 40; }), '門を越えない');
  ok(slimeAt(W, 41, 7), '門のすぐ向こうにいる');
});
test('番をするスライムは、仲間に呼ばれても持ち場を離れない', function () {
  var S = S0(), W = AW.build(S, KAZAN);
  place(W, 20, 7, 'up');   // 区間1 のスライムは気づいて寄ってくる。番 (23,4) は2マス先の炎の向こう
  run(W, S, 4, {});
  ok(slimeAt(W, 23, 4) && slimeAt(W, 24, 4), '番はそのまま');
});
test('火山地帯は右の端の G でおわり（アドベンチャーモードの順番の次へ）', function () {
  var S = S0(), W = AW.build(S, KAZAN);
  place(W, 61, 7, 'right');
  R.enemiesOf(W.s).forEach(function (e) { e.adv.guard = true; });
  run(W, S, 0.05, { dir: 'right' });
  ok(W.done, 'G に着いた'); eq([AW.lead(W).x, AW.lead(W).y], [62, 7]);
  var t = W.t; run(W, S, 1, {}); eq(W.t, t, '止まっている');
});

console.log('\n■ 地図の一覧・入口・仲間');
// 試しの地図（テストの中だけ。一覧に足して、終わったら外す）
var T1 = { id: 'tA', name: '試しA', party: ['wind'], rows: ['@...1', '....2'], doors: { '1': { stage: 'tut:tut1', after: { map: 'tB', at: '3' } }, '2': { to: { map: 'tB', at: 'start' } } } };
var T2 = { id: 'tB', name: '試しB', party: ['wind', 'fire'], rows: ['@..3.', '....4'], doors: { '3': { stage: 'all:どこか' }, '4': { stage: 'all:おわり', after: 'end' } } };
function withMaps(fn) { AM.MAPS.push(T1, T2); try { fn(); } finally { AM.MAPS.splice(AM.MAPS.indexOf(T1), 2); } }
test('地図の入口: 区画のステージは tut: か all:、行き先の地図はある、行の長さがそろう', function () {
  AM.MAPS.forEach(function (m) {
    var w = m.rows[0].length;
    ok(m.rows.every(function (r) { return r.length === w; }), m.id + ' の行の長さ');
    Object.keys(m.doors || {}).forEach(function (ch) {
      var d = m.doors[ch];
      ok(m.rows.join('').indexOf(ch) >= 0, m.id + ' に入口 ' + ch + ' がある');
      if (d.stage) ok(/^(tut|all):.+/.test(d.stage), m.id + ':' + ch + ' のステージ');
      [d.after, d.to].forEach(function (a) { if (a && a !== 'end') ok(AM.find(a.map), m.id + ':' + ch + ' の行き先 ' + a.map); });
    });
  });
});
test('区画へ行く前に控え、クリアして戻ると after の地図の入口のそばへ（HP・クリアした入口・数えを持っていく）', function () {
  withMaps(function () {
    var S = S0(), W = AW.build(S, AM.find('tA'));
    AW.lead(W).hp = 4; W.kills = 2;
    place(W, 3, 0, 'right');
    run(W, S, 0.05, { dir: 'right' });
    ok(W.enter && W.enter.ch === '1');
    var trip = JSON.parse(JSON.stringify({ world: AW.save(W), ch: W.enter.ch }));
    var W2 = AW.back(S, trip, 'clear');
    eq(W2.mapId, 'tB'); ok(W2.cleared['tA:1']); eq(W2.kills, 2);
    var u = AW.lead(W2); eq(Math.abs(u.x - 3) + Math.abs(u.y - 0), 1, '入口3 のそば'); eq(u.hp, 4);
    eq(W2.party.map(function (p) { return p.magic; }), ['wind', 'fire'], 'この地図の仲間');
  });
});
test('やめて戻ると、同じ地図の入口の前から続き。クリアで after なしなら入口の前、after: end ならここまで', function () {
  withMaps(function () {
    var S = S0(), W = AW.build(S, AM.find('tB'));
    W.kills = 3;
    place(W, 2, 0, 'right'); run(W, S, 0.05, { dir: 'right' });
    ok(W.enter && W.enter.ch === '3');
    var trip = JSON.parse(JSON.stringify({ world: AW.save(W), ch: '3' }));
    var W2 = AW.back(S, trip, 'leave');
    eq(W2.mapId, 'tB'); eq([AW.lead(W2).x, AW.lead(W2).y], [2, 0]); eq(W2.kills, 3); ok(!W2.done && !W2.enter);
    var W3 = AW.back(S, trip, 'clear');
    ok(!W3.done, 'after なしは入口の前'); ok(W3.cleared['tB:3']); eq([AW.lead(W3).x, AW.lead(W3).y], [2, 0]);
    var W4 = AW.back(S, { world: trip.world, ch: '4' }, 'clear');
    ok(W4.done && W4.finished, 'after: end ならここまで（順番の次へは進まない）'); ok(W4.cleared['tB:4']);
  });
});
test('区画を通らない出口（to）は、travel でほかの地図のはじめへ', function () {
  withMaps(function () {
    var S = S0(), W = AW.build(S, AM.find('tA'));
    place(W, 4, 0, 'down');
    run(W, S, 0.05, { dir: 'down' });
    ok(W.enter && W.enter.door.to);
    var W2 = AW.travel(W, S, W.enter.door.to);
    eq(W2.mapId, 'tB'); eq([AW.lead(W2).x, AW.lead(W2).y], [0, 0]);
  });
});
test('仲間を切り替えると、同じ場所・同じ向きで次の魔法の仲間が出て、HP はそれぞれ', function () {
  withMaps(function () {
    var S = S0(), W = AW.build(S, AM.find('tB'));
    var u = AW.lead(W); u.hp = 3; u.facing = 'down';
    ok(AW.switchMember(W, S, 1));
    var v = AW.lead(W); eq(v.magic, 'fire'); eq([v.x, v.y, v.facing], [0, 0, 'down']); eq(v.hp, S.player.hp);
    eq(R.alliesOf(W.s).length, 1, '地図の上には1人だけ');
    AW.switchMember(W, S, 1); eq(AW.lead(W).magic, 'wind'); eq(AW.lead(W).hp, 3);
    var W1 = AW.build(S, KAZAN); ok(!AW.switchMember(W1, S, 1), '1人なら切り替えない');
  });
});

console.log('\n■ アドベンチャーモードの順番');
test('はじめの順番: 風で押す → 火山地帯 → まとめ。地図はどれもある', function () {
  eq(AM.course(null).map(AM.stepKey), ['map:oshi', 'map:kazan', 'stage:adv:matome']);
  AM.COURSE.forEach(function (st) { if (st.map) ok(AM.find(st.map), st.map); else ok(/^(adv|tut|all):.+/.test(st.stage), st.stage); });
  eq(AM.stepName(AM.COURSE[1]), '火山地帯'); eq(AM.stepName(AM.COURSE[2]), 'まとめ');
});
test('並べ替えた順: 知らない鍵は飛ばし、入っていないもの（あとから足したもの）は末尾', function () {
  eq(AM.course(['stage:adv:matome', 'map:nai', 'map:kazan']).map(AM.stepKey), ['stage:adv:matome', 'map:kazan', 'map:oshi']);
  eq(AM.course(['map:kazan', 'map:kazan']).map(AM.stepKey), ['map:kazan', 'map:oshi', 'stage:adv:matome']);
});
test('G に着くと順番の次の地図へ（倒した数・仲間の HP を持っていく）。区画なら控えて区画へ、最後のあとはここまで', function () {
  var S = S0(), C = AM.course(null);
  var r0 = AW.stepAt(S, C, 0, null); eq(r0.kind, 'map'); eq(r0.world.mapId, 'oshi'); eq(r0.world.step, 0);
  var W = r0.world; W.kills = 4; AW.lead(W).hp = 2; W.done = true;
  var r1 = AW.nextStep(W, S, C); eq(r1.kind, 'map'); eq(r1.world.mapId, 'kazan'); eq(r1.world.step, 1); eq(r1.world.kills, 4); eq(AW.lead(r1.world).hp, 2);
  var r2 = AW.nextStep(r1.world, S, C); eq(r2.kind, 'stage'); eq(r2.stage, 'adv:matome'); eq(r2.step, 2); eq(r2.name, 'まとめ');
  var trip = JSON.parse(JSON.stringify({ world: AW.save(r2.world), step: r2.step }));
  var back = AW.backStep(S, C, trip, 'clear'); eq(back.kind, 'end'); ok(back.world.done); eq(back.world.mapId, 'kazan'); eq(back.world.kills, 4);
  var left = AW.backStep(S, C, trip, 'leave'); eq(left.kind, 'map'); eq(left.world.mapId, 'kazan'); ok(!left.world.done);
});
test('入れ替えた順でも進める: 区画が最初・区画が続く・地図が最後', function () {
  var S = S0(), C = AM.course(['stage:adv:matome', 'map:kazan', 'map:oshi']);
  var r0 = AW.stepAt(S, C, 0, null); eq(r0.kind, 'stage'); eq(r0.world, null);
  var trip = JSON.parse(JSON.stringify({ world: null, step: 0 }));
  eq(AW.backStep(S, C, trip, 'leave').kind, 'title', '外がなければ最初の画面へ');
  var r1 = AW.backStep(S, C, trip, 'clear'); eq(r1.kind, 'map'); eq(r1.world.mapId, 'kazan'); eq(r1.world.step, 1);
  r1.world.done = true;
  var r2 = AW.nextStep(r1.world, S, C); eq(r2.world.mapId, 'oshi');
  r2.world.done = true;
  var r3 = AW.nextStep(r2.world, S, C); eq(r3.kind, 'end'); ok(r3.world.done);
  var C2 = [{ stage: 'tut:a' }, { stage: 'tut:b' }];
  var s1 = AW.backStep(S, C2, { world: null, step: 0 }, 'clear'); eq(s1.kind, 'stage'); eq(s1.stage, 'tut:b'); eq(s1.step, 1);
});
test('順番の外の地図（#map= で開いた など）は、G でここまで', function () {
  var S = S0(), W = AW.build(S, KAZAN); eq(W.step, -1);
  W.done = true; eq(AW.nextStep(W, S, AM.course(null)).kind, 'end');
});

console.log('\n■ 風で押す（oshi）');
var OSHI = AM.find('oshi');
function oshi() { var S = S0(); return { S: S, W: AW.build(S, OSHI) }; }
// その場所から撃つ（次に撃てるまで待ってから）
function blowAt(G, x, y, dir) { place(G.W, x, y, dir); run(G.W, G.S, G.S.player.shotSec + 0.05, {}); ok(AW.shoot(G.W, G.S), '撃てる ' + x + ',' + y); }
function rockOf(W) { return W.s.units.filter(function (u) { return u.kind === 'rock' && u.y > 7; })[0] || null; }   // 通路の岩（硬い敵の先の岩は、仕掛けのふさぎ）
function foe(W, role) { return R.enemiesOf(W.s).filter(function (e) { return e.adv && e.adv.role === role; })[0] || null; }
test('一覧の最初は「風で押す」（火山地帯より前）', function () {
  eq(AM.MAPS[0].id, 'oshi'); ok(AM.MAPS.indexOf(KAZAN) > 0);
});
test('置いたもの: 岩1つ・スライム2・動かない敵・硬い敵・強い敵。スライムは岩でつぶれる', function () {
  var W = oshi().W;
  eq([rockOf(W).x, rockOf(W).y], [5, 14]);
  var sl = R.enemiesOf(W.s).filter(function (e) { return e.adv.kind === 'slime'; });
  eq(sl.length, 2); ok(sl.every(function (e) { return e.squish; }));
  eq(['guard', 'hard', 'boss'].map(function (r) { var e = foe(W, r); return [e.x, e.y]; }), [[5, 15], [9, 6], [8, 2]]);
  eq(R.getTile(W.s, 5, 7), 'crumble'); eq(R.getTile(W.s, 0, 0), 'abyss');
});
test('動かない敵は、奥へは押せない（後ろが岩）。横から押すとどく。風だけでは倒れない', function () {
  var G = oshi(), g = foe(G.W, 'guard');
  blowAt(G, 5, 16, 'up');
  var g1 = R.findUnit(G.W.s, g.id);
  eq([g1.x, g1.y], [5, 15], '岩でふさがっている');
  eq([rockOf(G.W).x, rockOf(G.W).y], [5, 14], '岩も動かない（風は敵で止まる）');
  ok(g1.hp > 1, '倒れない');
  blowAt(G, 3, 15, 'right');
  var g2 = R.findUnit(G.W.s, g.id); eq([g2.x, g2.y], [6, 15]);
});
test('岩を7回押すと、スライム2つがつぶれ、崩れる壁と岩が両方壊れて通れる', function () {
  var G = oshi();
  blowAt(G, 3, 15, 'right');   // 動かない敵をどかす
  for (var i = 0; i < 7; i++) blowAt(G, 5, 15 - i, 'up');
  eq(rockOf(G.W), null, '岩は壊れた');
  eq(R.getTile(G.W.s, 5, 7), 'empty', '崩れる壁も壊れた');
  eq(G.W.kills, 2, 'スライム2つ');
});
test('硬い敵は右へ2回押すと奈落へ落ちる。強い敵も押して落とせる。G でここまで', function () {
  var G = oshi(); G.S.foes.bossStepSec = 5;   // 押して落とすことだけを見る（追ってくるのは下で）
  blowAt(G, 7, 6, 'right'); var h = foe(G.W, 'hard'); eq([h.x, h.y], [10, 6]);
  blowAt(G, 9, 6, 'right'); eq(foe(G.W, 'hard'), null, '落ちた'); eq(G.W.kills, 1);
  blowAt(G, 10, 2, 'left'); blowAt(G, 9, 2, 'left'); blowAt(G, 8, 2, 'left');   // 2マス離れて押す（隣に立つと構えられる）
  eq(foe(G.W, 'boss'), null, '強い敵も落ちた');
  place(G.W, 8, 1, 'up'); run(G.W, G.S, 0.3, { dir: 'up' });
  ok(G.W.done, 'ここまで');
});
test('奈落へは歩いて入らない。動かない敵・硬い敵はその場から動かず、隣にいると体当たり', function () {
  var G = oshi(); G.S.player.hp = 9;
  place(G.W, 6, 1, 'left'); run(G.W, G.S, 0.5, { dir: 'left' });
  eq([AW.lead(G.W).x, AW.lead(G.W).y], [6, 1], '奈落の手前で止まる');
  place(G.W, 8, 6, 'right'); run(G.W, G.S, 3, {});
  var h = foe(G.W, 'hard'); eq([h.x, h.y], [9, 6], '動かない');
  ok(AW.lead(G.W).hp < 9 && AW.lead(G.W).hp > 0, '体当たりされた（小さいダメージ）');
});
test('強い敵は気づくと追ってきて、隣で構えてから1発で倒す。やられたらこの区間の最初から（オーナー 12/04）', function () {
  var G = oshi();
  place(G.W, 10, 3, 'up');   // 広場に入った所（強い敵から3マス）
  run(G.W, G.S, 0.5, {});
  ok(G.W.mob[foe(G.W, 'boss').id].aware, '気づいた');
  run(G.W, G.S, 4, {});
  eq(G.W.falls, 1, 'やられた');
  var me = AW.lead(G.W); eq([me.x, me.y], G.W.start, '最初の場所');
});
test('構えている間に押せば助かる', function () {
  var G = oshi();
  place(G.W, 10, 2, 'left');
  var k = foe(G.W, 'boss'), m = function () { return G.W.mob[k.id] || {}; };
  for (var i = 0; i < 100 && !m().near; i++) run(G.W, G.S, 0.05, {});
  ok(m().near, '隣に来た');
  run(G.W, G.S, G.S.foes.bossWindup * 0.5, {});   // 構えの途中
  ok(AW.shoot(G.W, G.S), '撃てる');
  var k2 = R.findUnit(G.W.s, k.id); eq(Math.abs(k2.x - 10) + Math.abs(k2.y - 2), 2, '1マス押し返した');
  eq(G.W.falls, 0, 'やられていない');
});
test('出口の道に押しこんでも、強い敵は自分で歩いて出てくる（行き止まりにならない）', function () {
  var G = oshi();
  var k = foe(G.W, 'boss'); k.x = 8; k.y = 1;
  place(G.W, 8, 3, 'up'); run(G.W, G.S, G.S.player.shotSec + 0.05, {});
  ok(AW.shoot(G.W, G.S));
  eq([R.findUnit(G.W.s, k.id).x, R.findUnit(G.W.s, k.id).y], [8, 0], '出口の道に入った');
  run(G.W, G.S, G.S.foes.bossStepSec + 0.1, {});
  ok(R.findUnit(G.W.s, k.id).y > 0, '出てきた');
});
test('味方が落ちたら、この区間の最初から', function () {
  var G = oshi();
  var u = AW.lead(G.W); u.x = 6; u.y = 2;
  var e = R.addAlly(G.W.s, 'wind', 7, 2, 'left');
  var r = R.act(G.W.s, e.id, { dir: 'left' });   // ほかの風で、味方が左の奈落へ（味方も同じ法則で落ちる）
  ok(r.ok, r.error);
  ok(r.events.some(function (ev) { return ev.type === 'push' && ev.combo === 'fall'; }), '落ちた');
  AW.take(G.W, r, 'shot');   // 撃ったあとと同じ受け取り方
  var me = AW.lead(G.W); eq([me.x, me.y], G.W.start, '最初の場所'); eq(G.W.falls, 1);
});

console.log('\n■ 仕掛け（発見 → ステージに突入）');
// 仕掛けのふさぎを、外で撃って開ける
function openOshi() { var G = oshi(); place(G.W, 16, 4, 'right'); run(G.W, G.S, 0.05, { shoot: true }); return G; }
function openKazan() { var S = S0(), W = AW.build(S, KAZAN); place(W, 36, 4, 'up'); run(W, S, 0.05, { shoot: true }); return { S: S, W: W }; }
test('仕掛けの書き方: 地図に文字があり、ふさぎは岩か枯れ草、行き先は作れるステージ', function () {
  AM.MAPS.forEach(function (m) {
    Object.keys(m.spots || {}).forEach(function (ch) {
      var p = m.spots[ch];
      eq(m.rows.join('').split(ch).length, 2, m.id + ' の ' + ch + ' は1つだけ');
      ok(p.cover === 'rock' || p.cover === 'grass', p.cover);
      if (/^adv:/.test(p.stage)) { var st = AST.find(p.stage); ok(st, p.stage); var b = SIO.build(R, st.def); ok(b.ok, b.error); }
      else ok(/^(tut|all):./.test(p.stage), p.stage);
    });
    var used = (m.rows.join('').match(/[xyz]/g) || []);
    used.forEach(function (ch) { ok((m.spots || {})[ch], m.id + ' の ' + ch + ' に中身がある'); });
  });
  eq(AST.find('adv:nai'), null); eq(AST.find('adv:constructor'), null); eq(AST.find('tut:tut1'), null);
});
test('岩: 押してどかすと穴が開き、突入。その間、外は止まる', function () {
  var G = oshi();
  run(G.W, G.S, 1, {}); eq(G.W.encounter, null, '何もしなければ開かない');
  G = openOshi();
  eq([G.W.encounter.ch, G.W.encounter.stage, G.W.encounter.first], ['x', 'adv:hashi', true]);
  var t = G.W.t; run(G.W, G.S, 1, { dir: 'right' }); eq(G.W.t, t, '止まっている');
});
test('枯れ草: 風だけでは開かない。炎に風を当てて、燃え広がりが届くと開く', function () {
  var S = S0(), W = AW.build(S, KAZAN);
  place(W, 35, 1, 'right'); run(W, S, 0.05, { shoot: true }); eq(W.encounter, null, '風だけ');
  eq(R.getTile(W.s, 36, 1), 'thicket');
  var G = openKazan(); eq(G.W.encounter.stage, 'adv:dryer');
  // 区間3 の応用: 下から上へ燃え広がらせる
  S = S0(); W = AW.build(S, KAZAN); place(W, 53, 13, 'up'); run(W, S, 0.05, { shoot: true });
  eq([W.encounter.ch, W.encounter.stage], ['y', 'adv:narabi']);
});
test('風・ドライヤーの写しは、もとのチュートリアルと同じ盤面', function () {
  var src = require('./golden/tutorials.json').stages.filter(function (s) { return s.key === AST.LIST.dryer.from; })[0].def, d = AST.LIST.dryer.def;
  ['name', 'rows', 'allies', 'enemies', 'template'].forEach(function (k) { eq(d[k], src[k], k); });
});
test('仕掛けが燃えても、火は山に届かない（火山が増えない）', function () {
  var G = openKazan(); AW.settle(G.W, G.S, 'leave');
  var before = G.W.s.tiles.filter(function (t) { return t === 'volcano'; }).length;
  run(G.W, G.S, 8, {});
  eq(G.W.s.tiles.filter(function (t) { return t === 'volcano'; }).length, before);
  eq(R.getTile(G.W.s, 36, 1), 'empty', '燃えた草は残らない');
});
test('クリア: 穴は静まり、仲間が元気になって、そこが立ち直る場所。もう突入しない', function () {
  var G = openOshi(); AW.lead(G.W).hp = 2;
  AW.settle(G.W, G.S, 'clear');
  eq(G.W.encounter, null); eq(AW.lead(G.W).hp, G.S.player.hp); eq(G.W.checkpoint, [17, 4]);
  eq(AW.found(G.W, ['oshi', 'kazan']), { n: 1, all: 3 });
  run(G.W, G.S, 1, { shoot: true, dir: 'right' }); eq(G.W.encounter, null);
  eq([AW.lead(G.W).x, AW.lead(G.W).y], [17, 4], '上を歩ける');
});
test('やめて戻る: 穴は開いたまま。撃っても、歩いて入っても、もう一度突入', function () {
  var G = openOshi(); AW.settle(G.W, G.S, 'leave');
  eq(G.W.cleared, {}); ok(AW.holeAt(G.W, 17, 4));
  run(G.W, G.S, 1, {}); eq(G.W.encounter, null, '勝手には始まらない');
  run(G.W, G.S, 0.05, { shoot: true }); eq([G.W.encounter.ch, G.W.encounter.first], ['x', false]);
  AW.settle(G.W, G.S, 'leave');
  run(G.W, G.S, 0.3, { dir: 'right' }); ok(G.W.encounter); eq(AW.lead(G.W).x, 16, '穴の上には乗らない');
});
test('控えて戻しても・地図を出入りしても、開いた穴とクリアは続く', function () {
  var G = openOshi(); AW.settle(G.W, G.S, 'leave');
  var W = AW.load(G.S, JSON.parse(JSON.stringify(AW.save(G.W))));
  ok(AW.holeAt(W, 17, 4)); run(W, G.S, 0.1, {}); eq(W.encounter, null);
  AW.settle(openOshi().W, G.S, 'clear');
  G = openOshi(); AW.settle(G.W, G.S, 'clear');
  W = AW.travel(G.W, G.S, { map: 'oshi' });
  eq(R.unitAt(W.s, 17, 4), null, '岩はもうない'); run(W, G.S, 0.1, {}); eq(W.encounter, null);
});
// クリアの手順を、画面と同じ「一斉」で打つ
function playStage(st, plan) {
  var keep = B.turnMode; B.turnMode = 'simul';
  try {
    var s = R.startBattle(SIO.build(R, st.def).state).state;
    plan.forEach(function (a) {
      if (s.result) return;
      var r = R.act(s, R.controllableOf(s)[0].id, { to: a[0].split(',').map(Number), dir: a[1] }); ok(r.ok, r.error);
      s = R.endTurn(r.state).state;
    });
    return s;
  } finally { B.turnMode = keep; }
}
test('ステージは、外で覚えたことでクリアできる', function () {
  Object.keys(AST.LIST).forEach(function (id) { eq(playStage(AST.LIST[id], AST.LIST[id].play).result, 'win', id); });
});
test('どのステージも、外の地図の四角をそのまま切り取ったもの（オーナー 12/27）', function () {
  var CH = { '.': '.', F: 'X', _: 'A', g: 'g', G: '.', x: '.', y: '.', z: '.' };
  Object.keys(AST.LIST).forEach(function (id) {
    var st = AST.LIST[id], c = st.cut, m = AM.find(c.map);
    st.def.rows.forEach(function (r, j) {
      eq(m.rows[c.y + j].slice(c.x, c.x + r.length).split('').map(function (ch) { return CH[ch] || ch; }).join(''), r, id + ' の ' + (j + 1) + '行目');
    });
    // 仕掛けや G は、切り取った四角の中にある
    var at = []; m.rows.forEach(function (r, y) { r.split('').forEach(function (ch, x) {
      var hit = (m.spots || {})[ch] ? m.spots[ch].stage === 'adv:' + id : ch === 'G' && AM.COURSE.some(function (s) { return s.stage === 'adv:' + id; });
      if (hit && x >= c.x && x < c.x + st.def.rows[0].length && y >= c.y && y < c.y + st.def.rows.length) at.push(ch);
    }); });
    eq(at.length, 1, id);
  });
});
test('まとめ: G を踏むと、その場所の上で始まる。やめると手前に戻り、また踏めば始まる。クリアで順番の次（ここまで）', function () {
  var S = S0(), W = AW.build(S, KAZAN, { step: 1 }), C = AM.course(null);
  eq([W.scene.x, W.scene.y, W.scene.stage], [62, 4, 'adv:matome']);
  run(W, S, 3, {}); eq(R.getTile(W.s, 66, 8), 'thicket', '始まるまで、枯れ草は燃えない');
  place(W, 61, 7, 'right'); run(W, S, 0.3, { dir: 'right' }); ok(W.done);
  var r = AW.nextStep(W, S, C); eq([r.kind, r.stage, r.step], ['stage', 'adv:matome', 2]);
  AW.goalEncounter(W, r.stage, r.step); ok(W.encounter.goal && !W.done);
  AW.settle(W, S, 'leave'); eq([AW.lead(W).x, AW.lead(W).y], [61, 7]); eq(W.encounter, null);
  run(W, S, 0.3, { dir: 'right' }); ok(W.done);
  AW.goalEncounter(W, r.stage, r.step); AW.settle(W, S, 'clear');
  eq(AW.stepAt(S, C, r.step + 1, W).kind, 'end');
});
test('まとめ: 炎がないと、同じ手では倒せない（シナジーが決め手）', function () {
  var st = JSON.parse(JSON.stringify(AST.LIST.matome)); st.def.rows = st.def.rows.map(function (r) { return r.replace('X', '.'); });
  var s = playStage(st, st.play); ok(s.result !== 'win'); ok(R.enemiesOf(s).length >= 3);
});
test('穴の上の橋: 進んでくる敵を正面から押しているだけでは、落ちない', function () {
  var s = playStage(AST.LIST.hashi, [['1,3', 'right'], ['1,3', 'right'], ['1,3', 'right'], ['1,3', 'right'], ['1,3', 'right']]);
  ok(s.result !== 'win'); eq(R.enemiesOf(s).length, 2);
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
