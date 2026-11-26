/*
 * 答え合わせの記録（tools/golden.js）が、使える形で作れるかを確かめる。
 *   - チュートリアル4つが、一斉・1人ずつのどちらでもクリアの手順を持つ
 *   - 同じ手を打ち直すと、まったく同じ記録になる（記録に揺れがない）
 *   - 記録は JSON にそのまま書ける（文・undefined を含まない）
 *   - 通らない手（ok: false）も含んでいる
 * 時間がかかる（20〜40秒）。
 */
var G = require('../tools/golden.js');
var B = require('../game/balance.js');

var pass = 0, fail = 0;
function check(name, ok, info) {
  if (ok) { pass++; } else { fail++; console.log('NG  ' + name + (info ? '  ' + info : '')); }
}

var keep = B.turnMode;
var data = G.loadData();
check('チュートリアルは4つ', data.stages.length === 4, data.stages.length);

var files = G.build(data);
check('ステージ4つ × 形2つ', files.length === 8, files.length);

var ng = 0, textLeft = 0;
files.forEach(function (f) {
  var b = f.body, clear = b.runs[0];
  check(f.file + ' クリアの手順で勝つ', clear.run === 'clear' && clear.result === 'win', clear.result);
  var json = JSON.stringify(b);
  check(f.file + ' JSON で崩れない', JSON.stringify(JSON.parse(json)) === json);
  if (/"text":|"resultText":/.test(json)) textLeft++;
  b.runs.forEach(function (r) { r.steps.forEach(function (s) { if (!s.ok) ng++; }); });
});
check('文（text）を書き出していない', textLeft === 0, textLeft);
check('通らない手も入っている', ng > 0, ng);

// 打ち直して同じになるか（全部の手を、記録から最初から打ち直す）
files.forEach(function (f, i) {
  var b = f.body, stage = data.stages.filter(function (s) { return s.key === b.stage; })[0];
  b.runs.forEach(function (r) {
    var again = G.record(stage, b.mode, r.run, r.steps.map(function (s) { return s.action; }));
    check(f.file + ' ' + r.run + ' 打ち直しても同じ', JSON.stringify(again) === JSON.stringify(r));
  });
});
B.turnMode = keep;

console.log('golden: ' + pass + ' 件 OK' + (fail ? '、' + fail + ' 件 NG' : ''));
if (fail) process.exit(1);
