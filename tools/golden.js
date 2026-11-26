/*
 * 答え合わせの記録（golden）を作る。Unity の C# が、この JS のルールと同じに動くかを比べるため。
 *   チュートリアル4つ × ターンの形2つ（一斉・1人ずつ）で、手を自動で作って JS で打ち、
 *   1手ごとの状態と出来事を JSON に書き出す。C# は同じ手を打って、この JSON と比べる。
 *
 *   node tools/golden.js            → tests/golden/out/ に書き出す（中身は毎回同じ。日時などは入れない）
 *   node tools/golden.js --refresh  → 共有の置き場所からチュートリアルを読み直して tests/golden/tutorials.json を直す（読むだけ）
 *
 * 記録の形と比べ方: docs/答え合わせの記録.md
 * 手を選ぶのに決まった順の乱数（種つき）を使う。記録の手を選ぶためだけで、ゲームのルールには使わない。
 */
var fs = require('fs');
var path = require('path');
var ROOT = path.join(__dirname, '..');
var B = require(path.join(ROOT, 'game/balance.js'));
var R = require(path.join(ROOT, 'game/rules.js'));
var A = require(path.join(ROOT, 'tests/autoplay.js'));

var DATA = path.join(ROOT, 'tests/golden/tutorials.json');
var OUT = path.join(ROOT, 'tests/golden/out');
var SITE = 'https://caffilia-jkwzvlbc7.kate108superstar.workers.dev';
var MODES = ['simul', 'single'];
var WALKS = 12;          // 1ステージ・1つの形あたりの、決まった順で選ぶ手の本数
var WALK_TURNS = 6;      // 1本の長さ（ターン）
var CLEAR_TURNS = 10;    // クリアの手順を探すターンの上限
var BRUTE_MAX = 40000;   // 1ターンの手の組み合わせがこれより多いときは、総当たりをやめて自動プレイのビーム探索にする

// ---------------------------------------------------------------
// 記録に書くもの
// ---------------------------------------------------------------
var TEXT_KEYS = { text: 1, resultText: 1 };   // 文は画面が作るので比べない（書き出さない）
function strip(o) {
  if (Array.isArray(o)) return o.map(strip);
  if (o && typeof o === 'object') {
    var r = {};
    Object.keys(o).forEach(function (k) { if (!TEXT_KEYS[k] && o[k] !== undefined) r[k] = strip(o[k]); });
    return r;
  }
  return o;
}

// 手（action）: JSON でそのまま書ける形
//   { do: 'act', unit, to: [x,y], dir, shoot?: false }  動いて向いて撃つ（shoot: false は待機。一斉では構える）
//   { do: 'move', unit, to: [x,y] }                     移動だけ
//   { do: 'reorder', unit, delta: -1|1 }                【一斉】発動の順番を入れ替える
//   { do: 'claim' }                                     「クリアする」
//   { do: 'endTurn' }                                   ターン終了（一斉では、ここで構えが発動する）
function apply(s, a) {
  switch (a.do) {
    case 'act': return R.act(s, a.unit, a.shoot === false ? { to: a.to, dir: a.dir, shoot: false } : { to: a.to, dir: a.dir });
    case 'move': return R.move(s, a.unit, a.to);
    case 'reorder': return R.reorderStance(s, a.unit, a.delta);
    case 'claim': return R.claimSeal(s);
    case 'endTurn': return R.endTurn(s);
  }
  throw new Error('知らない手: ' + JSON.stringify(a));
}

function begin(stage, mode) {
  B.turnMode = mode;
  return R.startBattle(R.buildPreset(stage.def));
}

// 手の並びを最初から打ち直して、1手ごとに書き出す
function record(stage, mode, run, actions) {
  var st = begin(stage, mode), s = st.state;
  var rec = { run: run, start: { state: strip(s), events: strip(st.events) }, steps: [] };
  actions.forEach(function (a) {
    var r = apply(s, a);
    var step = { action: a, ok: !!r.ok };
    if (r.ok) { step.state = strip(r.state); step.events = strip(r.events); s = r.state; }
    else step.error = r.error;   // 人が読むためだけ。比べるのは ok だけ
    rec.steps.push(step);
  });
  rec.result = s.result || null;
  rec.turns = s.turn;
  return rec;
}

