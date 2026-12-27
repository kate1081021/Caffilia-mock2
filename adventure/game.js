/*
 * adventure/game.js — 外の画面（リアルタイムのループ・入力・描く・設定パネル）。
 *   動き（ルールを呼ぶ・スライム・時間）は adventure/world.js。ここは見せることだけ。
 *   プレビューは出さない。撃って、起きたことを見て分かる（区画＝パズルとの違い）。
 *   連鎖は1つずつ見せる: 風が1マスずつ吹き抜け、炎に当たると、そこから燃え広がりが1マスずつ走る。
 *   マスの見た目は、波が届くまで前の地形のまま描く（ルールの状態はもう先にある）。
 *   入口（地図の 1〜9）に入ると、今の外を控えて区画のページ（index.html?stage=…&back=adventure.html）へ行く。
 *   区画でクリアするか、やめると、adventure.html?result=clear／leave で戻ってくる（オーナー 12/04）。
 *   アドベンチャーモード（オーナー 12/04）: 地図と区画を順番（ADV_MAP.course）に進む。地図は G に着くと次へ、区画はクリアすると次へ。
 *   仕掛け（オーナー 12/26「ドラクエのエンカウントが近い」）: 魔法でふさぎが取れて穴が開く（W.encounter）と、敵が飛び出し、画面が穴に吸いこまれて、その場でステージに突入する。
 *     ページは移らず、区画のページをこのページの中の窓（#battle の iframe）で開く。終わると窓を閉じて、止めていた外の続きから。
 *   順番は開発モードで並べ替えられ、このブラウザに覚える（ADV_MAP.COURSE_KEY）。
 */
