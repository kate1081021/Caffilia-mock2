/*
 * 途中の見せ方の時間割り（画面だけ。ルールは変わらない。オーナー 11/19「連鎖の部分を短く」）
 *   ui.js の midPlay が、瞬間のまとまり（同じ拍の瞬間をひとまとめにしたもの）を順に再生するときの、それぞれの長さを決める。
 *   - 魔法が当たって最初にマスが変わるまで（近づく所）と、変わり始めの chainLead まとまりは、今の速さのまま。
 *   - そのあとは、次のまとまりへ移るまでの間を chainRate ％ずつ縮め、前のマスが変わり終わる前に次が変わり始める（導火線のように重なる）。
 *     縮めるのは「次へ移るまでの間」だけ。1マスが変わる様子（変わる長さ）はそのまま。
 *   - 最初に変わり始めてから最後のまとまりが変わり始めるまでを、chainCapMs までに収める（マスが多くても、だいたい同じ長さで終わる）。
 *   数値は balance.js の fx.mid（開発モードの「途中の見せ方」パネル）。node のテスト（tests/run.js）も同じ計算を使う。
 */
(function (root) {
  function changes(m) { return m.cells.some(function (c) { return c.to !== c.from; }); }
  // 魔法の姿が触れるマスへ進む時間（吹き上がり・ふくらみは、その場で）
  function moveMs(cfg, m) { return (m.what === 'swell' || m.what === 'burst') ? 40 : (cfg.moveMs || 0); }
  // 触れたマスで起きることの長さ（変わる様子そのもの。縮めない）
  function touchMs(cfg, m) {
    if (m.what === 'kindle') return cfg.kindleMs || 0;
    if (m.what === 'burst') return cfg.burstMs || 0;
    if (m.what === 'swell') return cfg.swellMs || 0;
    return changes(m) ? (cfg.changeMs || 0) : (cfg.touchMs || 0);
  }
  // groups: [{ ci, items: [瞬間, ...] }]（魔法ごとの ci が同じものが続く）。
  //   返すもの: まとまりごとの { f, move, touch, gap }。f: 次へ移るまでの間にかける倍率。move: 姿が進む時間。touch: 変わる様子の長さ。
  //   gap: 触れ始めてから次のまとまりへ移るまで（魔法の最後のまとまりは touch そのもの）。全体は sum(move + gap) + afterMs
  function plan(groups, cfg) {
    var lead = Math.max(0, Math.round(cfg.chainLead || 0));
    var rate = cfg.chainRate === undefined ? 100 : Math.max(0, Math.min(100, cfg.chainRate)) / 100;
    var cap = cfg.chainCapMs || 0;
    var out = groups.map(function (g) {
      return {
        mv: Math.max.apply(null, g.items.map(function (m) { return moveMs(cfg, m); })),
        tc: Math.max.apply(null, g.items.map(function (m) { return touchMs(cfg, m); })),
        ch: g.items.some(changes), f: 1, sped: false
      };
    });
    // 魔法ごと（ci が同じ並び）に決める
    var i = 0;
    while (i < groups.length) {
      var j = i;
      while (j + 1 < groups.length && groups[j + 1].ci === groups[i].ci) j++;
      var first = -1;
      for (var k = i; k <= j; k++) if (out[k].ch) { first = k; break; }
      if (first >= 0) {
        for (k = first + lead; k <= j; k++) { out[k].f = Math.pow(rate, k - first - lead + 1); out[k].sped = true; }
        // 上限: 最初に変わり始めてから、最後のまとまりが変わり始めるまで（速くした所だけを、さらに同じ割合で縮める）
        if (cap > 0) {
          var fixed = 0, sped = 0;
          for (k = first; k <= j; k++) {
            var span = k < j ? out[k].mv + out[k].tc : out[k].mv;
            if (k === first) span -= out[k].mv;   // 変わり始めてから数える
            if (out[k].sped) sped += span * out[k].f; else fixed += span;
          }
          if (sped > 0 && fixed + sped > cap) {
            var s = Math.max(0, (cap - fixed) / sped);
            for (k = first; k <= j; k++) if (out[k].sped) out[k].f *= s;
          }
        }
      }
      out[j].last = true;
      i = j + 1;
    }
    return out.map(function (o) {
      return { f: o.f, last: !!o.last, move: Math.round(o.mv * o.f), touch: o.tc, gap: o.last ? o.tc : Math.round(o.tc * o.f) };
    });
  }
  // 1つの途中の状態にかかる時間（ミリ秒）
  function total(groups, cfg) {
    return plan(groups, cfg).reduce(function (t, p) { return t + p.move + p.gap; }, 0) + (cfg.afterMs || 0);
  }
  // 瞬間の並び（trace）を、同じ拍ごとにまとめる（ui.js の midPlay と同じ）
  function groupsOf(trace, ci) {
    var groups = [];
    trace.forEach(function (m) {
      var g = groups[groups.length - 1];
      if (m.beat && g && g.ci === ci && g.beat === m.beat) g.items.push(m);
      else groups.push({ ci: ci, beat: m.beat || 0, items: [m] });
    });
    return groups;
  }
  var api = { plan: plan, total: total, groupsOf: groupsOf, moveMs: moveMs, touchMs: touchMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MidTime = api;
})(this);