// ---------------------------------------------------------------
// クリアの手順: 1ターンずつ、操作できる味方の手の組み合わせを総当たりし、ターン終了まで打って一番よいものを選ぶ
//   （自動プレイのビーム探索は1人ずつ点数を見るので、③の「火山を作る → 風でつなぐ」を途中で捨ててしまう）
// ---------------------------------------------------------------
function unitOptions(s, u) {
  var out = [];
  Object.keys(R.reachableCells(s, u.id)).forEach(function (k) {
    var to = k.split(',').map(Number);
    R.DIR_ORDER.forEach(function (d) { out.push({ do: 'act', unit: u.id, to: to, dir: d }); });
    out.push({ do: 'act', unit: u.id, to: to, dir: u.facing, shoot: false });
  });
  return out;
}
function permutations(list) {
  if (list.length <= 1) return [list.slice()];
  var out = [];
  list.forEach(function (x, i) {
    permutations(list.slice(0, i).concat(list.slice(i + 1))).forEach(function (p) { out.push([x].concat(p)); });
  });
  return out;
}
function evalTurn(s0, seq) {
  var s = s0;
  for (var i = 0; i < seq.length; i++) {
    var r = apply(s, seq[i]);
    if (!r.ok) return null;
    s = r.state;
    if (s.result) break;
  }
  var before = s;
  if (!s.result) s = R.endTurn(s).state;
  var sc = A.score(before, s0);
  if (s.result === 'win') sc += 10000 - seq.length;
  if (s.result === 'lose') sc -= 10000;
  return { sc: sc, seq: seq };
}
function bestTurn(s0) {
  var ids = R.controllableOf(s0).map(function (u) { return u.id; });
  if (!ids.length) return [];
  var simul = R.simulOn();
  // 一斉: 構えた順は手の順では変わらない（構え直しは順番をそのまま）。順番は reorder で入れ替える
  var orders = simul ? [ids] : permutations(ids);
  var opts0 = ids.map(function (id) { return unitOptions(s0, R.findUnit(s0, id)).length; });
  var size = opts0.reduce(function (a, b) { return a * b; }, 1) * orders.length * (simul && ids.length > 1 ? 2 : 1);
  if (size > BRUTE_MAX) {
    return A.planTurn(s0, 12).map(function (a) {
      var o = { do: 'act', unit: a.id, to: a.to, dir: a.dir };
      if (a.shoot === false) o.shoot = false;
      return o;
    });
  }
  var best = null;
  function walk(s, order, k, seq) {
    if (k === order.length) {
      var tails = [[]];
      if (simul && order.length > 1) tails.push([{ do: 'reorder', unit: order[0], delta: 1 }]);
      tails.forEach(function (t) {
        var e = evalTurn(s0, seq.concat(t));
        if (e && (!best || e.sc > best.sc)) best = e;
      });
      return;
    }
    var u = R.findUnit(s, order[k]);
    unitOptions(s, u).forEach(function (o) {
      var r = apply(s, o);
      if (!r.ok) return;
      if (r.state.result) {
        var e = evalTurn(s0, seq.concat([o]));
        if (e && (!best || e.sc > best.sc)) best = e;
        return;
      }
      walk(r.state, order, k + 1, seq.concat([o]));
    });
  }
  orders.forEach(function (order) { walk(s0, order, 0, []); });
  return best ? best.seq : [];
}
function solve(stage, mode) {
  var s = begin(stage, mode).state, acts = [];
  for (var t = 0; t < CLEAR_TURNS && !s.result; t++) {
    bestTurn(s).forEach(function (a) {
      if (s.result) return;
      var r = apply(s, a);
      if (r.ok) { s = r.state; acts.push(a); }
    });
    if (!s.result && R.sealReady(s)) { acts.push({ do: 'claim' }); s = R.claimSeal(s).state; }
    if (!s.result) { acts.push({ do: 'endTurn' }); s = R.endTurn(s).state; }
  }
  return acts;
}