(function () {
  'use strict';
  var R = window.Rules, AS = window.ADV_SETTINGS, AW = window.ADV_WORLD, LOOK = window.ADV_LOOK, ST = window.ADV_STAGES;

  // ---- 設定（このブラウザにだけ覚える）
  function loadS() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(AS.STORE_KEY) || 'null'); } catch (e) { saved = null; }
    return AS.merge(saved);
  }
  function saveS() { try { localStorage.setItem(AS.STORE_KEY, JSON.stringify(AS.diff(S))); } catch (e) { /* 覚えられなくても遊べる */ } }
  var S = loadS();

  // ---- どこから始めるか（オーナー 12/04: 外は区画のステージ同士をつなぐ地図。アドベンチャーモードは順番に進む）
  //   区画から戻ってきた（?result=clear か leave）: 区画へ行く前に控えた外（TRIP_KEY）の続きから
  //     順番の区画（trip.step）: クリアなら順番の次へ、やめたら前の地図の G の上から。寄り道の入口（trip.ch）: 入口の after へ
  //   #map=<id>: その地図のはじめから（地図を作って試すとき）。どちらでもなければ、順番の最初から
  var TRIP_KEY = 'caffilia.adventure.trip.v1';
  var MAPS = window.ADV_MAP;
  function course() {
    var order = null;
    try { order = JSON.parse(localStorage.getItem(MAPS.COURSE_KEY) || 'null'); } catch (e) { order = null; }
    return MAPS.course(order);
  }
  function courseIndex(mapId) { var c = course(); for (var i = 0; i < c.length; i++) if (c[i].map === mapId) return i; return -1; }
  function buildMap(map) { return AW.build(S, map, { step: courseIndex(map.id) }); }
  var pending = null;   // 始めてすぐ区画へ行く（順番の最初が区画・区画が続く）
  // 順番の一歩（AW.stepAt などの答え）→ 世界。区画なら pending に置いて、今の外（なければ一覧の最初の地図）を描いておく
  function worldOf(r) {
    if (r.kind === 'map') return r.world;
    if (r.kind === 'stage') { pending = r; return r.world || AW.build(S, MAPS.MAPS[0]); }
    if (r.kind === 'title') { pending = r; return AW.build(S, MAPS.MAPS[0]); }
    var w = r.world || AW.build(S, MAPS.MAPS[0]);   // ここまで
    w.done = true; w.finished = true;
    return w;
  }
  function firstWorld() {
    var q = null, trip = null;
    try { q = new URLSearchParams(location.search || '').get('result'); } catch (e) { q = null; }
    try { trip = JSON.parse(localStorage.getItem(TRIP_KEY) || 'null'); } catch (e) { trip = null; }
    if (q) {
      try { localStorage.removeItem(TRIP_KEY); history.replaceState(null, '', location.pathname + location.hash); } catch (e) { /* そのままでも遊べる */ }
      if (trip && typeof trip.step === 'number') return worldOf(AW.backStep(S, course(), trip, q));
      var back = trip ? AW.back(S, trip, q) : null;
      if (back) return back;
    }
    var m = /(?:^|[#&])map=([A-Za-z0-9_\-]+)/.exec(location.hash || '');
    if (m && MAPS.find(m[1])) return buildMap(MAPS.find(m[1]));
    return worldOf(AW.stepAt(S, course(), 0, null));
  }
  var W = firstWorld();

  // ---- 画面
  var cv = document.getElementById('view'), g = cv.getContext('2d');
  var dpr = 1;
  function resize() {
    dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(window.innerWidth * dpr); cv.height = Math.round(window.innerHeight * dpr);
    cv.style.width = window.innerWidth + 'px'; cv.style.height = window.innerHeight + 'px';
  }
  window.addEventListener('resize', resize); resize();

  var ft = 0;                 // 見せ方の時計（止めている間は進まない）
  var rp = {};                // ユニットの描く位置（マス単位。本当の位置へなめらかに寄る）
  var hold = {};              // マス → { tile, until }（波が届くまで前の地形を描く）
  var fx = [];                // 風の通り道・燃え広がりの波 など
  var parts = [];             // 粒
  var nums = [];              // ダメージの数字
  var ghosts = [];            // 倒れたユニット（波が届くまで描いて、はじける）
  var shake = { t0: -9, amp: 0 };
  var labels = [];            // このフレームの入口の名前（マスを描いたあとで書く）
  var logs = [];
  var awareWas = {};
  var cam = { x: 0, y: 0, ready: false };

  function hash(x, y) { var h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
  function k(c) { return c[0] + ',' + c[1]; }
  function F() { return S.view.fx; }

  // ---- 起きたことを見せ方に変える
  function ingest(b) {
    var ev = b.events, cellT = {};
    if (b.kind === 'shot') {
      var cast = ev.filter(function (e) { return e.type === 'cast'; })[0];
      var fin = ev.filter(function (e) { return e.type === 'finisher'; })[0];
      var wc = cast ? cast.cells : [];
      wc.forEach(function (c, i) { cellT[k(c)] = ft + (i + 1) * 0.07 * F(); });
      if (cast) fx.push({ type: 'wind', cells: wc, dir: cast.dir, from: cast.from, t0: ft });
      if (fin) {
        var t1 = ft + (wc.length + 1) * 0.07 * F() + 0.12 * F();
        fin.cells.forEach(function (c, j) { cellT[k(c)] = t1 + j * 0.11 * F(); });
        fx.push({ type: 'spread', cells: fin.cells, dir: fin.dir, t0: t1 });
        shake = { t0: t1, amp: 7 };
      }
      var last = ft;
      Object.keys(cellT).forEach(function (kk) { last = Math.max(last, cellT[kk]); });
      if (b.before) {
        for (var i = 0; i < b.before.length; i++) {
          if (b.before[i] === W.s.tiles[i]) continue;
          var x = i % W.w, y = Math.floor(i / W.w), kk = x + ',' + y;
          hold[kk] = { tile: b.before[i], until: cellT[kk] !== undefined ? cellT[kk] : last };
        }
      }
    }
    var fallen = {};
    ev.forEach(function (e) { if (e.type === 'push' && e.combo === 'fall') fallen[e.id] = e.to; });
    ev.forEach(function (e) {
      if (e.text && S.view.log) logs.push(e.text);
      var at = e.at || (e.cells && e.cells[0]);
      var t = at && cellT[k(at)] !== undefined ? cellT[k(at)] : ft;
      if (e.type === 'damage' && at) {
        nums.push({ x: at[0], y: at[1], text: String(e.amount), t0: t, ally: e.side === 'ally' });
        if (e.side === 'ally') fx.push({ type: 'hurt', t0: t });
      }
      if (e.type === 'death' && at) {
        var p = rp[e.id] || { x: at[0], y: at[1] };
        // 落ちた: 穴のマスへすべりこみ、小さくなって消える。ほかは光ってはじける（岩は砕ける）
        ghosts.push({ x: p.x, y: p.y, until: t + 0.05, side: e.side, kind: e.kind, look: lookOf(e.id), done: false,
          fall: fallen[e.id] ? { to: fallen[e.id], t0: t } : null });
      }
      if (e.type === 'push' && e.combo === 'break' && e.to) { shake = { t0: t, amp: 6 }; puff(e.to[0], e.to[1], 'rubble', 18); }
      if (e.type === 'push' && e.combo === 'crush' && e.to) shake = { t0: t, amp: 3 };
      if ((e.type === 'smallfireOut' || e.type === 'burnOut') && e.cells) e.cells.forEach(function (c) { puff(c[0], c[1], 'smoke', 4); });
      if (e.type === 'fireSpread' && e.cells) e.cells.forEach(function (c) { puff(c[0], c[1], 'ember', 8); });
      if (e.type === 'spotClear') { fx.push({ type: 'revive', cell: e.cells[0], t0: ft }); fx.push({ type: 'revive', cell: e.cells[0], t0: ft + 0.35 }); return; }
      if (e.type === 'revive' || e.type === 'switch') { fx.push({ type: 'revive', cell: e.cells[0], t0: ft }); rp[e.id] = { x: e.cells[0][0], y: e.cells[0][1] }; }
    });
    if (logs.length > 60) logs = logs.slice(-60);
  }
  // 消える前のユニットの見た目（ghost を描くため）
  var looks = {};
  function lookOf(id) { return looks[id] || null; }
  function puff(x, y, kind, n, delay) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, sp = kind === 'goo' ? 2.2 : kind === 'ember' ? 1.4 : kind === 'rubble' ? 2.6 : 0.6;
      parts.push({ x: x + 0.5, y: y + 0.5, vx: Math.cos(a) * sp * (0.4 + Math.random()), vy: Math.sin(a) * sp * (0.4 + Math.random()) - (kind === 'smoke' ? 0.6 : 0),
        life: kind === 'smoke' ? 0.9 : 0.6, age: -(delay || 0), kind: kind, size: kind === 'smoke' ? 0.18 : kind === 'rubble' ? 0.07 + Math.random() * 0.06 : 0.08 });
    }
  }

  // ---- 入力
  var held = [], keysDown = {}, shiftOn = false, shootHeld = false;
  var tapDir = null, shootTap = false, swapTap = false;   // 押してすぐ離しても、次のこまで1回は効く
  var KEYDIR = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };
  var panelOpen = false;
  window.addEventListener('keydown', function (e) {
    if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName) && e.code !== 'Escape') return;
    if (enc) { e.preventDefault(); return; }   // 突入している間は、外のキーは効かない
    if (e.code === 'Escape') { togglePanel(); e.preventDefault(); return; }
    if (panelOpen) return;
    var d = KEYDIR[e.code];
    if (d) { if (!keysDown[e.code]) { keysDown[e.code] = true; held.push(d); tapDir = d; } e.preventDefault(); }
    if (e.code === 'Space' || e.code === 'KeyZ' || e.code === 'KeyJ') { shootHeld = true; shootTap = true; e.preventDefault(); }
    if ((e.code === 'Tab' || e.code === 'KeyQ') && !e.repeat) { swapTap = true; e.preventDefault(); }   // 仲間を切り替える
    if (e.key === 'Shift') shiftOn = true;
  });
  window.addEventListener('keyup', function (e) {
    var d = KEYDIR[e.code];
    if (d && keysDown[e.code]) { keysDown[e.code] = false; var i = held.lastIndexOf(d); if (i >= 0) held.splice(i, 1); }
    if (e.code === 'Space' || e.code === 'KeyZ' || e.code === 'KeyJ') shootHeld = false;
    if (e.key === 'Shift') shiftOn = false;
  });
  window.addEventListener('blur', function () { held = []; keysDown = {}; shootHeld = false; shiftOn = false; });

  // ---- 設定パネル
  var panel = document.getElementById('panel'), body = document.getElementById('panel-body');
  function togglePanel(open) {
    panelOpen = open === undefined ? !panelOpen : open;
    panel.hidden = !panelOpen;
    held = []; keysDown = {}; shootHeld = false;
    if (panelOpen) buildPanel();
  }
  document.getElementById('gear').addEventListener('click', function () { if (!enc) togglePanel(); });
  document.getElementById('panel-close').addEventListener('click', function () { togglePanel(false); });
  document.getElementById('restart').addEventListener('click', function () { restart(); togglePanel(false); });
  document.getElementById('reset').addEventListener('click', function () {
    if (!confirm('外の設定をすべて、はじめの値に戻しますか？')) return;
    S = AS.clone(AS.DEFAULTS); saveS(); buildPanel();
  });
  document.getElementById('export').addEventListener('click', function () {
    var box = document.getElementById('export-box');
    box.hidden = false;
    box.value = JSON.stringify(S, null, 2);
    box.select();
    if (navigator.clipboard) navigator.clipboard.writeText(box.value).catch(function () {});
  });
  function shown(it) {
    if (it.only === 'together') return S.time.mode === 'together';
    if (it.only === 'parts') return S.time.mode !== 'together';
    return true;
  }
  function buildPanel() {
    body.innerHTML = '';
    document.getElementById('export-box').hidden = true;
    // 区間（地図）を切り替える。選ぶと、その区間のはじめから（#map=id も書きかえる。読み直しても同じ区間）
    var ms = document.createElement('section');
    var mh = document.createElement('h3'); mh.textContent = '区間'; ms.appendChild(mh);
    var mrow = document.createElement('label'); mrow.className = 'row';
    var mname = document.createElement('span'); mname.className = 'name'; mname.textContent = 'いまの区間'; mrow.appendChild(mname);
    var mctl = document.createElement('span'); mctl.className = 'ctl';
    var msel = document.createElement('select');
    MAPS.MAPS.forEach(function (m) { var op = document.createElement('option'); op.value = m.id; op.textContent = m.name || m.id; if (m.id === W.mapId) op.selected = true; msel.appendChild(op); });
    msel.addEventListener('change', function () {
      var m = MAPS.find(msel.value); if (!m) return;
      try { history.replaceState(null, '', location.pathname + location.search + '#map=' + m.id); } catch (e) { /* そのままでも切り替わる */ }
      setWorld(buildMap(m));
    });
    mctl.appendChild(msel); mrow.appendChild(mctl); ms.appendChild(mrow); body.appendChild(ms);
    var group = null, sec = null;
    AS.ITEMS.forEach(function (it) {
      if (!shown(it)) return;
      if (it.group !== group) {
        group = it.group;
        sec = document.createElement('section');
        var h = document.createElement('h3'); h.textContent = group; sec.appendChild(h);
        body.appendChild(sec);
      }
      var row = document.createElement('label'); row.className = 'row';
      var name = document.createElement('span'); name.className = 'name'; name.textContent = it.name + (it.type === 'sec' ? '（秒）' : '');
      row.appendChild(name);
      var v = AS.get(S, it.path);
      var ctl = document.createElement('span'); ctl.className = 'ctl';
      if (it.type === 'select') {
        var sel = document.createElement('select');
        it.options.forEach(function (o) { var op = document.createElement('option'); op.value = o.value; op.textContent = o.name; if (o.value === v) op.selected = true; sel.appendChild(op); });
        sel.addEventListener('change', function () { AS.set(S, it.path, sel.value); saveS(); buildPanel(); });
        ctl.appendChild(sel);
      } else if (it.type === 'bool') {
        var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!v;
        cb.addEventListener('change', function () { AS.set(S, it.path, cb.checked); saveS(); });
        ctl.appendChild(cb);
      } else {
        var rg = document.createElement('input'); rg.type = 'range'; rg.min = it.min; rg.max = it.max; rg.step = it.step; rg.value = v;
        var nb = document.createElement('input'); nb.type = 'number'; nb.min = it.min; nb.max = it.max; nb.step = it.step; nb.value = v;
        var put = function (raw) {
          var n = Number(raw); if (!isFinite(n)) return;
          n = Math.max(it.min, Math.min(it.max, n));
          AS.set(S, it.path, n); rg.value = n; nb.value = n; saveS();
          if (it.path === 'player.hp') W.party.forEach(function (id) { var u = R.findUnit(W.s, id); if (u) { u.maxHp = n; u.hp = Math.min(u.hp, n); } });
        };
        rg.addEventListener('input', function () { put(rg.value); });
        nb.addEventListener('change', function () { put(nb.value); });
        ctl.appendChild(rg); ctl.appendChild(nb);
        if (it.type === 'sec' && v === 0) row.classList.add('off');
      }
      row.appendChild(ctl);
      if (it.note) { var nt = document.createElement('span'); nt.className = 'note'; nt.textContent = it.note; row.appendChild(nt); }
      sec.appendChild(row);
    });
  }

  // 地図が変わった・最初から: 見せ方を空にして、地図の名前を出す
  function setWorld(nw) {
    W = nw;
    rp = {}; hold = {}; fx = []; parts = []; nums = []; ghosts = []; logs = []; awareWas = {};
    cam.ready = false;
    leaving = null;
    document.getElementById('end').hidden = true;
    banner = { text: W.map.name || W.mapId, t0: ft };
  }
  // 最初から（設定パネル）: 今の地図のはじめから（仲間・倒した数も最初から）
  function restart() { setWorld(AW.build(S, W.map, { step: W.step })); }
  // もう一度（ここまでの札）: アドベンチャーモードの順番の最初から
  function again() {
    try { history.replaceState(null, '', location.pathname); } catch (e) { /* そのままでも遊べる */ }
    var r = AW.stepAt(S, course(), 0, null);
    if (r.kind === 'map') setWorld(r.world); else follow(r);
  }
  var banner = { text: W.map.name || W.mapId, t0: 0 }, leaving = null;
  document.getElementById('again').addEventListener('click', again);
  document.getElementById('to-title').addEventListener('click', function () { location.href = 'index.html'; });

  // ---- 描く
  var GROUND = '#5a4840', GROUND2 = '#4d3d36';
  function drawGround(x, y, px, py, c) {
    g.fillStyle = GROUND; g.fillRect(px, py, c + 0.7, c + 0.7);   // 揺れ・寄りで、マスの間にすじが出ないように少し重ねる
    var h = hash(x, y);
    g.fillStyle = GROUND2;
    for (var i = 0; i < 3; i++) {
      var hx = hash(x * 3 + i, y * 7 - i), hy = hash(x * 5 - i, y * 11 + i);
      g.beginPath(); g.arc(px + hx * c, py + hy * c, c * (0.03 + 0.04 * h), 0, Math.PI * 2); g.fill();
    }
    if (h > 0.82) { g.strokeStyle = 'rgba(255,110,40,0.18)'; g.lineWidth = Math.max(1, c * 0.03); g.beginPath(); g.moveTo(px + c * 0.2, py + c * 0.7); g.lineTo(px + c * 0.45, py + c * 0.55); g.lineTo(px + c * 0.6, py + c * 0.75); g.stroke(); }
  }
  function flame(cx, cy, s, t, seed, strong) {
    var tongues = strong ? 3 : 1;
    for (var i = 0; i < tongues; i++) {
      var ox = (i - (tongues - 1) / 2) * s * 0.42, fl = Math.sin(t * 11 + seed * 20 + i * 2) * 0.12 + 1;
      var hgt = s * (strong ? (i === 1 ? 0.95 : 0.7) : 0.55) * fl, w = s * (strong ? 0.32 : 0.3);
      var grd = g.createLinearGradient(0, cy, 0, cy - hgt);
      grd.addColorStop(0, '#ff4d00'); grd.addColorStop(0.6, '#ff9f1a'); grd.addColorStop(1, '#ffe66b');
      g.fillStyle = grd;
      g.beginPath();
      g.moveTo(cx + ox - w / 2, cy);
      g.quadraticCurveTo(cx + ox - w * 0.6, cy - hgt * 0.5, cx + ox + Math.sin(t * 7 + seed * 9 + i) * w * 0.25, cy - hgt);
      g.quadraticCurveTo(cx + ox + w * 0.6, cy - hgt * 0.5, cx + ox + w / 2, cy);
      g.fill();
    }
  }
  // 奈落: 底の見えない穴。上が地面なら、ふちに崖の断面を描く
  function drawAbyss(x, y, px, py, c) {
    g.fillStyle = '#07050a'; g.fillRect(px, py, c, c);
    var grd = g.createRadialGradient(px + c / 2, py + c / 2, 0, px + c / 2, py + c / 2, c * 0.8);
    grd.addColorStop(0, 'rgba(40,30,60,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(px, py, c, c);
    var up = R.inBounds(W.s, x, y - 1) ? R.getTile(W.s, x, y - 1) : 'abyss';
    if (up !== 'abyss') {
      g.fillStyle = '#3a2d27'; g.fillRect(px, py, c, c * 0.22);
      g.fillStyle = '#241b17'; g.fillRect(px, py + c * 0.22, c, c * 0.08);
    }
  }
  function drawTile(tile, x, y, px, py, c) {
    if (tile === 'abyss') { drawAbyss(x, y, px, py, c); return; }
    drawGround(x, y, px, py, c);
    var sp = spotAt(x, y);
    if (sp) { drawSpot(sp, tile, px, py, c); if (tile === 'thicket') return; }
    var t = ft, h = hash(x, y);
    if (tile === 'empty') return;
    if (tile === 'thicket') {   // 草むら: 区画と同じ、丸い茂み
      [[0.24, 0.62, 0.2], [0.76, 0.62, 0.2], [0.5, 0.52, 0.24], [0.34, 0.8, 0.2], [0.68, 0.8, 0.2]].forEach(function (b, i) {
        g.fillStyle = i % 2 ? '#a9cc84' : '#c3dea3';
        g.beginPath(); g.ellipse(px + c * (b[0] + 0.012 * Math.sin(t * 1.6 + h * 9 + i)), py + c * b[1], c * b[2], c * b[2] * 0.85, 0, 0, Math.PI * 2); g.fill();
      });
      return;
    }
    if (tile === 'mountain') {
      g.fillStyle = '#6d625b';
      g.beginPath(); g.moveTo(px + c * 0.02, py + c); g.lineTo(px + c * (0.42 + h * 0.12), py + c * 0.08); g.lineTo(px + c * 0.98, py + c); g.fill();
      g.fillStyle = '#8b8078';
      g.beginPath(); g.moveTo(px + c * (0.42 + h * 0.12), py + c * 0.08); g.lineTo(px + c * 0.98, py + c); g.lineTo(px + c * 0.62, py + c); g.fill();
      g.fillStyle = '#3e3531';
      g.beginPath(); g.moveTo(px + c * (0.42 + h * 0.12), py + c * 0.08); g.lineTo(px + c * (0.33 + h * 0.12), py + c * 0.3); g.lineTo(px + c * (0.52 + h * 0.12), py + c * 0.26); g.fill();
      return;
    }
    if (tile === 'volcano') {
      g.fillStyle = '#3a2a26';
      g.beginPath(); g.moveTo(px, py + c); g.lineTo(px + c * 0.32, py + c * 0.22); g.lineTo(px + c * 0.68, py + c * 0.22); g.lineTo(px + c, py + c); g.fill();
      var glow = 0.6 + 0.4 * Math.sin(t * 3 + h * 6);
      g.fillStyle = 'rgba(255,' + Math.round(80 + 60 * glow) + ',20,1)';
      g.beginPath(); g.ellipse(px + c * 0.5, py + c * 0.23, c * 0.18, c * 0.06, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,90,20,0.55)';
      g.beginPath(); g.moveTo(px + c * 0.45, py + c * 0.25); g.lineTo(px + c * 0.38, py + c * 0.7); g.lineTo(px + c * 0.5, py + c * 0.3); g.fill();
      for (var i = 0; i < 3; i++) {
        var ph = ((t * 0.35 + h + i / 3) % 1);
        g.fillStyle = 'rgba(120,110,105,' + (0.45 * (1 - ph)) + ')';
        g.beginPath(); g.arc(px + c * (0.5 + Math.sin(ph * 4 + i) * 0.12), py + c * (0.15 - ph * 0.5), c * (0.08 + ph * 0.14), 0, Math.PI * 2); g.fill();
      }
      return;
    }
    if (tile === 'fire') {
      g.fillStyle = 'rgba(255,90,0,' + (0.25 + 0.08 * Math.sin(t * 6 + h * 9)) + ')'; g.fillRect(px, py, c, c);
      flame(px + c / 2, py + c * 0.9, c, t, h, true);
      return;
    }
    if (tile === 'smallfire') {
      g.fillStyle = 'rgba(255,120,0,0.14)'; g.fillRect(px, py, c, c);
      flame(px + c / 2, py + c * 0.82, c * 0.8, t, h, false);
      return;
    }
    if (tile === 'breeze' || tile === 'gale') {
      var strong = tile === 'gale';
      g.fillStyle = strong ? 'rgba(170,220,255,0.22)' : 'rgba(220,245,255,0.12)'; g.fillRect(px, py, c, c);
      g.strokeStyle = strong ? 'rgba(200,235,255,0.9)' : 'rgba(235,250,255,0.7)';
      g.lineWidth = Math.max(1.5, c * (strong ? 0.06 : 0.04));
      for (var j = 0; j < (strong ? 3 : 2); j++) {
        var ph2 = (t * (strong ? 1.6 : 1) + h + j * 0.37) % 1, yy = py + c * (0.28 + j * 0.25);
        g.beginPath();
        g.moveTo(px + c * (0.1 + ph2 * 0.2), yy);
        g.bezierCurveTo(px + c * 0.4, yy - c * 0.12, px + c * 0.6, yy + c * 0.12, px + c * (0.7 + ph2 * 0.2), yy);
        g.stroke();
      }
      return;
    }
    if (tile === 'abyss') { drawAbyss(x, y, px, py, c); return; }
    if (tile === 'crumble') {
      // 崩れる壁: 山（壊れない壁）とは違う、ひびの入った積み石
      g.fillStyle = '#7a6656'; g.fillRect(px + 1, py + 1, c - 2, c - 2);
      g.fillStyle = '#5d4c40';
      for (var r = 0; r < 4; r++) {
        var yy2 = py + 1 + r * (c - 2) / 4, off = (r % 2) * c * 0.25;
        g.fillRect(px + 1, yy2, c - 2, Math.max(1, c * 0.03));
        for (var q = 0; q < 3; q++) g.fillRect(px + off + q * c * 0.5, yy2, Math.max(1, c * 0.03), (c - 2) / 4);
      }
      g.strokeStyle = '#2b211c'; g.lineWidth = Math.max(1.5, c * 0.045);
      g.beginPath(); g.moveTo(px + c * 0.5, py + c * 0.06); g.lineTo(px + c * 0.42, py + c * 0.3); g.lineTo(px + c * 0.58, py + c * 0.48); g.lineTo(px + c * 0.4, py + c * 0.72); g.lineTo(px + c * 0.52, py + c * 0.95); g.stroke();
      g.beginPath(); g.moveTo(px + c * 0.58, py + c * 0.48); g.lineTo(px + c * 0.82, py + c * 0.56); g.stroke();
      g.fillStyle = 'rgba(150,135,120,0.9)'; g.fillRect(px + c * 0.18, py + c * 0.9, c * 0.08, c * 0.06); g.fillRect(px + c * 0.7, py + c * 0.88, c * 0.06, c * 0.08);
      return;
    }
    // ほかの自然（外ではふつう出ない）: 色と字
    var COL = { forest: '#2f6b33', thicket: '#5c8f3a', river: '#2f6fb3', puddle: '#5a90c9', mud: '#6b5136', ice: '#bfe3f2', lava: '#c2410c', petals: '#f3b6c9', firewhirl: '#ff6a00', whirlwind: '#9fc7d8', tornado: '#7b93a1', sakura: '#e48fb0', hillsakura: '#e9a6bf', hill: '#8a7a55', mirage: '#cdb8ff', deadforest: '#4b4b3a', haunted: '#4b3b5a' };
    g.fillStyle = COL[tile] || '#888'; g.globalAlpha = 0.85; g.fillRect(px + 2, py + 2, c - 4, c - 4); g.globalAlpha = 1;
    g.fillStyle = '#fff'; g.font = 'bold ' + Math.round(c * 0.4) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText((R.TILE_INFO[tile] && R.TILE_INFO[tile].label) || '?', px + c / 2, py + c / 2);
  }
  // ---- 仕掛け。文字では教えない。近くへ行くと、ふさいでいるもののすきまから目がのぞき、ガタガタ・カサカサ動く
  function spotAt(x, y) { return W.spots.filter(function (p) { return p.x === x && p.y === y; })[0] || null; }
  function nearSpot(p) { var me = AW.lead(W); return me ? Math.max(0, 1 - (Math.abs(me.x - p.x) + Math.abs(me.y - p.y)) / 9) : 0; }
  // ときどき動く（場所ごとにずれる）: 0〜1
  function stir(p) { var ph = (ft * 0.45 + hash(p.x, p.y)) % 1; return ph < 0.22 ? Math.sin(ph / 0.22 * Math.PI) : 0; }
  function eyes(cx, cy, c, open) {
    if (open <= 0.05) return;
    g.fillStyle = '#ffd95a';
    [-1, 1].forEach(function (s) { g.beginPath(); g.ellipse(cx + s * c * 0.09, cy, c * 0.05, c * 0.055 * open, 0, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#2a1408';
    [-1, 1].forEach(function (s) { g.beginPath(); g.ellipse(cx + s * c * 0.09, cy, c * 0.018, c * 0.045 * open, 0, 0, Math.PI * 2); g.fill(); });
  }
  function drawHole(cx, cy, c, rx) {
    g.fillStyle = '#2f2420'; g.beginPath(); g.ellipse(cx, cy, c * rx * 1.12, c * rx * 0.82, 0, 0, Math.PI * 2); g.fill();
    var grd = g.createRadialGradient(cx, cy + c * 0.05, 0, cx, cy, c * rx);
    grd.addColorStop(0, '#000'); grd.addColorStop(0.75, '#0b0710'); grd.addColorStop(1, '#1d1420');
    g.fillStyle = grd; g.beginPath(); g.ellipse(cx, cy, c * rx, c * rx * 0.7, 0, 0, Math.PI * 2); g.fill();
  }
  function drawSpot(p, tile, px, py, c) {
    var cx = px + c / 2, cy = py + c * 0.62, done = AW.spotDone(W, p);
    if (done) {   // 静まった穴: 底から青い光。立ち直る場所になる（石は drawMarks）
      drawHole(cx, cy, c, 0.46);
      var gl = g.createRadialGradient(cx, cy, 0, cx, cy, c * 0.46);
      gl.addColorStop(0, 'rgba(120,215,255,' + (0.45 + 0.15 * Math.sin(ft * 2)) + ')'); gl.addColorStop(1, 'rgba(120,215,255,0)');
      g.fillStyle = gl; g.beginPath(); g.ellipse(cx, cy, c * 0.46, c * 0.32, 0, 0, Math.PI * 2); g.fill();
      return;
    }
    if (tile === 'fire') return;   // 燃えている間は炎だけ
    var st = stir(p), n = nearSpot(p), blink = Math.sin(ft * 1.7 + p.x) > -0.86 ? 1 : 0.05;
    drawHole(cx, cy, c, 0.5);
    if (tile === 'thicket') {   // 枯れ草の山
      var sway = st * Math.sin(ft * 34) * c * 0.03;
      g.fillStyle = '#8f6d30';
      g.beginPath(); g.moveTo(cx - c * 0.46, cy + c * 0.2); g.quadraticCurveTo(cx - c * 0.4, cy - c * 0.36, cx + sway, cy - c * 0.4); g.quadraticCurveTo(cx + c * 0.4, cy - c * 0.36, cx + c * 0.46, cy + c * 0.2); g.quadraticCurveTo(cx, cy + c * 0.34, cx - c * 0.46, cy + c * 0.2); g.fill();
      for (var row = 0; row < 3; row++) for (var i = 0; i < 9; i++) {   // 上から3段、手前ほど下に重ねた束
        var u = (i + 0.5 + (row % 2) * 0.4) / 9.4 - 0.5, wob = Math.abs(Math.sin(i * 12.9 + row * 4.1 + p.x)), by = cy + c * (-0.12 + row * 0.16) - Math.abs(u) * c * 0.06;
        var bx = cx + u * c * (0.62 + row * 0.17);
        g.strokeStyle = ['#d9b863', '#b8913f', '#c9a550'][(i + row) % 3]; g.lineWidth = Math.max(1.5, c * 0.045); g.lineCap = 'round';
        g.beginPath(); g.moveTo(bx + sway * (1 - row * 0.3), by - c * (0.2 + wob * 0.08)); g.quadraticCurveTo(bx + u * c * 0.12, by - c * 0.05, bx + u * c * 0.3, by + c * (0.08 + wob * 0.05)); g.stroke();
      }
      g.lineCap = 'butt';
      if (n > 0) { g.fillStyle = 'rgba(12,7,10,0.9)'; g.beginPath(); g.ellipse(cx, cy + c * 0.04, c * 0.2, c * 0.1, 0, 0, Math.PI * 2); g.fill(); eyes(cx + sway, cy + c * 0.04, c, n > 0.2 ? blink : 0); }
      return;
    }
    if (enc && enc.phase !== 'watch') return;
    if (!AW.covered(W, p)) eyes(cx, cy + c * 0.02, c * 1.25, blink);   // 開いたままの穴（やめて戻ったあと）
  }
  // 岩の下からのぞく目（岩を描いたあとに、手前のすきまへ）
  function drawPeek(p, px, py, c) {
    var n = nearSpot(p);
    if (n > 0.2) eyes(px + c * 0.5, py + c * 0.93, c * 0.9, Math.sin(ft * 1.7 + p.x) > -0.86 ? 1 : 0.05);
  }
  function drawMarks(px, py, c, x, y) {
    if (W.checks.some(function (m) { return m[0] === x && m[1] === y; })) {
      var on = W.checkpoint[0] === x && W.checkpoint[1] === y;
      g.fillStyle = '#7d736c'; g.beginPath(); g.ellipse(px + c / 2, py + c * 0.78, c * 0.28, c * 0.1, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = on ? 'rgba(130,220,255,' + (0.6 + 0.3 * Math.sin(ft * 4)) + ')' : 'rgba(170,160,150,0.8)';
      g.beginPath(); g.moveTo(px + c / 2, py + c * 0.25); g.lineTo(px + c * 0.62, py + c * 0.55); g.lineTo(px + c / 2, py + c * 0.78); g.lineTo(px + c * 0.38, py + c * 0.55); g.fill();
    }
    var door = AW.doorAt(W, x, y);
    if (door) drawDoor(door, px, py, c);
    if (W.scene && inRect(W.scene, x, y)) return;   // まとめの場所の G には門を置かない（見えているその場所が、そのままステージになる）
    var nx = W.goal.some(function (m) { return m[0] === x && m[1] === y; }) && W.step >= 0 ? course()[W.step + 1] : null;
    if (nx) drawDoor({ x: x, y: y, ch: 'G', def: nx.map ? { name: MAPS.stepName(nx), to: { map: nx.map } } : { name: MAPS.stepName(nx), stage: nx.stage } }, px, py, c);
    else if (W.goal.some(function (m) { return m[0] === x && m[1] === y; })) {
      g.fillStyle = '#d9c9a3'; g.fillRect(px + c * 0.28, py + c * 0.12, c * 0.06, c * 0.8);
      g.fillStyle = '#7dd3fc';
      g.beginPath(); g.moveTo(px + c * 0.34, py + c * 0.14); g.lineTo(px + c * (0.8 + 0.04 * Math.sin(ft * 5)), py + c * 0.26); g.lineTo(px + c * 0.34, py + c * 0.4); g.fill();
    }
  }
  // 入口: 石の門と、中の光（区画へは青、地図へは白）。クリアした入口は金色。名前は近くに来たら出す
  function drawDoor(d, px, py, c) {
    var done = !!W.cleared[W.mapId + ':' + d.ch], toMap = !d.def.stage;
    g.fillStyle = '#6f655e';
    g.fillRect(px + c * 0.12, py + c * 0.1, c * 0.14, c * 0.85); g.fillRect(px + c * 0.74, py + c * 0.1, c * 0.14, c * 0.85);
    g.fillRect(px + c * 0.08, py + c * 0.04, c * 0.84, c * 0.14);
    var pulse = 0.55 + 0.25 * Math.sin(ft * 3);
    g.fillStyle = done ? 'rgba(255,210,80,' + pulse + ')' : toMap ? 'rgba(235,240,255,' + pulse + ')' : 'rgba(120,200,255,' + pulse + ')';
    g.fillRect(px + c * 0.26, py + c * 0.18, c * 0.48, c * 0.77);
    var me = AW.lead(W);
    var name = d.def.name || (d.def.to && MAPS.find(d.def.to.map) && MAPS.find(d.def.to.map).name) || '';
    if (name && me && Math.abs(me.x - d.x) + Math.abs(me.y - d.y) <= 3) {
      labels.push({ text: name, px: px, py: py, c: c, gold: done });   // 名前はマスをすべて描いたあとで（下の行に隠れないように）
    }
  }
  function drawSlime(u, x, y, c, flash) {
    var bob = Math.sin(ft * 5 + (u.id.charCodeAt(1) || 0)) * 0.5 + 0.5;
    var m = W.mob[u.id] || {};
    var cx = x + c / 2, cy = y + c * 0.78;
    var w = c * (0.36 + bob * 0.04), h = c * (0.34 - bob * 0.05);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(cx, cy + c * 0.05, w, c * 0.07, 0, 0, Math.PI * 2); g.fill();
    var body = u.adv && u.adv.guard ? LOOK.SLIME.guard : LOOK.SLIME.roam;
    if (flash) body = '#ffffff';
    g.fillStyle = body;
    g.beginPath(); g.moveTo(cx - w, cy); g.quadraticCurveTo(cx - w, cy - h * 2, cx, cy - h * 2.1); g.quadraticCurveTo(cx + w, cy - h * 2, cx + w, cy); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.ellipse(cx - w * 0.4, cy - h * 1.5, w * 0.18, h * 0.3, -0.5, 0, Math.PI * 2); g.fill();
    var D = R.DIRS[u.facing] || R.DIRS.down, ex = D.dx * c * 0.07, ey = D.dy * c * 0.04;
    g.fillStyle = '#1b2a1b';
    [-1, 1].forEach(function (s) { g.beginPath(); g.ellipse(cx + s * w * 0.35 + ex, cy - h * 1.1 + ey, c * 0.035, m.aware ? c * 0.06 : c * 0.02, 0, 0, Math.PI * 2); g.fill(); });
    if (u.adv && u.adv.guard && !m.aware) {
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.font = 'bold ' + Math.round(c * 0.22) + 'px sans-serif'; g.textAlign = 'center';
      g.fillText('z', cx + w * 0.9, cy - h * 2.2 - bob * c * 0.06);
    }
    if (m.aware && !awareWas[u.id]) { awareWas[u.id] = ft; }
    if (!m.aware) delete awareWas[u.id];
    if (awareWas[u.id] !== undefined && ft - awareWas[u.id] < 0.7) {
      g.fillStyle = '#ffd23f'; g.font = 'bold ' + Math.round(c * 0.36) + 'px sans-serif'; g.textAlign = 'center';
      g.fillText('!', cx, cy - h * 2.4);
    }
    if (u.burn > 0) flame(cx + w * 0.7, cy - h * 1.9, c * 0.35, ft, 0.3, false);
  }
  // 岩: 丸い大岩（置きもの。風で押せる）
  function drawRock(x, y, c, id) {
    var cx = x + c / 2, cy = y + c * 0.62;
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(cx, y + c * 0.9, c * 0.38, c * 0.08, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#8d8781';
    g.beginPath(); g.moveTo(cx - c * 0.4, cy + c * 0.26); g.quadraticCurveTo(cx - c * 0.46, cy - c * 0.2, cx - c * 0.1, cy - c * 0.38);
    g.quadraticCurveTo(cx + c * 0.3, cy - c * 0.46, cx + c * 0.42, cy - c * 0.02); g.quadraticCurveTo(cx + c * 0.46, cy + c * 0.24, cx + c * 0.3, cy + c * 0.3); g.closePath(); g.fill();
    g.fillStyle = '#a9a39c'; g.beginPath(); g.ellipse(cx - c * 0.12, cy - c * 0.18, c * 0.16, c * 0.1, -0.4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#5f5a55'; g.lineWidth = Math.max(1, c * 0.03);
    g.beginPath(); g.moveTo(cx + c * 0.05, cy - c * 0.05); g.lineTo(cx + c * 0.2, cy + c * 0.1); g.lineTo(cx + c * 0.16, cy + c * 0.24); g.stroke();
  }
  // 押す区間の敵: 動かない敵（灰色の石の番人）・硬い敵（鎧の青黒）はその場から動かない。強い敵（大きな赤）は気づくと追ってくる
  var FOE_LOOK = LOOK.FOE;
  function drawFoe(u, x, y, c, flash) {
    var role = (u.adv && u.adv.role) || 'guard', L = FOE_LOOK[role] || FOE_LOOK.guard, k = L[2];
    var bob = Math.sin(ft * 2.4 + (u.id.charCodeAt(1) || 0)) * 0.5 + 0.5;
    var m = W.mob[u.id] || {};
    // 強い敵の構え: 隣に来てから体当たりまで、赤い光が強くなり、体が震える（この間に押せば助かる）
    var wind = role === 'boss' && m.near ? Math.min(1, (m.atk || 0) / Math.max(0.1, S.foes.bossWindup)) : 0;
    var cx = x + c / 2 + (wind ? Math.sin(ft * 60) * c * 0.04 * wind : 0), base = y + c * 0.9, w = c * 0.38 * k, h = c * 0.74 * k;
    if (wind) {
      var glow = g.createRadialGradient(cx, base - h * 0.5, 0, cx, base - h * 0.5, c * (0.5 + 0.4 * wind));
      glow.addColorStop(0, 'rgba(255,60,40,' + (0.55 * wind) + ')'); glow.addColorStop(1, 'rgba(255,60,40,0)');
      g.fillStyle = glow; g.fillRect(cx - c, base - h * 0.5 - c, c * 2, c * 2);
    }
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(cx, base, w * 1.05, c * 0.08, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = flash ? '#fff' : L[0];
    g.beginPath(); g.moveTo(cx - w, base); g.lineTo(cx - w * 0.9, base - h * 0.7); g.quadraticCurveTo(cx, base - h * (1.05 + bob * 0.02), cx + w * 0.9, base - h * 0.7); g.lineTo(cx + w, base); g.closePath(); g.fill();
    g.fillStyle = flash ? '#ddd' : L[1];
    g.fillRect(cx - w, base - h * 0.32, w * 2, h * 0.1);   // 帯
    if (role === 'hard') { g.fillRect(cx - w * 1.1, base - h * 0.74, w * 0.36, h * 0.2); g.fillRect(cx + w * 0.74, base - h * 0.74, w * 0.36, h * 0.2); }   // 肩当て
    if (role === 'boss') { g.beginPath(); g.moveTo(cx - w * 0.55, base - h * 0.88); g.lineTo(cx - w * 0.75, base - h * 1.18); g.lineTo(cx - w * 0.3, base - h * 0.96); g.fill(); g.beginPath(); g.moveTo(cx + w * 0.55, base - h * 0.88); g.lineTo(cx + w * 0.75, base - h * 1.18); g.lineTo(cx + w * 0.3, base - h * 0.96); g.fill(); }   // 角
    var D = R.DIRS[u.facing] || R.DIRS.down, ex = D.dx * c * 0.06, ey = D.dy * c * 0.03;
    g.fillStyle = role === 'boss' ? '#ffd23f' : role === 'hard' ? '#9fd3ff' : '#2a2725';
    [-1, 1].forEach(function (s) { g.beginPath(); g.ellipse(cx + s * w * 0.35 + ex, base - h * 0.62 + ey, c * 0.045 * k, c * 0.03 * k, 0, 0, Math.PI * 2); g.fill(); });
    // 強い敵が気づいた瞬間の「！」（スライムと同じ）
    if (role === 'boss') {
      if (m.aware && awareWas[u.id] === undefined) awareWas[u.id] = ft;
      if (!m.aware) delete awareWas[u.id];
      if (awareWas[u.id] !== undefined && ft - awareWas[u.id] < 0.8) {
        g.fillStyle = '#ffd23f'; g.font = 'bold ' + Math.round(c * 0.42) + 'px sans-serif'; g.textAlign = 'center';
        g.fillText('!', cx, base - h * 1.3);
      }
    }
    // 残りの HP（減っているときだけ。細い棒）
    if (u.hp !== undefined && u.maxHp && u.hp < u.maxHp) {
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(cx - w, base - h * 1.15, w * 2, c * 0.06);
      g.fillStyle = '#ef4444'; g.fillRect(cx - w, base - h * 1.15, w * 2 * Math.max(0, u.hp / u.maxHp), c * 0.06);
    }
  }
  function drawMage(u, x, y, c) {
    var p = W.pl[u.id] || {};
    if (p.hurtT < S.player.hurtSec && Math.floor(ft * 14) % 2 === 0) return;
    var cx = x + c / 2, cy = y + c * 0.82;
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(cx, cy + c * 0.04, c * 0.26, c * 0.07, 0, 0, Math.PI * 2); g.fill();
    var col = ROBE[u.magic] || ROBE.other;
    g.fillStyle = col[0];
    g.beginPath(); g.moveTo(cx - c * 0.24, cy); g.lineTo(cx, cy - c * 0.52); g.lineTo(cx + c * 0.24, cy); g.fill();
    g.fillStyle = '#f2d2b6'; g.beginPath(); g.arc(cx, cy - c * 0.52, c * 0.13, 0, Math.PI * 2); g.fill();
    g.fillStyle = col[1];
    g.beginPath(); g.moveTo(cx - c * 0.2, cy - c * 0.58); g.lineTo(cx + c * 0.05, cy - c * 0.98); g.lineTo(cx + c * 0.2, cy - c * 0.58); g.fill();
    // 向き（撃つ方向）
    var D = R.DIRS[u.facing], ax = cx + D.dx * c * 0.42, ay = cy - c * 0.4 + D.dy * c * 0.42;
    g.strokeStyle = 'rgba(220,245,255,0.9)'; g.lineWidth = Math.max(2, c * 0.05);
    g.beginPath(); g.arc(ax, ay, c * 0.09, 0, Math.PI * 1.5); g.stroke();
    g.fillStyle = '#f2d2b6'; g.beginPath(); g.arc(cx + D.dx * c * 0.1, cy - c * 0.5 + D.dy * c * 0.06, c * 0.03, 0, Math.PI * 2); g.fill();
  }
  var ROBE = LOOK.ROBE;   // 仲間の服の色（魔法ごと）: [服, 帽子]。区画でも同じ色（adventure/look.js）
  function heart(x, y, s, full) {
    g.fillStyle = full ? '#ef4444' : 'rgba(255,255,255,0.18)';
    g.beginPath(); g.moveTo(x, y + s * 0.3);
    g.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
    g.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.8, x, y + s);
    g.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
    g.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3); g.fill();
  }

  function draw(dt) {
    var c = S.view.cell, vw = window.innerWidth, vh = window.innerHeight;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#211a17'; g.fillRect(0, 0, vw, vh);
    // ユニットの描く位置
    var sp = Math.min(1, dt * 16);
    W.s.units.forEach(function (u) {
      var p = rp[u.id];
      if (!p) rp[u.id] = { x: u.x, y: u.y };
      else { p.x += (u.x - p.x) * sp; p.y += (u.y - p.y) * sp; }
    });
    if (enc && enc.cut && enc.me && enc.phase !== 'watch' && enc.phase !== 'back' && W.unitId && rp[W.unitId]) {   // 魔法使いは、盤面のはじめの場所へ跳ぶ
      var hop = enc.phase === 'burst' ? Math.max(0, Math.min(1, (enc.t - enc.t0 - 0.35) / 0.4)) : 1, q = rp[W.unitId];
      q.x = enc.from.x + (enc.me[0] - enc.from.x) * hop; q.y = enc.from.y + (enc.me[1] - enc.from.y) * hop - (enc.from.x === enc.me[0] && enc.from.y === enc.me[1] ? 0 : Math.sin(hop * Math.PI) * 0.6);
    }
    // カメラ
    var me = AW.lead(W), mp = me && rp[me.id] ? rp[me.id] : { x: W.start[0], y: W.start[1] };
    var tx = (mp.x + 0.5) * c - vw / 2, ty = (mp.y + 0.5) * c - vh / 2;
    tx = W.w * c <= vw ? (W.w * c - vw) / 2 : Math.max(0, Math.min(W.w * c - vw, tx));
    ty = W.h * c <= vh ? (W.h * c - vh) / 2 : Math.max(0, Math.min(W.h * c - vh, ty));
    if (!cam.ready) { cam.x = tx; cam.y = ty; cam.ready = true; }
    cam.x += (tx - cam.x) * Math.min(1, dt * 6); cam.y += (ty - cam.y) * Math.min(1, dt * 6);
    var sk = ft - shake.t0, ox = 0, oy = 0;
    if (sk >= 0 && sk < 0.35) { var a = shake.amp * (1 - sk / 0.35); ox = Math.sin(ft * 90) * a; oy = Math.cos(ft * 70) * a; }
    var X0 = -cam.x + ox, Y0 = -cam.y + oy;
    var x0 = Math.max(0, Math.floor(cam.x / c) - 1), x1 = Math.min(W.w - 1, Math.ceil((cam.x + vw) / c) + 1);
    var y0 = Math.max(0, Math.floor(cam.y / c) - 1), y1 = Math.min(W.h - 1, Math.ceil((cam.y + vh) / c) + 1);
    // 突入: 穴を真ん中に、画面が吸いこまれていく
    encAt = null;
    if (enc && enc.cut) {
      // 切り取り: 四角が、盤面の場所へ動きながら大きくなる
      var rc = enc.cut, z1 = enc.board ? Math.min(enc.board.h / (rc.h * c), enc.board.w / (rc.w * c)) : Math.min(vh * 0.8 / (rc.h * c), vw * 0.6 / (rc.w * c));
      var e1 = enc.pull * enc.pull * (3 - 2 * enc.pull), zz = 1 + (z1 - 1) * e1;
      var ax = X0 + (rc.x + rc.w / 2) * c, ay = Y0 + (rc.y + rc.h / 2) * c;
      var bx = enc.board ? enc.board.x + enc.board.w / 2 : vw * 0.35, by = enc.board ? enc.board.y + enc.board.h / 2 : vh / 2;
      g.translate(ax + (bx - ax) * e1, ay + (by - ay) * e1); g.scale(zz, zz); g.translate(-ax, -ay);
    } else if (enc) {
      encAt = { x: X0 + (enc.x + 0.5) * c, y: Y0 + (enc.y + 0.62) * c };
      var z = 1 + 2.2 * enc.pull * enc.pull;
      if (z > 1) { g.translate(encAt.x, encAt.y); g.scale(z, z); g.translate(-encAt.x, -encAt.y); }
    }
    // 地形（波が届くまで前の地形）
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) {
      var kk = x + ',' + y, hd = hold[kk], tile = R.getTile(W.s, x, y);
      if (hd) { if (ft < hd.until) tile = hd.tile; else delete hold[kk]; }
      tile = sceneTile(x, y) || tile;
      drawTile(tile, x, y, X0 + x * c, Y0 + y * c, c);
      drawMarks(X0 + x * c, Y0 + y * c, c, x, y);
    }
    // 波（風の通り道・燃え広がり）
    fx = fx.filter(function (f) {
      var age = ft - f.t0;
      if (f.type === 'wind') {
        var D = R.DIRS[f.dir];
        f.cells.forEach(function (cc, i) {
          var ta = age - (i + 1) * 0.07 * F();
          if (ta < 0 || ta > 0.35 * F()) return;
          var al = 1 - ta / (0.35 * F()), px = X0 + (cc[0] + 0.5) * c, py = Y0 + (cc[1] + 0.5) * c;
          g.strokeStyle = 'rgba(235,250,255,' + al + ')'; g.lineWidth = Math.max(2, c * 0.07);
          for (var j = -1; j <= 1; j++) {
            var nx = -D.dy, ny = D.dx, off = j * c * 0.22, run = ta / (0.35 * F()) * c * 0.5;
            g.beginPath();
            g.moveTo(px - D.dx * c * 0.45 + nx * off + D.dx * run, py - D.dy * c * 0.45 + ny * off + D.dy * run);
            g.lineTo(px + D.dx * c * 0.25 + nx * off + D.dx * run, py + D.dy * c * 0.25 + ny * off + D.dy * run);
            g.stroke();
          }
        });
        return age < (f.cells.length + 1) * 0.07 * F() + 0.4 * F();
      }
      if (f.type === 'spread') {
        f.cells.forEach(function (cc, i) {
          var ta = age - i * 0.11 * F();
          if (ta < 0 || ta > 0.6 * F()) return;
          if (!f['p' + i]) { f['p' + i] = true; puff(cc[0], cc[1], 'ember', 12); }
          var al = 1 - ta / (0.6 * F()), px = X0 + (cc[0] + 0.5) * c, py = Y0 + (cc[1] + 0.5) * c;
          var grd = g.createRadialGradient(px, py, 0, px, py, c * (0.5 + ta * 1.2));
          grd.addColorStop(0, 'rgba(255,230,120,' + al + ')'); grd.addColorStop(0.5, 'rgba(255,120,20,' + (al * 0.8) + ')'); grd.addColorStop(1, 'rgba(255,60,0,0)');
          g.fillStyle = grd; g.fillRect(px - c * 1.2, py - c * 1.2, c * 2.4, c * 2.4);
        });
        return age < f.cells.length * 0.11 * F() + 0.7 * F();
      }
      if (f.type === 'revive') {
        if (age < 0) return true;   // まだ始まっていない輪（少し遅れて出る）
        if (age > 0.8) return false;
        var rx = X0 + (f.cell[0] + 0.5) * c, ry = Y0 + (f.cell[1] + 0.5) * c;
        g.strokeStyle = 'rgba(130,220,255,' + (1 - age / 0.8) + ')'; g.lineWidth = 3;
        g.beginPath(); g.arc(rx, ry, c * (0.2 + age * 1.2), 0, Math.PI * 2); g.stroke();
        return true;
      }
      return f.type === 'hurt' ? age < 0.3 : false;
    });
    // ユニット（下の行から順に）
    var units = W.s.units.slice().sort(function (a, b) { return (rp[a.id] ? rp[a.id].y : a.y) - (rp[b.id] ? rp[b.id].y : b.y); });
    drawScene(X0, Y0, c);
    units.forEach(function (u) {
      if (enc && enc.cut && enc.phase !== 'watch' && u.id !== W.unitId && u.kind !== 'rock' && inRect(enc.cut, u.x, u.y)) return;   // 切り取る四角にいたスライムは、よける
      var p = rp[u.id], px = X0 + p.x * c, py = Y0 + p.y * c;
      looks[u.id] = { side: u.side, kind: u.kind, adv: u.adv, facing: u.facing };
      if (u.side === 'enemy' && u.adv && u.adv.kind === 'foe') drawFoe(u, px, py, c, false);
      else if (u.side === 'enemy') drawSlime(u, px, py, c, false);
      else if (u.side === 'ally') drawMage(u, px, py, c);
      else if (u.kind === 'rock') {
        var on = spotAt(u.x, u.y), tr = on ? stir(on) * Math.sin(ft * 40) * c * 0.03 : 0;   // 穴をふさぐ岩は、ときどきガタガタ動く
        drawRock(px + tr, py - Math.abs(tr) - (on ? c * 0.08 : 0), c, u.id);
        if (on) drawPeek(on, px, py, c);
      }
    });
    drawBurst(X0, Y0, c);
    ghosts = ghosts.filter(function (gh) {
      var lk = gh.look || {};
      var paint = function (gx, gy, flash) {
        if (gh.kind === 'rock') drawRock(gx, gy, c, 'g');
        else if (gh.side === 'enemy' && lk.adv && lk.adv.kind === 'foe') drawFoe({ id: 'E0', facing: lk.facing || 'down', adv: lk.adv, burn: 0 }, gx, gy, c, flash);
        else if (gh.side === 'enemy') drawSlime({ id: 'E0', facing: 'down', burn: 0 }, gx, gy, c, flash);
        else if (gh.side === 'ally') drawMage({ id: 'ghost', magic: 'wind', facing: lk.facing || 'down' }, gx, gy, c);
      };
      if (gh.fall) {
        // 落ちる: 穴のマスへすべりこんでから、小さく暗くなって消える
        var fa = ft - gh.fall.t0, slide = Math.min(1, Math.max(0, fa / 0.12));
        if (fa > 0.75) return false;
        var fx0 = gh.x + (gh.fall.to[0] - gh.x) * slide, fy0 = gh.y + (gh.fall.to[1] - gh.y) * slide;
        var sc = fa < 0.12 ? 1 : Math.max(0.05, 1 - (fa - 0.12) / 0.6);
        var cx0 = X0 + (fx0 + 0.5) * c, cy0 = Y0 + (fy0 + 0.5) * c;
        g.save(); g.translate(cx0, cy0 + (1 - sc) * c * 0.25); g.scale(sc, sc); g.globalAlpha = Math.max(0, sc);
        paint(-c / 2, -c / 2, false);
        g.restore(); g.globalAlpha = 1;
        return true;
      }
      if (ft < gh.until) { paint(X0 + gh.x * c, Y0 + gh.y * c, Math.floor(ft * 20) % 2 === 0); return true; }
      if (!gh.done) { gh.done = true; puff(gh.x, gh.y, gh.kind === 'rock' ? 'rubble' : gh.side === 'enemy' ? 'goo' : 'smoke', 14); }
      return false;
    });
    // 粒
    parts = parts.filter(function (p) {
      p.age += dt; if (p.age < 0) return true;
      if (p.age > p.life) return false;
      p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'goo' || p.kind === 'rubble') p.vy += 6 * dt;
      var al = 1 - p.age / p.life;
      g.fillStyle = p.kind === 'rubble' ? 'rgba(150,135,120,' + al + ')' : p.kind === 'goo' ? 'rgba(110,210,100,' + al + ')' : p.kind === 'ember' ? 'rgba(255,' + Math.round(140 + 100 * al) + ',40,' + al + ')' : 'rgba(150,140,135,' + (al * 0.6) + ')';
      g.beginPath(); g.arc(X0 + p.x * c, Y0 + p.y * c, c * p.size * (p.kind === 'smoke' ? 1 + p.age : 1), 0, Math.PI * 2); g.fill();
      return true;
    });
    // 数字
    nums = nums.filter(function (n) {
      var age = ft - n.t0; if (age < 0) return true; if (age > 0.9) return false;
      g.font = 'bold ' + Math.round(c * 0.38) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,' + (1 - age / 0.9) + ')';
      g.fillStyle = n.ally ? 'rgba(255,120,120,' + (1 - age / 0.9) + ')' : 'rgba(255,240,200,' + (1 - age / 0.9) + ')';
      var nx = X0 + (n.x + 0.5) * c, ny = Y0 + (n.y + 0.2) * c - age * c * 0.6;
      g.strokeText(n.text, nx, ny); g.fillText(n.text, nx, ny);
      return true;
    });
    // 入口の名前: 上に入らない（画面の上の端）ときは門の下に
    labels.forEach(function (l) {
      var fs = Math.max(12, Math.round(l.c * 0.3)), below = l.py - fs < 4, ty = below ? l.py + l.c + 2 : l.py - 2;
      g.font = 'bold ' + fs + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = below ? 'top' : 'bottom';
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.fillStyle = l.gold ? '#ffe08a' : '#fff';
      g.strokeText(l.text, l.px + l.c / 2, ty); g.fillText(l.text, l.px + l.c / 2, ty);
    });
    labels = [];
    // 当たったとき、画面のふちを赤く
    if (enc && enc.cut) drawCut(X0, Y0, c, vw, vh);
    var hurt = fx.filter(function (f) { return f.type === 'hurt' && ft >= f.t0; })[0];
    if (hurt) { g.fillStyle = 'rgba(255,0,0,' + (0.25 * (1 - (ft - hurt.t0) / 0.3)) + ')'; g.fillRect(0, 0, vw, vh); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (enc && encAt) drawSwallow(vw, vh, c);
    if (enc && enc.pull > 0.4) return;   // 吸いこまれている間は、HP などは出さない
    // HP とたおした数
    if (me) for (var i = 0; i < me.maxHp; i++) heart(28 + i * 26, 18, 22, i < me.hp);
    g.fillStyle = '#59c25a'; g.beginPath(); g.ellipse(34, 68, 12, 9, 0, Math.PI, 0); g.fill(); g.fillRect(22, 68, 24, 2);
    g.fillStyle = '#fff'; g.font = 'bold 18px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('× ' + W.kills, 54, 64);
    // 見つけて静めた穴（1つ見つけてから出す。いくつあるかは、ここまでの札まで言わない）
    var fd = AW.found(W, mapIds()).n;
    if (fd) { drawHole(150, 68, 26, 0.46); g.fillStyle = 'rgba(120,215,255,0.75)'; g.beginPath(); g.ellipse(150, 68, 7, 5, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillText('× ' + fd, 170, 64); }
    // 仲間（2人以上のとき）: 魔法の色の丸。出ている仲間は大きく
    if (W.party.length > 1) W.party.forEach(function (p, i) {
      var on = i === W.active, col = ROBE[p.magic] || ROBE.other, x = 34 + i * 34, y = 100;
      g.fillStyle = col[0]; g.globalAlpha = on ? 1 : 0.55;
      g.beginPath(); g.arc(x, y, on ? 13 : 10, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      if (on) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(); }
      g.fillStyle = '#fff'; g.font = 'bold ' + (on ? 13 : 11) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(R.magicName(p.magic), x, y + 1);
    });
    // 地図の名前（着いたとき）
    if (banner) {
      var ba = ft - banner.t0, al = ba < 0.3 ? ba / 0.3 : ba > 2 ? 1 - (ba - 2) / 0.6 : 1;
      if (ba > 2.6) banner = null;
      else {
        g.globalAlpha = Math.max(0, al);
        g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, vh * 0.16, vw, 54);
        g.fillStyle = '#fff'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(banner.text, vw / 2, vh * 0.16 + 27);
        g.globalAlpha = 1;
      }
    }
    // 入口へ: 暗くなってから区画へ
    if (leaving) {
      g.fillStyle = 'rgba(10,8,7,' + Math.min(1, (ft - leaving.t0) / 0.5) + ')'; g.fillRect(0, 0, vw, vh);
      if (leaving.name) { g.fillStyle = '#fff'; g.font = 'bold 24px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(leaving.name, vw / 2, vh / 2); }
    }
  }

  // 入口に入った（W.enter）: 区画のステージなら、今の外を控えて区画のページへ。ほかの地図へなら、その地図へ
  function goThrough() {
    var en = W.enter;
    if (!en || leaving) return;
    var d = en.door || {};
    if (d.stage) {
      try { localStorage.setItem(TRIP_KEY, JSON.stringify({ world: AW.save(W), ch: en.ch })); } catch (e) { /* 控えられなくても区画へは行ける（戻ると地図のはじめから） */ }
      leaving = { t0: ft, name: d.name || '' };
      var url = 'index.html?stage=' + encodeURIComponent(d.stage) + '&back=adventure.html';
      setTimeout(function () { location.href = url; }, 600);
    } else if (d.to) setWorld(AW.travel(W, S, d.to));
    else W.enter = null;   // 中身のない入口は、ただの地面と同じ
  }
  // 順番の次へ（G に着いた・始めてすぐ区画）: 地図ならその地図へ、区画なら今の外を控えて区画のページへ、最後のあとは「ここまで」
  function follow(r) {
    if (leaving) return;
    if (r.kind === 'map') { setWorld(r.world); return; }
    if (r.kind === 'title') { location.href = 'index.html'; return; }
    if (r.kind === 'stage' && r.world && r.world === W && ST.find(r.stage)) {   // まとめ: ページを移らず、今いる場所の上で始める
      W.advanced = false;
      AW.goalEncounter(W, r.stage, r.step);
      return;
    }
    if (r.kind === 'stage') {
      try { localStorage.setItem(TRIP_KEY, JSON.stringify({ world: r.world ? AW.save(r.world) : null, step: r.step })); } catch (e) { /* 控えられなくても区画へは行ける */ }
      leaving = { t0: ft, name: r.name || '' };
      var url = 'index.html?stage=' + encodeURIComponent(r.stage) + '&back=adventure.html';
      setTimeout(function () { location.href = url; }, 600);
      return;
    }
    W.finished = true;   // ここまで
  }

  function mapIds() { return course().filter(function (st) { return st.map; }).map(function (st) { return st.map; }); }

  // ---- 突入（仕掛けの穴が開いた W.encounter → ステージ → 外へ）
  //   watch  魔法の結果（岩が動く・燃え広がりが届く）を見せ終わるまで待つ。その間に、裏で窓を読みこむ
  //   burst  穴から敵が飛び出す（ステージの敵と同じ姿・同じ数）
  //   pull   画面が穴に吸いこまれて暗くなる。窓の用意ができるまでそのまま
  //   open   暗がりの真ん中から、ステージが開く → battle 遊んでいる間、外は止まっている
  //   close  ステージが穴へ閉じる → back 穴から外へ吐き出される
  //   ステージに cut（地図のどこを切り取ったか）があるときは、吸いこむ代わりに切り取る: burst で敵と魔法使いが盤面のマスへ跳ぶ → pull で四角の外が暗くなり、四角が盤面の場所へ寄る → open でそのまま盤面に変わる。戻るときは逆
  //   秒数は「見せ方の速さ」（view.fx）を掛ける
  var enc = null, encAt = null;
  var ENC_SEC = { burst: 1.15, pull: 0.65, open: 0.6, close: 0.45, back: 0.55 }, ENC_WAIT = 15;   // ENC_WAIT: これだけ待っても窓が開かなければ、外へ戻る（秒）
  var battle = document.getElementById('battle');
  function encGo(phase) { enc.phase = phase; enc.t0 = enc.t; }
  function beginEncounter() {
    var en = W.encounter, st = ST.find(en.stage), foes = [];
    if (st) st.def.enemies.forEach(function (e) { foes.push(LOOK.url({ side: 'enemy', stand: (e[3] || {}).stand, facing: 'down' }, st.look)); });
    else foes = [0, 1, 2].map(function () { return LOOK.url({ side: 'enemy', stand: 'x', facing: 'down' }, { x: 'slime-roam' }); });
    var me = AW.lead(W), cut = st && st.cut && st.cut.map === W.mapId ? { x: st.cut.x, y: st.cut.y, w: st.def.rows[0].length, h: st.def.rows.length } : null;
    enc = { x: en.x, y: en.y, first: en.first, goal: !!en.goal, step: en.step, stage: en.stage, cut: cut, board: null, from: me ? { x: me.x, y: me.y } : null,
      me: cut && [cut.x + st.def.allies[0][1], cut.y + st.def.allies[0][2]], at: cut && st.def.enemies.map(function (e) { return [cut.x + e[1], cut.y + e[2]]; }), phase: 'watch', t: 0, t0: 0, pull: 0, ready: false, result: null, frame: null,
      foes: foes.map(function (src) { var im = new Image(); if (src) im.src = src; return im; }) };
    dropKeys();
    document.body.classList.add('entering');   // ⚙ と操作の案内をしまう
    var f = document.createElement('iframe');
    f.title = 'ステージ'; f.allow = 'autoplay';
    f.src = 'index.html?stage=' + encodeURIComponent(en.stage) + '&back=adventure.html&embed=1';
    battle.innerHTML = ''; battle.appendChild(f);
    // 開くまでは、ほとんど透明で重ねておく（まるごと隠すと、file:// では窓の中が描かれず、開いた最初のこまが白くなる）
    battle.style.clipPath = 'none'; battle.style.opacity = '0.004'; battle.style.pointerEvents = 'none'; battle.hidden = false;
    enc.frame = f;
  }
  function dropKeys() { held = []; keysDown = {}; shootHeld = false; shiftOn = false; tapDir = null; shootTap = false; swapTap = false; }
  window.addEventListener('message', function (e) {
    if (!enc || !enc.frame || e.source !== enc.frame.contentWindow || !e.data || e.data.caffilia !== 'adventure') return;   // 自分の窓からだけ
    if (e.data.what === 'ready') { enc.ready = true; if (enc.phase === 'watch' || enc.phase === 'burst') enc.board = e.data.board || null; }   // 動きはじめてからは、行き先を変えない
    else if (e.data.what === 'clear' || e.data.what === 'leave') enc.result = e.data.what;
  });
  function iris(k) {   // 0: 閉じている、1: 全部見える
    if (enc.cut) { battle.style.pointerEvents = k >= 1 ? '' : 'none'; battle.style.opacity = k >= 1 ? '' : String(Math.max(0.004, k)); return; }   // 切り取り: 同じ場所が、そのまま盤面に変わる
    var x = encAt ? encAt.x : window.innerWidth / 2, y = encAt ? encAt.y : window.innerHeight / 2;
    var far = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    battle.style.opacity = ''; battle.style.pointerEvents = '';
    battle.style.clipPath = k >= 1 ? 'none' : 'circle(' + Math.round(far * k) + 'px at ' + Math.round(x) + 'px ' + Math.round(y) + 'px)';
  }
  function encStep(dt) {
    enc.t += dt / Math.max(0.1, F());
    var a = enc.t - enc.t0, k = ENC_SEC[enc.phase] ? Math.min(1, a / ENC_SEC[enc.phase]) : 0;
    if (enc.phase === 'watch') {
      var busy = Object.keys(hold).length || fx.some(function (f) { return f.type === 'wind' || f.type === 'spread'; });
      if ((a > (enc.first ? 0.45 : 0.15) && !busy) || a > 2) {
        encGo(enc.first ? 'burst' : 'pull');
        if (enc.goal) shake = { t0: ft, amp: 5 };
        else if (enc.first) { shake = { t0: ft, amp: 8 }; puff(enc.x, enc.y, 'rubble', 22); puff(enc.x, enc.y, 'smoke', 14); }
      }
    } else if (enc.phase === 'burst') { if (k >= 1 && (!enc.cut || enc.ready || enc.result || a > 4)) encGo('pull'); }   // 切り取り: 盤面の場所が分かってから動きだす
    else if (enc.phase === 'pull') {
      enc.pull = k;
      if (k >= 1 && enc.result) finishEncounter();   // 開く前に戻ってきた（ステージが見つからない）
      else if (k >= 1 && enc.ready) encGo('open');
      else if (a > ENC_WAIT) { enc.result = 'leave'; finishEncounter(); }
    } else if (enc.phase === 'open') {
      iris(k * k * (3 - 2 * k));
      if (k >= 1) { encGo('battle'); enc.frame.contentWindow.focus(); enc.frame.contentWindow.postMessage({ caffilia: 'adventure', what: 'opened' }, '*'); }
    } else if (enc.phase === 'battle') { if (enc.result) encGo('close'); }
    else if (enc.phase === 'close') { iris(Math.pow(1 - k, 2)); if (k >= 1) finishEncounter(); }
    else if (enc.phase === 'back') { enc.pull = Math.pow(1 - k, 2); if (k >= 1) endEncounter(); }
  }
  function endEncounter() {
    var was = enc;
    enc = null; document.body.classList.remove('entering');
    if (was.goal && was.result === 'clear') follow(AW.stepAt(S, course(), was.step + 1, W));   // まとめをクリア: 順番の次へ（最後なら、ここまで）
  }
  // ---- 切り取り（オーナー 12/27「アドベンチャーステージの一部分を切り取ってストラテジーさせる感じ」）
  function inRect(r, x, y) { return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h; }
  // まとめの場所の地形: 始まるまでは、ステージのはじめの姿のまま。クリアしたあとは、枯れ草が燃えている
  function sceneTile(x, y) {
    if (!W.scene || !inRect(W.scene, x, y)) return null;
    var t = MAPS.LEGEND[W.map.rows[y][x]] || 'empty';
    return t === 'thicket' && W.scene.done ? 'smallfire' : t;
  }
  // まとめの場所の敵: 始まる前から、その場所に立って見えている
  var sceneArt = {};
  function artOf(stage) {
    if (!sceneArt[stage]) { var st = ST.find(stage); sceneArt[stage] = st.def.enemies.map(function (e) { var im = new Image(); im.src = LOOK.url({ side: 'enemy', stand: (e[3] || {}).stand, facing: e[4] || 'down' }, st.look); return im; }); }
    return sceneArt[stage];
  }
  function standFoe(im, x, y, X0, Y0, c, size) {   // x・y: 足もと（マス）
    if (!im.complete || !im.naturalWidth) return;
    var s = c * size;
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(X0 + x * c, Y0 + y * c, s * 0.36, s * 0.08, 0, 0, Math.PI * 2); g.fill();
    g.drawImage(im, X0 + x * c - s / 2, Y0 + y * c - s * 1.2, s, s * 1.2);
  }
  function drawScene(X0, Y0, c) {
    if (!W.scene || W.scene.done || (enc && enc.goal)) return;
    var st = ST.find(W.scene.stage), art = artOf(W.scene.stage);
    st.def.enemies.forEach(function (e, i) { standFoe(art[i], W.scene.x + e[1] + 0.5, W.scene.y + e[2] + 0.95, X0, Y0, c, 0.95); });
  }
  // 切り取りの敵: 穴から、盤面で立つマスへ跳ぶ（まとめでは、もう立っている。気づいて跳ねる）
  function drawCutFoes(X0, Y0, c) {
    if (enc.phase === 'watch' && !enc.goal) return;
    if (enc.phase === 'close' || enc.phase === 'back') { if (enc.result === 'clear' || !enc.goal) return; }
    var a = enc.t - enc.t0 + (enc.phase === 'burst' || enc.phase === 'watch' ? 0 : 9);
    enc.foes.map(function (im, i) { return { im: im, i: i, to: enc.at[i] }; }).sort(function (p, q) { return p.to[1] - q.to[1]; }).forEach(function (f) {
      var k = enc.goal || !enc.first ? 1 : Math.max(0, Math.min(1, (a - 0.12 - f.i * 0.13) / 0.45));
      if (k <= 0 || (enc.phase === 'watch' && !enc.goal)) return;
      var wake = enc.goal && enc.phase === 'burst' ? Math.abs(Math.sin(Math.min(1, Math.max(0, (a - 0.1 - f.i * 0.1) / 0.35)) * Math.PI)) * 0.4 : 0;
      var x = enc.x + (f.to[0] - enc.x) * k + 0.5, y = enc.y + (f.to[1] - enc.y) * k + 0.95;
      standFoe(f.im, x, y - (k < 1 ? Math.sin(k * Math.PI) * 1.1 : wake), X0, Y0, c, 0.35 + 0.6 * k);
    });
    if (enc.phase === 'burst') drawBang(X0, Y0, c, a);
  }
  // 四角の外を暗くして、中にマスの線を引く
  function drawCut(X0, Y0, c, vw, vh) {
    var r = enc.cut, k = enc.phase === 'burst' ? Math.max(0, Math.min(1, (enc.t - enc.t0 - 0.55) / 0.5)) * 0.35 : enc.phase === 'watch' ? 0 : enc.phase === 'back' ? enc.pull : 0.35 + 0.65 * enc.pull;
    if (k <= 0) return;
    var x = X0 + r.x * c, y = Y0 + r.y * c, w = r.w * c, h = r.h * c, far = vw + vh + 4000;
    g.save();
    g.fillStyle = 'rgba(33,26,23,' + k + ')';
    g.beginPath(); g.rect(x - far, y - far, w + far * 2, h + far * 2); g.rect(x, y, w, h); g.fill('evenodd');
    var l = Math.min(1, k * 2.5);
    g.strokeStyle = 'rgba(62,53,49,' + l + ')'; g.lineWidth = c * 0.04;
    g.beginPath();
    for (var i = 1; i < r.w; i++) { g.moveTo(x + i * c, y); g.lineTo(x + i * c, y + h); }
    for (var j = 1; j < r.h; j++) { g.moveTo(x, y + j * c); g.lineTo(x + w, y + j * c); }
    g.stroke();
    g.strokeStyle = 'rgba(255,226,160,' + l * (1 - 0.6 * enc.pull) + ')'; g.lineWidth = c * 0.07; g.strokeRect(x, y, w, h);
    g.restore();
  }
  // 魔法使いの「！」
  function drawBang(X0, Y0, c, a) {
    var me = AW.lead(W), p = me && rp[me.id];
    if (p && a > 0.2) { g.fillStyle = '#ffd23f'; g.font = 'bold ' + Math.round(c * 0.55) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillText('!', X0 + (p.x + 0.5) * c, Y0 + (p.y - 0.25 - 0.25 * Math.max(0, 1 - (a - 0.2) * 5)) * c); }
  }
  // 窓を閉じて、外の続きへ
  function finishEncounter() {
    battle.hidden = true; battle.innerHTML = ''; enc.frame = null;
    window.focus(); dropKeys();
    AW.settle(W, S, enc.result);
    if (enc.goal && enc.result === 'clear' && W.scene) W.scene.done = true;
    hold = {};
    enc.pull = 1; encGo('back');
  }
  // 飛び出す敵: 穴から放物線で、まわりへ
  function drawBurst(X0, Y0, c) {
    if (enc && enc.cut) { drawCutFoes(X0, Y0, c); return; }
    if (!enc || !enc.first || (enc.phase !== 'burst' && enc.phase !== 'pull')) return;
    var a = enc.t - enc.t0 + (enc.phase === 'pull' ? ENC_SEC.burst : 0), n = enc.foes.length;
    // 飛び出す先は、魔法使いと反対の側に横に並ぶ
    var lead = AW.lead(W), vx = lead ? enc.x - lead.x : 0, vy = lead ? enc.y - lead.y : -1;
    if (Math.abs(vx) >= Math.abs(vy)) { vx = vx < 0 ? -1 : 1; vy = 0; } else { vx = 0; vy = vy < 0 ? -1 : 1; }
    enc.foes.forEach(function (im, i) {
      var k = Math.max(0, Math.min(1, (a - 0.12 - i * 0.13) / 0.45));
      if (k <= 0 || !im.complete || !im.naturalWidth) return;
      var side = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2, land = k >= 1 ? Math.abs(Math.sin((ft + i * 0.2) * 9)) * 0.06 : 0;
      var fx0 = enc.x + 0.5 + (vx * 1.15 + (vy ? side : 0)) * k, fy0 = enc.y + 0.95 + (vy * 1.0 + (vx ? side * 0.85 : 0)) * k;
      var x = fx0, y = fy0 - Math.sin(k * Math.PI) * 1.3 - land, s = c * (0.35 + 0.65 * k);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(X0 + x * c, Y0 + fy0 * c, s * 0.36, s * 0.08, 0, 0, Math.PI * 2); g.fill();
      g.drawImage(im, X0 + x * c - s / 2, Y0 + y * c - s * 1.2, s, s * 1.2);
    });
    drawBang(X0, Y0, c, a);
  }
  // 穴が広がって、画面をのみこむ
  function drawSwallow(vw, vh, c) {
    if (enc.pull <= 0) return;
    var far = Math.hypot(Math.max(encAt.x, vw - encAt.x), Math.max(encAt.y, vh - encAt.y)), r = c * 0.5 + far * 1.35 * Math.pow(enc.pull, 2.2);
    var grd = g.createRadialGradient(encAt.x, encAt.y, r * 0.75, encAt.x, encAt.y, r);
    grd.addColorStop(0, '#0a0608'); grd.addColorStop(1, 'rgba(10,6,8,0)');
    g.fillStyle = grd; g.fillRect(0, 0, vw, vh);
    if (enc.pull >= 0.999) { g.fillStyle = '#0a0608'; g.fillRect(0, 0, vw, vh); }
  }

  // ---- ループ
  var lastT = performance.now(), logEl = document.getElementById('log');
  function frame(now) {
    var dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    var paused = (panelOpen && S.view.pauseInPanel) || W.done;
    if (!paused) {
      ft += dt;
      AW.update(W, S, dt, { dir: held.length ? held[held.length - 1] : tapDir, turnOnly: shiftOn, shoot: shootHeld || shootTap, swap: swapTap });
      tapDir = null; shootTap = false; swapTap = false;
      if (W.enter) goThrough();
      if (W.encounter && !enc) beginEncounter();
      if (enc) encStep(dt);
    }
    W.out.forEach(ingest); W.out = [];
    if (!enc || enc.phase !== 'battle') draw(paused ? 0 : dt);   // 遊んでいる間は、隠れている外を描かない
    if (S.view.log) { logEl.hidden = false; logEl.textContent = logs.slice(-10).join('\n'); } else logEl.hidden = true;
    if (pending) { var pr = pending; pending = null; follow(pr); }
    if (W.done && !W.finished && !W.advanced) { W.advanced = true; follow(AW.nextStep(W, S, course())); }
    if (W.finished && document.getElementById('end').hidden) {
      document.getElementById('end-kills').textContent = String(W.kills);
      var fd = AW.found(W, mapIds());
      document.getElementById('end-found').textContent = fd.n + ' / ' + fd.all;
      document.getElementById('end').hidden = false;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.ADV_DEBUG = { get W() { return W; }, get S() { return S; }, get enc() { return enc; }, restart: restart, again: again, course: course };
})();