// ---------------------------------------------------------------
// 決まった順で選ぶたくさんの手（比べるためだけ。勝ち負けは気にしない）
// ---------------------------------------------------------------
function rng(seed) {
  var x = (seed >>> 0) || 1;
  return function () { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
function pick(rand, list) { return list[Math.floor(rand() * list.length)]; }
function walkActions(stage, mode, seed) {
  var rand = rng(seed), s = begin(stage, mode).state, acts = [];
  var simul = mode === 'simul', guard = 0;
  function push(a) { var r = apply(s, a); acts.push(a); if (r.ok) s = r.state; }
  while (!s.result && s.turn <= WALK_TURNS && guard++ < 400) {
    var ctl = R.controllableOf(s);
    var free = ctl.filter(function (u) { return !u.acted || (simul && R.restancing(u)); });
    var x = rand();
    if (x < 0.03) {   // 通らない手も少し混ぜる（ok: false になることを比べる）
      var other = s.units.filter(function (u) { return u.npc || u.side !== 'ally'; });
      if (other.length) { var o = pick(rand, other); push({ do: 'act', unit: o.id, to: [o.x, o.y], dir: o.facing }); continue; }
    }
    if (x < 0.08 && R.sealReady(s)) { push({ do: 'claim' }); continue; }
    if (simul && x < 0.16) {
      var st = R.stanceList(s).filter(function (u) { return !u.npc; });
      if (st.length > 1) { push({ do: 'reorder', unit: pick(rand, st).id, delta: rand() < 0.5 ? -1 : 1 }); continue; }
    }
    if (x < 0.24 && free.length) {
      var mu = pick(rand, free), cells = Object.keys(R.reachableCells(s, mu.id));
      if (cells.length) { push({ do: 'move', unit: mu.id, to: pick(rand, cells).split(',').map(Number) }); continue; }
    }
    var endNow = !free.length || (simul && rand() < 0.3);
    if (endNow) { push({ do: 'endTurn' }); continue; }
    var u = pick(rand, free), opts = unitOptions(s, u);
    if (!opts.length) { push({ do: 'endTurn' }); continue; }
    push(pick(rand, opts));
  }
  return acts;
}

// ---------------------------------------------------------------
// まとめて作る
// ---------------------------------------------------------------
function loadData() { return JSON.parse(fs.readFileSync(DATA, 'utf8')); }

function build(data) {
  data = data || loadData();
  var keep = B.turnMode, files = [];
  try {
    data.stages.forEach(function (stage, i) {
      MODES.forEach(function (mode) {
        var runs = [record(stage, mode, 'clear', solve(stage, mode))];
        for (var w = 0; w < WALKS; w++) {
          var seed = 1000 * (i + 1) + (mode === 'simul' ? 0 : 500) + w;
          runs.push(record(stage, mode, 'walk-' + w, walkActions(stage, mode, seed)));
        }
        files.push({
          file: (i + 1) + '_' + stage.key + '_' + mode + '.json',
          body: { format: 'cafilia-golden', version: 1, rules: 'world-rules-v1', stage: stage.key, name: stage.def.name, mode: mode, runs: runs }
        });
      });
    });
  } finally { B.turnMode = keep; }
  return files;
}

function write(files) {
  fs.mkdirSync(OUT, { recursive: true });
  fs.readdirSync(OUT).forEach(function (f) { if (/\.json$/.test(f)) fs.unlinkSync(path.join(OUT, f)); });
  var index = files.map(function (f) {
    var b = f.body;
    return { file: f.file, stage: b.stage, name: b.name, mode: b.mode, runs: b.runs.length,
      steps: b.runs.reduce(function (n, r) { return n + r.steps.length; }, 0),
      clear: b.runs[0].result };
  });
  files.forEach(function (f) { fs.writeFileSync(path.join(OUT, f.file), JSON.stringify(f.body) + '\n'); });
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ format: 'cafilia-golden-index', version: 1, files: index }, null, 1) + '\n');
  return index;
}

function refresh(done) {
  require('https').get(SITE + '/api/all', function (res) {
    var buf = '';
    res.setEncoding('utf8');
    res.on('data', function (c) { buf += c; });
    res.on('end', function () {
      var a = JSON.parse(buf), out = { format: 'cafilia-golden-tutorials', version: 1,
        source: '共有の置き場所 GET /api/all の tutorials（order.tut の順）', fetched: new Date().toISOString().slice(0, 10), stages: [] };
      (a.order && a.order.tut || []).forEach(function (k) {
        var t = a.tutorials[k];
        if (t) out.stages.push({ key: k, def: t.def, texts: t.texts || {} });
      });
      fs.writeFileSync(DATA, JSON.stringify(out, null, 1) + '\n');
      done(out);
    });
  }).on('error', function (e) { console.error('読めなかった: ' + e.message); process.exit(1); });
}

module.exports = { build: build, record: record, apply: apply, strip: strip, solve: solve, loadData: loadData };

if (require.main === module) {
  if (process.argv.indexOf('--refresh') >= 0) {
    refresh(function (out) { console.log('チュートリアルを読み直した: ' + out.stages.map(function (s) { return s.def.name; }).join(' / ')); });
  } else {
    var t0 = Date.now();
    write(build()).forEach(function (r) {
      console.log(r.file + '  ' + r.mode + '  runs ' + r.runs + '  steps ' + r.steps + '  clear ' + r.clear);
    });
    console.log('書き出した: tests/golden/out/（' + ((Date.now() - t0) / 1000).toFixed(1) + '秒）');
  }
}
