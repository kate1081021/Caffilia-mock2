/*
 * ui.js — 描画と入力（v2）
 * ルールの処理は全部 rules.js（Rules）に任せる。ここでは状態を差し替えて描き直すだけ。
 */
(function () {
  'use strict';

  var R = window.Rules;
  var B = window.BALANCE;
  // 途中の見せ方の数値（balance.js の fx.mid。オーナー 11/16）: 開発モードのパネルで動かした値を、このブラウザに覚えている（MID_KEY）。元の値は MID_DEF
  var MID_KEY = 'cafilia-mock-midfx';
  var MID_DEF = JSON.parse(JSON.stringify((B.fx && B.fx.mid) || {}));
  (function () {
    try {
      var o = JSON.parse(window.localStorage.getItem(MID_KEY) || 'null');
      if (o && B.fx && B.fx.mid) Object.keys(B.fx.mid).forEach(function (k) { if (typeof o[k] === typeof B.fx.mid[k]) B.fx.mid[k] = o[k]; });
    } catch (e) { /* 覚えていなければ balance.js の値 */ }
  })();

  // 【一斉】画面に出す文（texts.js）。文章パネルで書き換えられるので、使うたびに読む
  function TX() { return window.TEXTS || {}; }
  function ui(k, fallback) { var u = TX().ui || {}; return u[k] !== undefined && u[k] !== '' ? u[k] : (fallback || ''); }
  // プレイ集の文（texts.js の plays）。{0}・{1} に、あとの引数を入れる
  function pt(k) {
    var p = TX().plays || {}, s = p[k] !== undefined ? String(p[k]) : k;
    for (var i = 1; i < arguments.length; i++) s = s.split('{' + (i - 1) + '}').join(arguments[i]);
    return s;
  }
  function finName(n) { var f = TX().finishers || {}; return f[n] || n; }
  // 出来事の文。シナジーの名前は設定で変えた名前で出す（ルールが作る文は元の名前。オーナー 11/03）
  function evText(e) { var n = e && e.type === 'finisher' && e.name, f = n && finName(n); return f && f !== n ? String(e.text || '').split(n).join(f) : e.text; }
  function stageTexts(id) { var st = TX().stages || {}; return (id && st[id]) || null; }
  function stageName(p) { var t = p && stageTexts(p.id); return (t && t.name) || (p && (p.short || p.name)) || ''; }
  // 行の「ターンの形」の指定が今の形に合うか（both / simul / single）
  function modeOk(line) { var m = (line && line.mode) || 'both'; return m === 'both' || m === (simul() ? 'simul' : 'single'); }

  // 展示モード（mode.js。URL に印がないとき）: 遊ぶのに要るものだけを出す。隠すのは style.css、キーと進み方はここ
  // 開発モード（#dev）: 展示と同じ決まり・同じ見え方に、エディット・テストプレイ・自分のステージを足す。開くとエディットから
  //   どちらのモードも、ターンの形は一斉（③も「つながる」）、数値は balance.js の値のまま。
  //   調整パネル・ターンの形・魔法の出し方の切り替えなどは IMPROVE_v3 段1（オーナー 10/30）でアーカイブした（archive/開発モード_20261030/）
  var EXHIBIT = window.CAFILIA_MODE === 'exhibit';
  var EXHIBIT_STAGES = ['tut1', 'tut2', 'ex3'];   // 初めからあるチュートリアル①②③（コードに入っているもの。展示の並びの初めの形）。今あるチュートリアルは tutIds()（足す・消すで変わる）
  var EXHIBIT_NEXT_MS = 400;                      // クリアしてから右下の「次へ」を受け付けるまでの間（勢いの連打で飛ばさないように）
  // 外（アドベンチャー。adventure.html）の入口から来たとき（オーナー 12/04）: ?stage=tut:<id>（か all:<名前>）&back=adventure.html
  //   そのステージだけを遊び、クリアしたら右下の「次へ」で外へ戻る（back?result=clear）。左上の「⌂ 外へ戻る」でやめて戻る（back?result=leave）。
  //   戻り先は同じフォルダのページだけ（ほかのサイトへは飛ばない）
  var ADV = (function () {
    try {
      var q = new URLSearchParams(window.location.search || ''), st = q.get('stage'), back = q.get('back') || 'adventure.html';
      if (!/^[A-Za-z0-9_\-]+\.html$/.test(back)) back = 'adventure.html';
      return EXHIBIT && st ? { stage: st, back: back } : null;
    } catch (e) { return null; }
  })();
  // 外の仕掛けから突入したとき（オーナー 12/26）: 外のページの中の窓（iframe）で開く（&embed=1）。ページは移らず、始まり・終わりを外へ知らせる
  //   仕掛けのステージ（adv:<id>。adventure/stages.js）は、外と同じ姿・同じ色で出す（html.adv-in。style.css）
  var ADV_IN = ADV && window.ADV_STAGES ? window.ADV_STAGES.find(ADV.stage) : null;
  var ADV_EMBED = !!ADV && window.parent !== window && /[?&]embed=1\b/.test(window.location.search || '');
  if (ADV_IN) document.documentElement.classList.add('adv-in');
  // file:// では送り先の origin を書けないので '*'（中身は「始まった・クリア・やめた」だけ。受け手は、自分の窓から来たものだけを聞く）
  function advTell(what) {
    var m = { caffilia: 'adventure', what: what };
    if (what === 'ready' && ADV_IN) { var b = document.getElementById('board').getBoundingClientRect(); m.board = { x: b.left, y: b.top, w: b.width, h: b.height }; }   // 外が、切り取った四角をこの場所へ重ねる
    window.parent.postMessage(m, '*');
  }
  function advReturn(result) {
    if (ADV_EMBED) { if (!advReturn.done) { advReturn.done = true; advTell(result); } return; }
    window.location.href = ADV.back + '?result=' + result;
  }

  // 展示ステージ③（s.ex）: 画面の見せ方（ミッション）
  function exOf(st) { st = st || app.state; return (st && st.ex) || null; }
  // 予測は魔法が届く形だけ（balance.js の preview.shapeOnly。前は展示ステージ③だけ、10/29 からどのシナリオでも）
  function shapeOnly() { return !!(B.preview && B.preview.shapeOnly) && !app.editMode; }

  // 【一斉】ターンの形は一斉（構えて、ターンの終わりに一斉に発動）。rules.js の初期値は、テストのために「1人ずつ」
  function simul() { return B.turnMode === 'simul'; }
  B.turnMode = 'simul';

  var DIR_ARROW = { up: '↑', right: '→', down: '↓', left: '←' };
  var DIR_ROT = { up: 0, right: 90, down: 180, left: 270 };
  var ORDER_MARK = ['', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨'];   // 【一斉】発動の順番
  // 向きのキー: 矢印と WASD（展示も開発も。オーナー 10/31）。W はもう「待機」ではない
  var KEY_DIR = { ArrowUp: 'up', ArrowRight: 'right', ArrowDown: 'down', ArrowLeft: 'left', w: 'up', a: 'left', s: 'down', d: 'right', W: 'up', A: 'left', S: 'down', D: 'right' };
  var SHORT = { empty: '空き', forest: '森', mountain: '山', river: '川', fire: '炎', smallfire: '小炎', volcano: '火山', mud: '泥沼', puddle: '水たまり', mirage: '蜃気楼', ice: '氷', lava: '溶岩', whirlwind: 'つむじ風', tornado: '竜巻', breeze: '風', firewhirl: '火の渦', sakura: '桜', petals: '花びら', deadforest: '死の森', haunted: 'オバケヤシキ', hill: '丘', thicket: '草むら', gale: '強風', hillsakura: '丘の桜' };
  Object.keys(R.TILE_INFO).forEach(function (t) { if (!SHORT[t]) SHORT[t] = R.TILE_INFO[t].name; });
  // 設定（オーナー 11/03。game/settings.js・archive/仕様と調査/IMPROVE_設定.md）: 画面の主な色と、名前（自然・マップの字・魔法・シナジー）。
  //   開いたらすぐ、このブラウザの写しを当てる。共有の置き場所から読んだら、そちらを当てる（fetchShared）
  var CS = window.CafiliaSettings;
  var CC = window.CafiliaChars;   // キャラ（game/chars.js。オーナー 11/13。.claude/IMPROVE_キャラ.md）
  var SHORT0 = {};
  Object.keys(SHORT).forEach(function (t) { SHORT0[t] = SHORT[t]; });
  var curSettings = {};   // 今当たっている設定（盤面に立てる絵の高さに使う）
  function applySettings(s) {
    if (!CS) return;
    curSettings = CS.clean(s);
    CS.applyColors(document, s);
    CS.applyNames(R, TX(), s);
    var c = CS.clean(s);
    Object.keys(SHORT0).forEach(function (t) { SHORT[t] = (c.tiles[t] && c.tiles[t].name) || SHORT0[t]; });   // 盤面の「→森」など
  }
  applySettings(CS && CS.cacheGet());
  var STORE_KEY = 'cafilia-mock-v2-layouts';   // 前の保存（配置だけ。R.exportLayout の JSON）。段0で自分のステージに移した（元は消さずに残す）
  // エディットで作ったステージ（オーナー 10/30）。中身は stages_io.js（チュートリアルと同じ形の定義＋会話の窓の文）
  var SIO = window.StagesIO;
  var STAGE_KEY = 'cafilia-mock-stages-v1';       // 自分のステージ { 名前: { def, texts, exKeep, at } }。直すたびに自動で残す（IMPROVE_v3 段0）
  var TRASH_KEY = 'cafilia-mock-trash-v1';        // 自分のステージのゴミ箱 { 鍵: { name, rec, deletedAt } }（オーナー 11/03。IMPROVE_ステージ一覧 段3）
  var FILTER_KEY = 'cafilia-mock-home-filter';    // 開発の最初の画面で選んだ難易度の札（'' はすべて）
  var WIN_FILTER_KEY = 'cafilia-mock-home-win';   // 同じく、クリア方法の札
  var DRAFT_KEY = 'cafilia-mock-stage-draft';     // 前の作りかけ { cur, prev }。段0で自分のステージに移した（元は消さずに残す）
  var MIGRATED_KEY = 'cafilia-mock-stages-migrated';   // 前の作りかけ・前の保存を移したしるし { at, moved, failed }
  // プレイ集（オーナー 11/10）: 記録の形と流す順番は plays.js。チュートリアル・みんなのステージの記録は共有の置き場所、自分のステージの記録はこのブラウザ
  var P = window.Plays;
  var TUT_CACHE_KEY = 'cafilia-mock-tutorials-cache';   // チュートリアルの控え { tutorials: { id: { def, texts, at } }, at }。つながっているときに読んだものを写しておく（オーナー 11/12）
  var PLAYS_KEY = 'cafilia-mock-plays-v1';        // 自分のステージの記録 { id: 記録 }
  var PLAYS_OPT_KEY = 'cafilia-mock-plays-opt';   // プレイ集の流し方 { order, end, speed, sel: { stages, recs } }
  // 【育つ】つながると1枚の大きな絵になる自然（名前は見た目だけ）
  var BIG = {
    forest: { cls: 'woods', name: '大森林', mark: '🌲' },
    puddle: { cls: 'lake', name: '湖', mark: '〜' },
    ice: { cls: 'icefield', name: '氷原', mark: '❄' },
    deadforest: { cls: 'deadwoods', name: '死の森', mark: '🥀' }
  };

  // ---------------------------------------------------------------
  // アプリの状態
  // ---------------------------------------------------------------
  var app = {
    state: R.createState(),
    resetPoint: null,
    history: [],          // [{ state, logLen }]
    log: [],              // [{ text, type }]
    sel: null,            // 選んでいる味方の id
    plan: null,           // 選んでいる味方の向き { dir }（移動は押した時点で本当に動く。R.move）
    dirs: {},             // 味方ごとに選んだ向き { id: dir }。ほかの味方を選んでも捨てない（オーナー 10/30）。撃つ・構える・待機・ターンの終わりで消える
    info: null,           // 押したマス [x, y]。盤面の左上に、そのマスの情報を出す（オーナー 10/30）
    exNextGo: null,       // 展示: クリアしたあと、右下の「次へ」（か Enter）で次へ進む（IMPROVE_controls 5-2）
    busy: false,          // 演出を再生中
    playback: null,
    rec: [],              // プレイ集: このステージの頭から打った手（plays.js の形）。「1手戻す」で消える。クリアしたら「この攻略を保存する」（開発モード）
    recSaved: '',         // 今のクリアを保存した記録の名前（2回保存しないように）
    replay: null,         // プレイ集を流している途中（startReplay）。流している間は、遊ぶ操作は効かない
    editMode: false,
    editTool: 'pick',
    editPick: null,
    stroke: null,
    // エディットとテストプレイ（オーナー 10/30）
    draft: null,          // 作っているステージ { state（遊び始める前の盤面）, name, key（自分のステージに残している名前）, texts（会話の窓の文）, exKeep（外したボスの決まり）, playId }
    editHist: [],         // エディットの「1手戻す」の履歴。テストプレイの履歴とは分けて、エディットに戻ると続きから戻せる
    layout0: null,        // 今のシナリオの遊び始める前の盤面（テストプレイ中でないときに E を押すと、ここから作り始める）
    home: false,          // 開発モードの最初の画面（ステージの一覧）を出している（IMPROVE_v3 段2）
    homeView: 'list',     // 最初の画面のどれを出しているか（開発: list・lineup／展示: title・pick・thanks・clear）
    sharing: false,       // 共有している途中（段4）
    run: null,            // 展示モードで遊んでいる並び { kind: start（はじめから）か pick（選んで）, list, i }（IMPROVE_v3 段3）
    flash: {},
    hl: {},
    message: null,
    scenario: '',
    cache: {}
  };
  app.resetPoint = R.clone(app.state);

  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  ['board', 'boardWrap', 'fx', 'banner', 'hint', 'turnLabel', 'modeLabel',
    'btnGo', 'btnUndo', 'btnReset', 'btnEdit', 'side', 'playSide', 'playPanel', 'ctrlPanel', 'editPanel', 'roster', 'actPanel',
    'dirCenter', 'btnShoot', 'btnWait', 'enemyList', 'tilePalette', 'unitTools', 'unitList',
    'enemyStill', 'boardW', 'boardH', 'btnResize', 'btnClearTiles', 'saveName', 'saveDiff', 'stageSaveNote', 'btnShare', 'shareNote', 'btnHome', 'btnTitle', 'home', 'choice', 'choiceTitle', 'choiceButtons',
    'btnEditDone', 'btnTestPlay', 'winSelect', 'winTurns', 'winTurnsLabel', 'winNote', 'txGoal', 'txHintSimul', 'txHintSingle',
    'txTalkBefore', 'txTalkAfter', 'btnTalkBefore', 'btnTalkAfter', 'btnTalkForget', 'talkChars',
    'missionBar', 'missionTools', 'stageHint', 'cellInfo',
    'orderPanel', 'btnHowto', 'howto', 'howtoTitle', 'howtoList', 'howtoClose',
    'btnSavePlay', 'rpCard', 'rpBar', 'rpStop', 'rpSpeed', 'rpNow', 'btnMidTune', 'btnQuiet'].forEach(function (id) { el[id] = $(id); });

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function key(x, y) { return x + ',' + y; }

  // 同じ材料なら前の計算結果を使う
  function memo(name, parts, fn) {
    var c = app.cache[name];
    if (c && c.parts.length === parts.length && c.parts.every(function (p, i) { return p === parts[i]; })) return c.value;
    var v = fn();
    app.cache[name] = { parts: parts, value: v };
    return v;
  }

  // ---------------------------------------------------------------
  // 履歴・ログ・メッセージ
  // ---------------------------------------------------------------
  // エディット中は、作っているステージの名前・会話の文も一緒に覚える（読み込みや文の書き換えも1つ戻せる）
  function pushHistory() {
    app.history.push({ state: app.state, logLen: app.log.length, rec: app.rec.slice(), meta: app.editMode && app.draft ? draftMeta() : null });
    if (app.history.length > 500) app.history.shift();
  }
  // プレイ集: 打った手を書き留める（ルールの関数を呼んで、うまくいったときだけ）。流している間は書かない
  function recOp(op) { if (!app.replay && !app.editMode) { app.rec.push(op); app.recSaved = ''; } }
  function recClear() { app.rec = []; app.recSaved = ''; }
  function addLog(text, type) { app.log.push({ text: text, type: type || 'system' }); }

  // 戦闘を始める: 遊び始めの状態にそろえ、敵の移動と予告まで済ませる（ログにも出す）
  function begin(s) {
    var r = R.startBattle(s);
    r.events.forEach(function (e) { if (e.text) addLog(e.text, logType(e)); });
    return r.state;
  }

  function logType(e) {
    if (e.type === 'turnEnd' || e.type === 'turnStart') return 'turn';
    if (e.type === 'finisher' || e.type === 'death' || e.type === 'result' || e.type === 'damage') return e.type;
    var u = e.id ? R.findUnit(app.state, e.id) : null;
    if (u && u.side === 'enemy') return 'enemy';
    return 'event';
  }

  function say(text) {
    app.message = { text: text, until: Date.now() + 2500 };
    clearTimeout(say.timer);
    say.timer = setTimeout(renderHint, 2600);
    renderHint();
  }

  // ---------------------------------------------------------------
  // 演出
  // ---------------------------------------------------------------
  function cellCenter(x, y) {
    var c = cellEls[y * app.state.size + x];
    if (!c) return null;
    var w = el.boardWrap.getBoundingClientRect();
    var r = c.el.getBoundingClientRect();
    return { x: r.left - w.left + r.width / 2, y: r.top - w.top + r.height / 2 };
  }

  function popup(x, y, text, cls) {
    var p = cellCenter(x, y);
    if (!p) return;
    var d = document.createElement('div');
    d.className = 'popup ' + (cls || '');
    d.textContent = text;
    d.style.left = p.x + 'px';
    d.style.top = p.y + 'px';
    el.fx.appendChild(d);
    setTimeout(function () { d.remove(); }, 1200);
  }

  function showBanner(text, sub) {
    if (!app.editMode && quietOf().indexOf('finisher') >= 0) { el.banner.classList.remove('show'); return; }   // 決め手の名前を出さないステージ（あとで出すに戻しても、遅れて出ない）
    el.banner.innerHTML = (sub ? '<span class="banner-sub">' + esc(sub) + '</span>' : '') + '<span class="banner-main">' + esc(text) + '</span>';
    el.banner.classList.toggle('combo', !!sub);
    el.banner.classList.remove('show');
    void el.banner.offsetWidth;
    el.banner.classList.add('show');
  }
  // 【一斉】合体した味方の魔法の名前（「土・草・風」）
  function comboText(e) { return ui('combo', '合体！') + ' ' + (e.comboMagics || []).map(function (m) { return m ? R.magicName(m) : '？'; }).join('・'); }

  // 【新案】感電: つながった水の上で⚡が瞬く
  function fxSparks(cells) {
    cells.forEach(function (c, i) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      var d = document.createElement('div');
      d.className = 'zap';
      d.textContent = '⚡';
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      d.style.animationDelay = (i * 35) + 'ms';
      el.fx.appendChild(d);
      setTimeout(function () { d.remove(); }, 1200 + i * 35);
    });
  }

  // 【新案】桜吹雪: 火山から扇形のマスへ、花びらと火の粉が舞う
  function fxPetals(origin, cells, pink) {
    var o = cellCenter(origin[0], origin[1]);
    if (!o) return;
    cells.forEach(function (c, i) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      for (var k = 0; k < 3; k++) {
        var d = document.createElement('div');
        d.className = 'petal' + (!pink && (i + k) % 3 === 0 ? ' ember' : '');
        d.style.left = o.x + 'px';
        d.style.top = o.y + 'px';
        var jx = ((i * 7 + k * 13) % 21) - 10, jy = ((i * 11 + k * 5) % 21) - 10;
        d.style.setProperty('--dx', (p.x - o.x + jx) + 'px');
        d.style.setProperty('--dy', (p.y - o.y + jy) + 'px');
        d.style.setProperty('--rot', ((i * 47 + k * 83) % 360) + 'deg');
        d.style.animationDelay = (i * 45 + k * 70) + 'ms';
        el.fx.appendChild(d);
        (function (node, wait) { setTimeout(function () { node.remove(); }, wait); })(d, 1600 + i * 45 + k * 70);
      }
    });
  }

  // 【新案】渦: 中心のまわりで輪が回る
  function fxVortex(center) {
    var p = cellCenter(center[0], center[1]);
    var c = cellEls[0];
    if (!p || !c) return;
    var size = c.el.getBoundingClientRect().width * 3.2;
    var d = document.createElement('div');
    d.className = 'vortex';
    d.style.left = p.x + 'px';
    d.style.top = p.y + 'px';
    d.style.width = size + 'px';
    d.style.height = size + 'px';
    el.fx.appendChild(d);
    setTimeout(function () { d.remove(); }, 1300);
  }

  // 【新案】竜巻の決め手: 竜巻のまわりで大きな輪が回る
  function fxSpin(center, fiery, cellsWide, dark) {
    var c0 = cellEls[0];
    if (!c0) return;
    var a = cellCenter(Math.floor(center[0]), Math.floor(center[1]));
    var b = cellCenter(Math.ceil(center[0]), Math.ceil(center[1]));
    if (!a || !b) return;
    var size = c0.el.getBoundingClientRect().width * (cellsWide || 4.3);
    var d = document.createElement('div');
    d.className = 'vortex' + (fiery ? ' fiery' : '') + (dark ? ' dark' : '');
    d.style.left = (a.x + b.x) / 2 + 'px';
    d.style.top = (a.y + b.y) / 2 + 'px';
    d.style.width = size + 'px';
    d.style.height = size + 'px';
    el.fx.appendChild(d);
    setTimeout(function () { d.remove(); }, 1300);
  }

  // 【新案】噴火: 火が点いた山から、山脈とまわりへ溶岩の光が波のように走る
  function fxFunka(cells, wave) {
    cells.forEach(function (c, i) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      var d = document.createElement('div');
      d.className = 'blast';
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      d.style.animationDelay = ((wave && wave[i]) || 0) * 90 + 'ms';
      el.fx.appendChild(d);
      setTimeout(function () { d.remove(); }, 1400 + ((wave && wave[i]) || 0) * 90);
    });
  }

  // 【新案】凍結: 冷気が触れた所から、つながった水へ氷が波のように走る
  function fxFreeze(cells, wave) {
    cells.forEach(function (c, i) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      var d = document.createElement('div');
      d.className = 'frost';
      d.textContent = '❄';
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      d.style.animationDelay = ((wave && wave[i]) || 0) * 70 + 'ms';
      el.fx.appendChild(d);
      setTimeout(function () { d.remove(); }, 1300 + ((wave && wave[i]) || 0) * 70);
    });
  }

  // 【一斉】構えの発動: 当たったマスに「①火」の札を浮かべる（構えの印と同じ形。外れても、どこに当たったかが見える）
  function fxStance(e) {
    var label = (ORDER_MARK[e.order] || e.order) + R.magicName(e.magic);
    (e.cells || []).forEach(function (c, i) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      var d = document.createElement('div');
      d.className = 'cast-mark';
      d.textContent = label;
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      d.style.animationDelay = (i * 40) + 'ms';
      el.fx.appendChild(d);
      setTimeout(function () { d.remove(); }, 1500 + i * 40);
    });
  }

  // 【育つ】育つ瞬間: 元のマスから育つ先へ、順に盛り上がって見せる
  function fxGrow(g) {
    g.cells.forEach(function (c, i) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      var d = document.createElement('div');
      d.className = 'rise ' + ((g.tiles && g.tiles[i]) || g.tile);
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      d.style.animationDelay = (g.wave[i] || 0) * 80 + 'ms';
      el.fx.appendChild(d);
      setTimeout(function () { d.remove(); }, 1100 + (g.wave[i] || 0) * 80);
    });
  }

  // ミッションの名前: texts.js の stages.<id>.missions にあればそれ（文章パネルで書き換えた名前）、なければ条件の説明の文（text）
  function missionName(m) {
    var stx = stageTexts(app.state && app.state.stage);
    return (stx && stx.missions && stx.missions[m.id]) || m.text || m.id;
  }

  // 出来事をログに足し、演出を出す
  function showEvents(events, animate) {
    var hl = {}, flash = {}, finishers = [], combo = null;
    var exNow = !!exOf();
    events.forEach(function (e) {
      addLog((e.combo ? '【' + comboText(e) + '】' : '') + evText(e), logType(e));
      if (app.onEvent) app.onEvent(e);   // 文章（きっかけ: 決め手・敵の予告・展示③のヒントとミッションなど）
      // 展示ステージ③: 山に火で火山（2段目のシナジー）も、決め手と同じく名前を出す
      var synergy = e.type === 'finisher' || (exNow && e.type === 'kindle' && e.made === 'volcano');
      var sName = e.type === 'finisher' ? e.name : '火山';
      if (synergy && app.chain) { app.chain.push(finName(sName)); if (e.combo) app.chainCombo = comboText(e); }
      if (e.combo) combo = comboText(e);
      if (!animate) return;
      if (exNow && e.type === 'kindle' && e.made === 'volcano') { finishers.push('火山'); (e.cells || []).forEach(function (c) { flash[key(c[0], c[1])] = true; }); }
      if (e.type === 'cast' || e.type === 'fireSpread' || e.type === 'smallfireOut' || e.type === 'burnOut' || e.type === 'vortex' || e.type === 'tornado' || e.type === 'kindle') {
        (e.cells || []).forEach(function (c) { hl[key(c[0], c[1])] = true; });
      }
      if (e.type === 'move' || e.type === 'push') {
        if (e.to) hl[key(e.to[0], e.to[1])] = true;
      }
      if (e.type === 'finisher') {
        finishers.push(e.name);
        (e.cells || []).forEach(function (c) { flash[key(c[0], c[1])] = true; });
      }
    });
    if (!animate) return;
    app.hl = hl;
    if (finishers.length) {
      // 【一斉】発動の流れの中で続けて起きた決め手は、名前をつないで出す（「燃え広がり → オバケヤシキ！」）。合体なら上に「合体！ 土・草・風」
      if (app.chain) showBanner(app.chain.join(ui('chain', ' → ')) + '！', app.chainCombo || combo);
      else showBanner(finishers.map(finName).join('・') + '！');
      app.flash = flash;
      clearTimeout(showEvents.timer);
      showEvents.timer = setTimeout(function () { app.flash = {}; renderBoard(false); }, 950);
    }
    // ダメージ数字は描き直したあとの位置に出す
    setTimeout(function () {
      events.forEach(function (e) {
        if (e.type !== 'finisher') return;
        if (e.name === '感電') fxSparks(e.cells || []);
        if (e.name === '凍結') fxFreeze(e.cells || [], e.wave);
        if (e.name === '噴火') fxFunka(e.cells || [], e.wave);
        if ((e.name === 'センタクキ' || e.name === '火炎竜巻') && e.center) fxSpin(e.center, e.name === '火炎竜巻');
        if (e.name === '火の渦' && e.center) fxSpin(e.center, true, 2.4);
        if (e.name === 'オバケヤシキ' && e.center) fxSpin(e.center, false, 3.2, true);
        if (e.name === '桜吹雪' && e.origin && !exNow) fxPetals(e.origin, e.cells || [], e.pink);   // 展示ステージ③では舞わせない（オーナー 10/17。盤面に花びらが積もるだけ）
      });
      events.forEach(function (e) { if (e.type === 'vortex' && e.center) fxVortex(e.center); });
      events.forEach(function (e) { if (e.type === 'cast' && e.order) fxStance(e); });   // 【一斉】発動した構えが、どのマスに当たったか
      if (B.fx.grow) events.forEach(function (e) { (e.grows || []).forEach(fxGrow); });
      events.forEach(function (e) {
        if (e.type === 'damage' && e.cells && !e.midShown) {   // 途中の見せ方で、当たったマスに出したものは出さない
          var c = e.cells[0];
          popup(c[0], c[1], '-' + e.amount, (e.side === 'ally' ? 'ally ' : '') + (e.amount >= 4 ? 'big' : ''));
        }
      });
    }, 0);
  }

  // 途中の状態を1つずつ見せる
  //   charges（プレイ集を流すときだけ）: { 何番目の出来事: 決め手を起こす構えの発動 }。その出来事の前に「ため」を見せる
  function play(steps, finalState, done, charges) {
    app.busy = true;
    app.lastPlay = { prev: app.state, steps: steps, final: finalState };   // 途中の見せ方のパネル「もう一度見る」が使う
    app.playback = { steps: steps, i: 0, final: finalState, done: done, timer: null, charges: charges || null };
    // 途中の見せ方を見せる発動なら、右上に「スキップ」（展示のタッチで飛ばす。オーナー 11/19）
    midSkipBtn(!!midCfg().enabled && steps.some(function (st) { return st.events.some(function (e) { return e.trace && e.trace.length; }); }));
    nextStep();
  }
  // 「スキップ」ボタン（押すと、どのキーを押したときと同じく、発動の再生を最後まで飛ばす）
  var midSkipEl = null;
  function midSkipBtn(on) {
    if (!midSkipEl && !on) return;
    if (!midSkipEl) {
      midSkipEl = document.createElement('button');
      midSkipEl.type = 'button';
      midSkipEl.id = 'mid-skip';
      midSkipEl.addEventListener('click', function (e) { e.stopPropagation(); midSkipBtn(false); skipPlayback(); });
      document.body.appendChild(midSkipEl);
    }
    midSkipEl.textContent = ui('midSkip', 'スキップ');
    midSkipEl.hidden = !on;
  }
  function nextStep() {
    var pb = app.playback;
    if (!pb) return;
    if (pb.i >= pb.steps.length) { finishPlayback(); return; }
    var st = pb.steps[pb.i];
    if (pb.charges && pb.charges[pb.i] && !pb.charged) {   // プレイ集: 決め手を撃つ前の「ため」
      pb.charged = true;
      fxCharge(pb.charges[pb.i]);
      pb.timer = setTimeout(nextStep, rpMs('chargeMs'));
      return;
    }
    pb.charged = false;
    var ex = exOf(st.state);
    pb.i++;
    // 途中の見せ方: 魔法が触れた順に、発動前の盤面を1マスずつ変えて見せてから、結果の盤面へ（決め手の名前と光はそのあと）
    midPlay(app.state, st, function () {
      if (app.playback !== pb) return;
      app.state = st.state;
      showEvents(st.events, true);
      render(true);
      // 【一斉】構えの発動は1人ずつ間をあけて見せる
      var stance = st.events.some(function (e) { return e.type === 'cast' && e.order; });
      var wait = stance ? ((B.simul && B.simul.fireDelayMs) || 900) : B.stepDelayMs;
      if (st.events.every(function (e) { return e.type === 'stance'; })) wait = 120;   // 構えただけ（まだ何も起きない）は、すぐ次へ
      else if (st.events.every(function (e) { return e.type === 'move' || e.type === 'mud' || e.type === 'treasure'; })) wait = 300;   // 歩いただけは、すべり終えたら次へ
      // 展示ステージ③: シナジー（火山・決め手）が起きたら、少し間を取る
      if (ex && st.events.some(function (e) { return e.type === 'finisher' || (e.type === 'kindle' && e.made === 'volcano') || e.type === 'mission'; })) wait += B.stage3.synergyPauseMs;
      if (app.replay) wait = rpStepWait(st.events);   // プレイ集: 動きは速めに、決め手はしっかり間を取る（速さで割る）
      pb.timer = setTimeout(nextStep, wait);
    });
  }
  function finishPlayback() {
    var pb = app.playback;
    if (!pb) return;
    clearTimeout(pb.timer);
    midStop();
    midSkipBtn(false);
    app.playback = null;
    app.busy = false;
    app.state = pb.final;
    app.hl = {};
    app.chain = null; app.chainCombo = null;
    render(true);
    if (pb.done) pb.done();
    if (app.onPlaybackEnd) app.onPlaybackEnd();   // 会話（きっかけ: 初めて勝ったときのあとげき。talk.js）
    exAfterPlayback();
    exhibitAfterPlayback();
  }
  // 展示モード: ステージをクリアしたら、右下の「次へ」（か Enter）で次へ（IMPROVE_v3 段3・IMPROVE_controls 5-2）。
  //   あとげき（talk.js）が出ているときは、読み終えてから「次へ」を出す（app.afterDialog）。遊んでいる最中の会話の窓はなくした（オーナー 10/31）
  //   はじめから遊ぶ: 並びの次のステージへ。最後のあとは「ありがとう！」。選んで遊ぶ: 「クリア！」
  function exhibitAfterPlayback() {
    var st = app.state, run = app.run;
    if (!EXHIBIT || app.editMode || st.result !== 'win' || !run) return;
    clearTimeout(exhibitAfterPlayback.timer);
    var go = function () {
      if (app.state !== st || app.busy || app.editMode || app.run !== run) return;   // 待っている間に1手戻した・ほかを読んだ
      if (run.kind === 'adventure') advReturn('clear');   // 外から来た: クリアしたら外へ戻る
      else if (run.kind === 'start' && run.i + 1 < run.list.length) exhibitPlay('start', run.list, run.i + 1);
      else exhibitScreen(run.kind === 'start' ? 'thanks' : 'clear');
    };
    var wait = function () {
      exhibitAfterPlayback.timer = setTimeout(function () {
        if (app.state !== st || app.run !== run) return;
        app.exNextGo = go;
        renderGo();
        renderHint();
      }, EXHIBIT_NEXT_MS);
    };
    if (app.afterDialog) app.afterDialog(wait); else wait();
  }
  // 展示ステージ③: 決着のあと。味方が倒れたら少し見せてからステージの頭からやり直す
  function exAfterPlayback() {
    var ex = exOf(), st = app.state;
    if (!ex || app.editMode || app.replay || !st.result) return;
    if (st.result === 'lose') {
      clearTimeout(exAfterPlayback.timer);
      exAfterPlayback.timer = setTimeout(function () {
        if (app.state === st && !app.busy && !app.editMode) retry();
      }, B.stage3.retryDelayMs);
    }
  }
  function skipPlayback() {
    var pb = app.playback;
    if (!pb) return;
    clearTimeout(pb.timer);
    if (app.mid) { var ms = app.mid.step; midStop(); showEvents(ms.events, false); }   // 途中の見せ方の途中なら、その出来事のログだけ足して先へ
    while (pb.i < pb.steps.length) showEvents(pb.steps[pb.i++].events, false);
    finishPlayback();
  }

  // ---------------------------------------------------------------
  // 途中の見せ方（オーナー 11/16。試作）: 魔法の姿が進み、触れたマスがその場で変わるのを、触れた順に見せる。
  //   ルールの cast の出来事に付く trace（rules.js の moment）を順に再生する。盤面は発動前の盤面から始め、瞬間ごとにそのマスだけ描き直す。
  //   ダメージの数字は、当たったマスで、そのマスが変わるのに合わせて出す（damage の出来事の at・when）。決め手の名前と光は、変わり終わってから（nextStep の showEvents）。
  //   敵の魔法も同じ道を通る（法則に例外はない）。数値は balance.js の fx.mid（開発モードの「途中の見せ方」パネル）。キーで飛ばすと途中でやめる（midStop）
  // ---------------------------------------------------------------
  function midCfg() { return (B.fx && B.fx.mid) || {}; }
  function midMs(k) { var rp = app.replay; return Math.round((midCfg()[k] || 0) / ((rp && rp.speed) || 1)); }   // プレイ集の速さで割る
  var DIR_VEC = { up: [0, -1], right: [1, 0], down: [0, 1], left: [-1, 0] };
  function cellW() { var c = cellEls[0]; return c ? c.el.getBoundingClientRect().width : 0; }
  // マスの真ん中。盤の外のマス（術者が盤のふちにいて、その外から風が吹き始める など）は、となりのマスから延ばす
  function cellPos(x, y) {
    var st = app.state, n = st.size, rows = R.rowsOf(st);
    var cx = Math.max(0, Math.min(n - 1, x)), cy = Math.max(0, Math.min(rows - 1, y));
    var p = cellCenter(cx, cy);
    if (!p || (cx === x && cy === y)) return p;
    var w = cellW() + 3;
    var ax = cx + (cx < n - 1 ? 1 : -1), ay = cy + (cy < rows - 1 ? 1 : -1);
    var px = n > 1 ? cellCenter(ax, cy) : null, py = rows > 1 ? cellCenter(cx, ay) : null;
    var ex = px ? { x: (px.x - p.x) * (ax - cx), y: (px.y - p.y) * (ax - cx) } : { x: w, y: 0 };
    var ey = py ? { x: (py.x - p.x) * (ay - cy), y: (py.y - p.y) * (ay - cy) } : { x: 0, y: w };
    return { x: p.x + ex.x * (x - cx) + ey.x * (y - cy), y: p.y + ex.y * (x - cx) + ey.y * (y - cy) };
  }
  // 魔法の姿（風の筋・炎の玉・水の玉 など。style.css の .mid-body）。姿の見分け（m.body。なければ m.by）ごとに1つ。
  //   なければ、触れるマスの手前（進んできた側）に出す。here: そのマスに出す
  function bodyKey(m) { return m.body || m.by; }
  function midBody(mid, m, at, here) {
    var bk = bodyKey(m), b = mid.bodies[bk];
    if (b) return b;
    var v = here ? [0, 0] : (DIR_VEC[m.dir] || [0, 0]);
    var p = cellPos(at[0] - v[0], at[1] - v[1]);
    var d = document.createElement('div');
    d.className = 'mid-body b-' + m.by;
    d.innerHTML = '<span class="mb"></span>';
    d.style.setProperty('--cw', cellW() + 'px');
    d.style.setProperty('--rot', (DIR_ROT[m.dir] || 0) + 'deg');
    if (p) { d.style.left = p.x + 'px'; d.style.top = p.y + 'px'; }
    el.fx.appendChild(d);
    void d.offsetWidth;
    d.classList.add('on');
    mid.els.push(d);
    return (mid.bodies[bk] = { el: d });
  }
  function midGlide(b, at, ms) {
    var p = cellPos(at[0], at[1]);
    if (!p) return;
    b.el.style.transitionDuration = ms + 'ms, ' + ms + 'ms, .18s';
    b.el.style.left = p.x + 'px'; b.el.style.top = p.y + 'px';
  }
  function midFadeEl(d, ms) { setTimeout(function () { d.classList.add('off'); }, Math.max(0, ms - 180)); }
  function midDrop(mid, bk, ms) { var b = mid.bodies[bk]; if (!b) return; delete mid.bodies[bk]; midFadeEl(b.el, ms); }
  // 魔法の姿を触れるマスへ進める（かかる時間を返す）。f: 連鎖が速くなった所で、進む時間にかける倍率（game/midtime.js）
  function midMove(mid, m, f) {
    var ms = Math.round(midMs('moveMs') * (f === undefined ? 1 : f)), at = m.at || [m.cells[0].x, m.cells[0].y];
    if (m.what === 'burst') return 40;   // 吹き上がりは、その場で（姿は進まない）
    // cast: 形のマスすべてに、術者の側から同時に現れる（1マスの形なら、その姿がそのまま先へ進める）
    // scatter: 扇の1段のマスすべてに、ひとつ手前から花びら（火の粉）が舞いこむ。舞い終えたら消える
    if (m.what === 'cast' || m.what === 'scatter') {
      m.cells.forEach(function (c) {
        var b = midBody({ bodies: {}, els: mid.els }, m, [c.x, c.y]);
        if (m.what === 'cast' && m.cells.length === 1) mid.bodies[bodyKey(m)] = b; else mid.loose.push(b);
        midGlide(b, [c.x, c.y], ms);
      });
      return ms;
    }
    var b = midBody(mid, m, at, m.what === 'swell');
    midGlide(b, at, ms);
    return m.what === 'swell' ? 40 : ms;
  }
  // 触れたマスで起きること（変わる・ふくらむ・ほどける・止まる・火山になる）。かかる時間を返す
  function midTouch(mid, m) {
    var bk = bodyKey(m), b = mid.bodies[bk], ms;
    var changed = m.cells.filter(function (c) { return c.to !== c.from; });
    var stamp = function (cls, t) { if (!b) return; b.el.style.setProperty('--ms', t + 'ms'); b.el.classList.remove('swell', 'fan', 'stop'); void b.el.offsetWidth; b.el.classList.add(cls); };
    if (m.what === 'kindle') {   // つながった全体が一度に（wave で少しずつずらして）。雷は自然が変わらなくても走ったマスが光る
      ms = midMs('kindleMs');
      var zap = m.by === 'thunder', sp = KINDLE_SPARK[m.by] || null;
      m.cells.forEach(function (c, i) { if (c.to !== c.from || zap) midBurst(c, ms, ((m.wave && m.wave[i]) || 0) * 50, sp, m.by); });
      midDrop(mid, bk, Math.round(ms * 0.6));
      return ms;
    }
    if (m.what === 'burst') {   // つながった火山（桜）がまるごと吹き上がり、山（丘）に戻る。花びら（火の粉）が噴き上がる
      ms = midMs('burstMs');
      changed.forEach(function (c) { midBurst(c, ms, 0, m.by === 'petals' ? '🌸' : '✦'); });
      return ms;
    }
    ms = m.what === 'swell' ? midMs('swellMs') : changed.length ? midMs('changeMs') : midMs('touchMs');
    changed.forEach(function (c) { midBurst(c, ms, 0); });   // 止まった所（炎を消して止まる・足元が変わる など）も変わる
    if (m.what === 'swell') stamp('swell', ms);
    else if (m.what === 'fan' || m.what === 'stop') { stamp(m.what, ms); midDrop(mid, bk, ms); }
    else if (m.what === 'cast' || m.what === 'scatter') { mid.loose.forEach(function (lb) { midFadeEl(lb.el, ms); }); mid.loose = []; }
    return ms;
  }
  // 一度に変わる（kindle）ときに立ちのぼるもの。なければ変わった先で決める（炎・火山）
  var KINDLE_SPARK = { thunder: '⚡', ice: '❄', senpu: '🌀' };
  // 変わる瞬間の光（変わった先の自然の色）。炎・火山になったマスは火の粉。spark: 立ちのぼるものを決める（吹き上がる火山の花びら など）。by: 何が触れたか（雷は黄色く光る）
  function midBurst(c, ms, delay, spark, by) {
    var p = cellCenter(c.x, c.y);
    if (!p) return;
    var d = document.createElement('div');
    d.className = 'mid-burst to-' + c.to + ' from-' + c.from + (by ? ' by-' + by : '');
    d.style.left = p.x + 'px'; d.style.top = p.y + 'px';
    d.style.setProperty('--cw', cellW() + 'px');
    d.style.setProperty('--ms', ms + 'ms');
    d.style.animationDelay = delay + 'ms';
    if (!spark && (c.to === 'fire' || c.to === 'volcano' || c.to === 'firewhirl')) spark = c.to === 'volcano' ? '✦' : '🔥';
    if (spark) for (var k = 0; k < 3; k++) {
      var sp = document.createElement('span');
      sp.className = 'mid-spark';
      sp.textContent = spark;
      sp.style.setProperty('--dx', ((k - 1) * 30) + '%');
      sp.style.animationDelay = (delay + k * 70) + 'ms';
      d.appendChild(sp);
    }
    el.fx.appendChild(d);
    if (app.mid) app.mid.els.push(d);   // 飛ばしたら光も消す
    setTimeout(function () { d.remove(); }, ms + delay + 300);
  }
  // 1つの途中の状態（step）の中の cast を、発動前の盤面（prev）から順に見せる。終わったら done（見せるものがなければすぐ）
  function midPlay(prev, st, done) {
    var cfg = midCfg(), casts = [], ci = -1, dmg = {}, fi = 0;
    st.events.forEach(function (e) {
      if (e.type === 'cast') { ci++; if (e.trace && e.trace.length) casts.push({ e: e, ci: ci }); }
      else if (e.type === 'fireSpread' && cfg.turnEnd && e.trace && e.trace.length) casts.push({ e: e, ci: 'f' + (fi++) });   // ターン終了の燃え移り（段3。fx.mid.turnEnd）
      else if (e.type === 'damage' && e.when !== undefined && e.at) (dmg[ci + ':' + e.when] = dmg[ci + ':' + e.when] || []).push(e);   // その魔法の、その瞬間に出すダメージ
    });
    if (!cfg.enabled || !casts.length || !cellEls.length || app.editMode) { done(); return; }
    // 再生の単位: ふつうは瞬間1つ。同じ拍（beat）の瞬間が続いたら、ひとまとめにしていっしょに再生する（頂上から4方向へ同時に流れ下る川 など）
    var groups = [];
    casts.forEach(function (c) {
      c.e.trace.forEach(function (m, i) {
        var q = { m: m, key: c.ci + ':' + i, last: i === c.e.trace.length - 1 }, g = groups[groups.length - 1];
        if (m.beat && g && g.ci === c.ci && g.beat === m.beat) g.items.push(q);
        else groups.push({ ci: c.ci, beat: m.beat || 0, items: [q] });
      });
    });
    // それぞれの長さ（連鎖は2つ目から重ねて速く。game/midtime.js）
    var pace = window.MidTime ? window.MidTime.plan(groups.map(function (g) { return { ci: g.ci, items: g.items.map(function (q) { return q.m; }) }; }), cfg) : groups.map(function () { return { f: 1, last: true }; });
    var disp = R.clone(prev);
    app.state = disp;
    app.hl = {};
    renderBoard(false);
    var mid = app.mid = { timers: [], els: [], bodies: {}, loose: [], step: st };
    var later = function (fn, ms) { mid.timers.push(setTimeout(fn, ms)); };
    var k = 0;
    var next = function () {
      if (mid !== app.mid) return;
      if (k >= groups.length) { later(function () { if (mid !== app.mid) return; midStop(); done(); }, midMs('afterMs')); return; }
      var p = pace[k], g = groups[k++];
      var t = Math.max.apply(null, g.items.map(function (q) { return midMove(mid, q.m, p.f); }));
      later(function () {
        if (mid !== app.mid) return;
        var any = false;
        g.items.forEach(function (q) { q.m.cells.forEach(function (c) { if (c.to !== c.from) { R.setTile(disp, c.x, c.y, c.to); any = true; } }); });
        if (any) renderBoard(false);
        var ms = Math.max.apply(null, g.items.map(function (q) { return midTouch(mid, q.m); }));
        g.items.forEach(function (q) {
          (dmg[q.key] || []).forEach(function (e) { e.midShown = true; popup(e.at[0], e.at[1], '-' + e.amount, (e.side === 'ally' ? 'ally ' : '') + (e.amount >= 4 ? 'big' : '')); });
        });
        if (g.items.some(function (q) { return q.last; })) Object.keys(mid.bodies).forEach(function (bk) { midDrop(mid, bk, ms + 200); });   // この魔法の姿は、触れ終わったら消える
        later(next, p.last ? ms : Math.round(ms * p.f));   // 変わる様子は ms のまま。次へ移るのを早めて重ねる（魔法の最後は変わり終わるまで待つ）
      }, t);
    };
    next();
  }
  function midStop() {
    var mid = app.mid;
    if (!mid) return;
    app.mid = null;
    mid.timers.forEach(clearTimeout);
    mid.els.forEach(function (d) { d.remove(); });
  }
  // 数値を動かすパネル（開発モード。オーナー 11/16「調整パネルで変えられるように」）。動かすとすぐ効き、このブラウザに覚える（MID_KEY）
  var MID_ROWS = [
    { k: 'moveMs', name: '1マス進む', note: '魔法の姿が1マス進む時間（ミリ秒）', max: 1500 },
    { k: 'touchMs', name: '触れる', note: '変わらないマスで止まる時間', max: 1500 },
    { k: 'changeMs', name: '変わる', note: 'マスが変わる瞬間（燃え上がる など）', max: 2500 },
    { k: 'swellMs', name: 'ふくらむ', note: '風にあおられて炎がふくらむ', max: 2500 },
    { k: 'kindleMs', name: '火山になる', note: '山脈が火山になる', max: 2500 },
    { k: 'burstMs', name: '吹き上がる', note: '桜吹雪で火山がまるごと吹き上がる', max: 2500 },
    { k: 'afterMs', name: '名前まで', note: '変わり終わってから決め手の名前まで', max: 2000 },
    { k: 'chainLead', name: '今の速さで見せる数', note: '最初にマスが変わってから、いくつ目まで今の速さか（そのあとは重ねて速く）', max: 10, step: 1 },
    { k: 'chainRate', name: '速くなり方（％）', note: '次のマスへ移るまでの間を、1つごとに何％にするか。100 で縮めない', max: 100, step: 5 },
    { k: 'chainCapMs', name: '連鎖の上限', note: '最初に変わり始めてから最後のマスが変わり始めるまで（0 で上限なし）', max: 6000, step: 50 }
  ];
  var midTuneEl = null;
  function midTuneSave() { try { window.localStorage.setItem(MID_KEY, JSON.stringify(midCfg())); } catch (e) { /* 覚えられなくても、このページの間は効く */ } }
  function midTune() {
    if (!midTuneEl) { midTuneEl = document.createElement('div'); midTuneEl.id = 'mid-tune'; document.body.appendChild(midTuneEl); }
    var c = midCfg();
    midTuneEl.innerHTML = '<div class="tt-head"><b>途中の見せ方</b><small>動かすとすぐ効く（このブラウザに覚える）</small></div>' +
      '<label class="tt-row"><span>途中を見せる<small>切ると今までどおり（結果の形を一度に）</small></span><input type="checkbox" data-mt="enabled"' + (c.enabled ? ' checked' : '') + '></label>' +
      '<label class="tt-row"><span>燃え移りも<small>ターン終了の燃え移りも、火が移るところを見せる</small></span><input type="checkbox" data-mt="turnEnd"' + (c.turnEnd ? ' checked' : '') + '></label>' +
      MID_ROWS.map(function (r) {
        return '<label class="tt-row"><span>' + esc(r.name) + '<small>' + esc(r.note) + '</small></span>' +
          '<input type="range" min="0" max="' + r.max + '" step="' + (r.step || 10) + '" data-mt="' + r.k + '" value="' + c[r.k] + '">' +
          '<input type="number" min="0" max="' + r.max + '" step="' + (r.step || 10) + '" data-mt="' + r.k + '" value="' + c[r.k] + '"></label>';
      }).join('') +
      '<div class="tt-btns"><button type="button" data-mt-again="1" title="最後の発動を、同じ盤面でもう一度見る（発動の直後だけ）">もう一度見る</button><button type="button" data-mt-reset="1">元の値に戻す</button><button type="button" class="primary" data-mt-close="1">閉じる</button></div>';
    midTuneEl.hidden = false;
  }
  function midTuneSet(k, v) {
    var c = midCfg();
    if (k === 'enabled' || k === 'turnEnd') c[k] = !!v;   // 入/切
    else { v = Math.round(Number(v)); if (!(v >= 0)) return; c[k] = v; }
    midTuneSave();
    if (midTuneEl) Array.prototype.forEach.call(midTuneEl.querySelectorAll('[data-mt="' + k + '"]'), function (n) { if (n.type === 'checkbox') n.checked = !!c[k]; else if (Number(n.value) !== c[k]) n.value = c[k]; });
  }
  // 最後の発動を、同じ盤面でもう一度見る（発動の直後だけ。そのあと何かすると見られない）
  function midAgain() {
    var lp = app.lastPlay;
    if (!lp || app.busy || app.editMode || app.replay || app.state !== lp.final) { say('もう一度見られるのは、最後の発動の直後だけです'); return; }
    app.state = lp.prev;
    app.sel = null; app.plan = null;
    render();
    play(lp.steps, lp.final, function () {});
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!midTuneEl || midTuneEl.hidden || !midTuneEl.contains(t) || !t.hasAttribute('data-mt')) return;
    midTuneSet(t.getAttribute('data-mt'), t.type === 'checkbox' ? t.checked : t.value);
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#mid-tune button');
    if (!b) return;
    if (b.hasAttribute('data-mt-close')) midTuneEl.hidden = true;
    else if (b.hasAttribute('data-mt-again')) midAgain();
    else if (b.hasAttribute('data-mt-reset')) Object.keys(MID_DEF).forEach(function (k) { midTuneSet(k, MID_DEF[k]); });
  });
  if (el.btnMidTune) el.btnMidTune.addEventListener('click', function () { midTune(); el.btnMidTune.blur(); });

  // 開発モードの「文字」（オーナー 11/28）: このステージで画面に出さない文字（QUIET）を、遊びながら1つずつ入/切する。
  //   遊んでいる盤面と、作っているステージ（テストプレイなら app.draft）の両方に入れるので、エディットに戻っても・保存しても残る
  var quietEl = null;
  function quietPanel() {
    if (!quietEl) { quietEl = document.createElement('div'); quietEl.id = 'quiet-tune'; quietEl.className = 'tune-pop'; document.body.appendChild(quietEl); }
    var q = quietOf();
    quietEl.innerHTML = '<div class="tt-head"><b>出さない文字</b><small>このステージだけ。遊ぶ画面で隠す（エディットでは全部出る）</small></div>' +
      QUIET.map(function (p) { return '<label class="tt-row"><span>' + esc(p[1]) + '</span><input type="checkbox" data-q="' + p[0] + '"' + (q.indexOf(p[0]) >= 0 ? ' checked' : '') + '></label>'; }).join('') +
      '<div class="tt-btns"><button type="button" data-q-all="1">ぜんぶ隠す</button><button type="button" data-q-none="1">ぜんぶ出す</button><button type="button" class="primary" data-q-close="1">閉じる</button></div>';
    quietEl.hidden = false;
  }
  function setQuiet(list) {
    var put = function (s) { if (!s) return; if (list.length) s.quiet = list.slice(); else delete s.quiet; };
    app.state = R.clone(app.state); put(app.state);
    if (app.draft && app.draft.state && (app.editMode || testing())) { put(app.draft.state); if (!app.editMode) keepDraft(); }
    render();
    if (quietEl && !quietEl.hidden) quietPanel();
  }
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!quietEl || !quietEl.contains(t) || !t.hasAttribute('data-q')) return;
    var k = t.getAttribute('data-q'), q = quietOf().filter(function (x) { return x !== k; });
    if (t.checked) q.push(k);
    setQuiet(QUIET.map(function (p) { return p[0]; }).filter(function (x) { return q.indexOf(x) >= 0; }));
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#quiet-tune button');
    if (!b) return;
    if (b.hasAttribute('data-q-close')) quietEl.hidden = true;
    else if (b.hasAttribute('data-q-all')) setQuiet(QUIET.map(function (p) { return p[0]; }));
    else if (b.hasAttribute('data-q-none')) setQuiet([]);
  });
  if (el.btnQuiet) el.btnQuiet.addEventListener('click', function () { if (quietEl && !quietEl.hidden) quietEl.hidden = true; else quietPanel(); el.btnQuiet.blur(); });

  // ---------------------------------------------------------------
  // 選択と行動
  // ---------------------------------------------------------------
  function selUnit() {
    if (!app.sel) return null;
    var u = R.findUnit(app.state, app.sel);
    return u && (!u.acted || simul()) ? u : null;   // 【一斉】構えた・待機した味方も、発動まではいつでも選べる（オーナー 11/03）。1人ずつでは行動した味方は選べない
  }
  function canControl() { return !app.busy && !app.editMode && !app.replay && !app.talking && !app.state.result; }   // talking: 会話（まえげき・あとげき）が出ている間

  // 移動（オーナー 10/30）: 緑のマスを押した時点で本当に動く（R.move）。撃つ・構える・待機までは、元の位置から数えて動き直せる
  //   （元の位置を押すと取り消し）。ほかを押して選ぶのをやめても、動いた所に立ったまま。
  //   向きは味方ごとに覚えておく（app.dirs。ほかの味方を選んでも捨てない）。撃つ・構える・待機・ターンの終わりで消える
  function reachOf(u) { return R.reachableCells(app.state, u.id); }
  function clearPlans() { app.dirs = {}; app.plan = null; }

  // 遊ぶ側の最初は、誰も選んでいない（オーナー 10/30）。味方は押して（か 1〜3 キーで）選ぶ
  //   構える味方（指示できない仲間）は選べない。押しても選ぶのをやめるだけ（IMPROVE_controls 2章）。
  //   【一斉】構えた・待機した味方も選べる（発動までは何度でも動き直し・向き・構え ⇄ 待機を直せる。オーナー 11/03）
  function select(id) {
    var u = R.findUnit(app.state, id);
    if (!u || u.side !== 'ally' || u.npc || (u.acted && !simul())) { deselect(); return; }
    app.sel = id;
    app.plan = { dir: app.dirs[id] || u.facing };
    render();
  }
  function deselect() { app.sel = null; app.plan = null; render(); }

  function setDir(d) {
    var u = selUnit();
    if (!u || !canControl()) return;
    app.plan.dir = d;
    app.dirs[app.sel] = d;
    // 【一斉】構え・待機している味方は、十字を押したらその場で向きが変わる（「構える」を押し直さなくていい。オーナー 11/03）
    if (simul() && u.acted && u.facing !== d) {
      var res = R.act(app.state, u.id, { dir: d, shoot: !!u.stance });
      if (res.ok) { pushHistory(); app.state = res.state; recOp(['act', u.id, d, u.stance ? 1 : 0]); }
    }
    render();
  }

  // 選んでいる味方を (x, y) へ動かす（本当に動く。元の位置なら移動の取り消し）
  function doMove(x, y) {
    var u = selUnit();
    if (!u || !canControl()) return;
    var res = R.move(app.state, u.id, [x, y]);
    if (!res.ok) { say(res.error); return; }
    pushHistory();
    recOp(['move', u.id, x, y]);
    play(res.steps, res.state, function () {
      if (app.state.result) { app.sel = null; app.plan = null; render(); }   // 奪取: 宝を持って帰り口に着いた
    });
  }
  function cancelMove() {
    var u = selUnit();
    if (u && u.moved) doMove(u.moved.from[0], u.moved.from[1]);
  }

  function doAct(shoot) {
    var u = selUnit();
    if (!u || !canControl()) return;
    var res = R.act(app.state, u.id, { dir: app.plan.dir, shoot: shoot });
    if (!res.ok) { say(res.error); return; }
    pushHistory();
    recOp(['act', u.id, app.plan.dir, shoot === false ? 0 : 1]);
    var id = u.id;
    app.sel = null; app.plan = null;
    delete app.dirs[id];
    if (app.onAct) app.onAct(u, shoot !== false);   // 文章（きっかけ: 構えたとき）
    play(res.steps, res.state, function () {
      if (simul() || app.state.result) return;   // 【一斉】全員構えても、発動は右下のボタン（か Enter）で
      if (R.allAlliesActed(app.state) && !R.sealReady(app.state)) {   // ステージ②: ふさぎきったら、ターン終了は回さずに「クリアする」を待つ
        addLog(R.controllableOf(app.state).length === 3 ? '3人とも行動したので、ターン終了' : '全員行動したので、ターン終了', 'system');
        runEndTurn();
      }
    });
  }

  // 誰も選んでいないときの Enter（おまけのキー）: 右下のボタンを押したのと同じ。味方を選んでいる間は進めない（Enter は「魔法」）
  function advance() {
    if (selUnit()) return false;
    return goPress();
  }

  // ターン終了（1人ずつ）・発動（一斉）。発動の前の文章があれば、読み終えてから
  function runEndTurn() {
    if (app.fireWaiting) return;   // 発動の前の文を読んでいる間に、もう一度押しても重ねて発動しない
    var s0 = app.state;
    app.fireWaiting = true;
    var go = function () {
      app.fireWaiting = false;
      if (app.state !== s0) return;   // 読んでいる間に盤面が変わった（1手戻す・読み直し）なら発動しない
      var t = R.endTurn(app.state);
      if (!t.ok) { say(t.error); return; }
      recOp(['fire']);
      clearPlans();   // ターンが終わったら、撃たなかった味方の予定も消える
      if (simul()) { app.chain = []; app.chainCombo = null; }
      play(t.steps, t.state, function () {});   // ターンが変わっても、誰も選ばない（オーナー 10/30）
    };
    if (app.onBeforeFire) app.onBeforeFire(go); else go();
  }

  // ステージ②: 村への道をふさぎきったら、右下の「クリアする」（か Enter）でクリア
  function doSealWin() {
    if (!canControl() || !R.sealReady(app.state)) return;
    var r = R.claimSeal(app.state);
    if (!r.ok) { say(r.error); return; }
    pushHistory();
    recOp(['seal']);
    app.sel = null; clearPlans();
    play(r.steps, r.state, function () { render(); });
  }

  function doEndTurn() {
    if (app.busy || app.editMode || app.fireWaiting) return;
    if (app.state.result) { say('勝負はついています。「1手戻す」か「リセット」で続けられます'); return; }
    // 【一斉】発動は、動かせる味方が全員構え終えて（か待機して）から
    if (simul() && !R.allAlliesActed(app.state) && R.controllableOf(app.state).length) { say(ui('notReady', 'まだ構えていない味方がいます（「魔法」か「待機」）')); return; }
    pushHistory();
    app.sel = null; app.plan = null;
    runEndTurn();
  }

  // 【一斉】発動の順番を並べ替える（ドラッグ。オーナー 11/15「上下のボタンをやめて、ドラッグで変えられるように」）。
  //   to: 構えている味方（構える味方を除く）の中で、何番目（0から）へ。1つずつとなりと入れ替えて、そこへ差しこむ（1手で戻せる）
  function reorderTo(id, to) {
    if (!canControl() || !simul()) return;
    var mine = R.stanceList(app.state).filter(function (a) { return !a.npc; }).map(function (a) { return a.id; });
    var from = mine.indexOf(id);
    if (from < 0 || to < 0 || to >= mine.length || to === from) { render(); return; }
    var step = to > from ? 1 : -1, s = app.state, evs = [], ops = [];
    for (var k = from; k !== to; k += step) {
      var res = R.reorderStance(s, id, step);
      if (!res.ok) { say(res.error); render(); return; }
      s = res.state; ops.push(['order', id, step]);
      evs = res.events;   // 記録には最後の位置だけ書く
    }
    pushHistory();
    app.state = s;
    ops.forEach(recOp);
    evs.forEach(function (e) { addLog(e.text, 'event'); });
    render();
  }

  function undo() {
    if (app.busy) skipPlayback();
    var h = app.history.pop();
    if (!h) { say('これ以上戻せません'); return; }
    app.state = h.state;
    if (app.editMode) { if (h.meta) setDraftMeta(h.meta); }   // エディット: ログは消さない（あいだのテストプレイのログが残る）
    else app.log.length = h.logLen;
    if (!app.editMode && h.rec) { app.rec = h.rec.slice(); app.recSaved = ''; }   // プレイ集: 戻した手は記録から消す（リセット・読み込みの前にも戻る）
    var keep = app.sel;   // 動かしたのを戻したときは、その味方を選んだまま
    app.sel = null; app.plan = null; app.exNextGo = null;
    if (keep && selectable(keep)) select(keep);
    if (!app.editMode) app.editPick = null;   // エディット: 選んでいた駒は、戻したあともいれば選んだまま
    render();
  }
  function selectable(id) {
    var u = R.findUnit(app.state, id);
    return !app.editMode && !!u && u.side === 'ally' && !u.npc && !u.acted;
  }

  function setState(s, logText) {
    pushHistory();
    app.state = s;
    app.sel = null; clearPlans(); app.editPick = null; app.exNextGo = null; app.info = null;
    if (logText) addLog(logText, 'system');
    render();
  }

  function reset() {
    if (app.editMode) return;   // エディット中の盤面は「1手戻す」で戻す（リセットはテストプレイの始めに戻すもの）
    if (app.busy) skipPlayback();
    setState(R.clone(app.resetPoint), 'リセット（最初の配置に戻した）');
    recClear();
    if (app.onStage) app.onStage('start');
  }

  // チュートリアル: 負けたあと、ステージを最初から始め直す（やり直した回数が増え、ヒントが出る）
  function retry() {
    if (app.busy) skipPlayback();
    var r = R.retryStage(app.state);
    if (!r) return;
    addLog('やり直す（' + (r.state.tries + 1) + '回目）', 'system');
    r.events.forEach(function (e) { if (e.text) addLog(e.text, logType(e)); });
    setState(r.state);
    recClear();
    app.resetPoint = R.clone(app.state);
    if (app.onStage) app.onStage('retry');   // 文章（きっかけ: やり直し）
  }

  // エディット ⇄ テストプレイ（オーナー 10/30。E かボタン1つで行き来する）
  //   エディットに入る: テストプレイ中なら、作っていた盤面（app.draft）にそのまま戻る。そうでなければ、今のシナリオの遊び始める前の盤面から作り始める
  //   エディットを抜ける: その盤面をステージとして読み込んで遊ぶ（チュートリアルを読むのと同じ道。ルールも同じ）
  function setEditMode(on) {
    if (app.busy) skipPlayback();
    if (on === app.editMode) return;
    app.sel = null; clearPlans(); app.editPick = null;
    if (on) {
      var back = testing(), p0 = !back && app.scenario && R.findPreset(app.scenario);
      if (p0 && p0.shared) { editShared(p0.name); return; }   // みんなのステージ: 自分のステージに写す（段4）
      if (p0 && isTutId(p0.id)) { editTutAsk(p0.id); return; }   // チュートリアル: 元を直すか、写しを作るかを選ぶ（オーナー 11/12）
      if (!back) startDraft(draftFromScenario());
      enterEdit(back);
    } else {
      app.draft.state = R.clone(app.state);
      app.editHist = app.history;
      app.history = [];   // 読み込みの setState がエディットの履歴に積まないように
      app.editMode = false;
      keepDraft();
      testPlay();
    }
  }
  // app.draft をエディットで開く（back: テストプレイから戻ったとき）
  function enterEdit(back) {
    if (app.closeDialog) app.closeDialog();
    app.editMode = true;
    app.history = app.editHist;
    app.state = R.clone(app.draft.state);
    addLog(back ? 'エディットに戻った（「' + app.draft.name + '」）' : app.draft.tut ? 'エディット開始（チュートリアル「' + app.draft.name + '」を直す。「チュートリアルに保存する」を押すまで変わらない）' : app.draft.key ? 'エディット開始（自分のステージ「' + app.draft.name + '」を開いた）' : 'エディット開始（「' + app.draft.name + '」を作る。自分のステージに自動で残る）', 'system');
    render();
    refreshShare();
  }
  function testing() { return !app.editMode && !!app.draft && !!app.draft.playId && app.scenario === app.draft.playId; }

  // 作っているステージ（app.draft）の名前・文。「1手戻す」で戻すために覚える
  function draftMeta() { var d = app.draft; return { name: d.name, texts: SIO.clone(d.texts), exKeep: SIO.clone(d.exKeep), difficulty: d.difficulty || '' }; }
  function setDraftMeta(m) { app.draft.name = m.name; app.draft.texts = SIO.clone(m.texts); app.draft.exKeep = SIO.clone(m.exKeep); app.draft.difficulty = m.difficulty || ''; }
  function fillTexts(t, name) {
    t = t ? SIO.clone(t) : SIO.blankTexts(name);
    t.name = name;
    t.hint = t.hint && typeof t.hint === 'object' ? t.hint : { simul: t.hint || '', single: t.hint || '' };
    t.scenes = t.scenes || {};
    ['start', 'win', 'lose'].forEach(function (k) { if (!t.scenes[k]) t.scenes[k] = []; });
    return t;
  }
  // 今のシナリオから作り始める。チュートリアル①②③などは写し（「〜のコピー」）を作る（元のチュートリアルは変わらない。元を直すのは draftFromTut）
  //   自分のステージを遊んでいるときは、写しではなく、その自分のステージを開く
  function draftFromScenario() {
    var id = app.scenario, p = id ? R.findPreset(id) : null;
    var own = p && p.custom ? draftFromRecord(p.name, (stageStore() || {})[p.name]) : null;
    if (own) return own;
    var s = app.layout0 ? R.clone(app.layout0) : R.normalizeForPlay(app.state);
    delete s.stage; delete s.tries;
    var T = TX().stages || {};
    var name = p && p.custom ? p.name : (p ? (p.tutorial ? stageName(p) : p.name) : '標準') + 'のコピー';
    return { state: s, name: name, texts: fillTexts(p && T[p.id], name), exKeep: null, uid: P.newId('s') };   // 写しは新しい背番号（プレイ集の記録は元のステージに残る）
  }

  // 自分のステージ（オーナー 10/30、IMPROVE_v3 段0）: 保存ボタンはなく、直すたびにこのブラウザに自動で残す（STAGE_KEY）。
  //   作り始めた時点で自分のステージが1つ増える。名前が重なるときは番号を付ける（「新しいステージ（2）」）。
  //   app.draft.key は、ストアに残している名前。名前を変えたら、次に残すときに付け替える
  function uniqueName(name, stages) {
    stages = stages || stageStore() || {};
    if (!stages[name]) return name;
    for (var i = 2; ; i++) if (!stages[name + '（' + i + '）']) return name + '（' + i + '）';
  }
  // ストアの1件から、作っている盤面を作る（読めなければ null）
  function draftFromRecord(name, rec) {
    var b = rec && SIO.build(R, rec.def);
    if (!b || !b.ok) return null;
    delete b.state.stage;
    return { state: b.state, name: name, key: name, texts: fillTexts(rec.texts, name), exKeep: rec.exKeep || null, base: rec.base || null, difficulty: SIO.diffOf(rec.def), uid: P.uidOf(rec, name), from: rec.from || null };
  }
  // 作るステージを d に替える。それまでのステージは自分のステージに残っている。新しく増えるものは名前が重ならないようにする
  function startDraft(d) {
    if (app.draft) keepDraft();
    if (!d.key && !d.tut) d.name = uniqueName(d.name);   // チュートリアルを直すとき（d.tut）は、自分のステージを増やさない
    if (!d.uid) d.uid = P.newId('s');   // ステージの背番号（オーナー 11/10）。名前を変えても変わらないので、プレイ集の記録がついていく
    d.texts = fillTexts(d.texts, d.name);
    keepDraft.last = null;
    app.draft = d;
    app.editHist = [];
  }
  // エディットの中で、別の自分のステージを開く・新しく作る（「1手戻す」は、そのステージの中だけ）。label は文か、名前を受け取る関数
  function openDraft(d, label) {
    startDraft(d);
    app.history = app.editHist;
    app.state = R.clone(d.state);
    app.editPick = null;
    keepDraft();
    label = typeof label === 'function' ? label(d.name) : label;
    addLog(label, 'system');
    say(label);
    render();
  }
  function draftRecord() {
    var d = app.draft, s = app.editMode ? app.state : d.state;
    var def = SIO.toDef(R, s, d.name);
    if (d.difficulty) def.difficulty = d.difficulty;   // 難易度（オーナー 11/03）
    if (d.uid) def.uid = d.uid;   // 背番号（オーナー 11/10）
    //   base: 最後に共有した（写した）ときの中身のしるし（段4）。from: 元のみんなのステージの背番号（共有すると、名前が変わっていてもそこへ上書き。オーナー 11/16）
    return { def: def, texts: d.texts, exKeep: d.exKeep || null, base: d.base || null, from: d.from || null };
  }
  function keepDraft() {
    var d = app.draft;
    if (!d || d.tut) return;   // チュートリアルを直しているときは、自分のステージに残さない（「チュートリアルに保存する」で置き場所へ）
    if (d.key === d.name && JSON.stringify([d.name, draftRecord()]) === keepDraft.last) return;   // 変わっていなければ書かない
    var stages = stageStore();
    if (!stages) return;   // このブラウザに残せない環境（「ファイルに書き出す」を使う）
    if (d.key !== d.name && stages[d.name]) d.name = uniqueName(d.name, stages);   // ほかの自分のステージには上書きしない
    var rec = draftRecord(), moved = d.key !== d.name;
    keepDraft.last = JSON.stringify([d.name, rec]);
    if (d.key && moved) { delete stages[d.key]; if (!d.from) d.base = rec.base = null; }   // 名前を変えても、元のみんなのステージ（from）があれば、そこが共有の元のまま
    rec.at = Date.now();
    stages[d.name] = rec;
    d.key = d.name;
    stageStoreSet(stages, !moved);   // 中身だけ変わったときは、一覧を作り直さない
  }
  // 段0: 保存ボタンをなくしたので、前の作りかけ（DRAFT_KEY）と前の保存（配置だけ。STORE_KEY）を、自分のステージに一度だけ移す。
  //   作りかけは「作りかけ」「1つ前の作りかけ」、前の保存はその名前で。中身が同じ自分のステージがあれば足さない。
  //   今の形に直せないものは移さない。元のデータは消さずに残す
  function draftSlot() { try { var r = window.localStorage.getItem(DRAFT_KEY); return (r && JSON.parse(r)) || {}; } catch (e) { return {}; } }
  // 背番号（オーナー 11/10・11/12）: 背番号のない今までの自分のステージ・ゴミ箱の中身に、最初に読んだときに付けて置き直す
  function stampOwnUids() {
    var stages = stageStore(), trash = trashStore();
    if (!stages) return;
    var r = P.stamp(stages, trash || {});
    if (!r.changed) return;
    stageStoreSet(r.stages, true);
    if (trash) trashStoreSet(r.trash);
  }
  function migrateInfo() { try { return JSON.parse(window.localStorage.getItem(MIGRATED_KEY) || 'null'); } catch (e) { return null; } }
  function migrateOldStages() {
    var stages = stageStore();
    if (!stages || migrateInfo()) return;
    var sig = function (rec) {
      var x = SIO.clone(rec.def), t = rec.texts || {};
      delete x.id; delete x.name;
      return JSON.stringify([x, t.scenes || null, t.hint || null]);
    };
    var have = Object.keys(stages).map(function (k) { return sig(stages[k]); });
    var at = Date.now(), moved = 0, failed = 0;
    var add = function (name, rec) {
      if (!rec || !rec.def || !SIO.build(R, rec.def).ok) { failed++; return; }
      var s = sig(rec);
      if (have.indexOf(s) >= 0) return;
      have.push(s);
      stages[uniqueName(name, stages)] = { def: rec.def, texts: rec.texts || null, exKeep: rec.exKeep || null, at: at };
      moved++;
    };
    var slot = draftSlot(), olds = storeGet() || {};
    if (slot.cur) add('作りかけ', slot.cur);
    if (slot.prev) add('1つ前の作りかけ', slot.prev);
    Object.keys(olds).forEach(function (nm) {
      var f = SIO.fromFile(R, olds[nm], nm);
      if (!f.ok) { failed++; return; }
      add(nm, { def: f.def, texts: f.texts });
    });
    if (moved && !stageStoreSet(stages)) return;   // 残せなかったら、次に開いたときにもう一度
    try { window.localStorage.setItem(MIGRATED_KEY, JSON.stringify({ at: at, moved: moved, failed: failed })); } catch (e) { /* 次に開いたときにもう一度 */ }
  }

  // 作ったステージを、シナリオの一覧（R.PRESETS）と文（TEXTS.stages）に足す。R.findPreset で見つかるので、
  //   やり直し（R.retryStage）・ヒント（R.stageHint）・会話の窓・ボスの決まり（ex）が、チュートリアルと同じように動く
  var customTexts = {};
  function registerStage(def, texts) {
    for (var i = R.PRESETS.length - 1; i >= 0; i--) if (R.PRESETS[i].id === def.id) R.PRESETS.splice(i, 1);
    R.PRESETS.push(def);
    customTexts[def.id] = texts;
    injectTexts();
  }
  // エディットで作ったステージの文は、その自分のステージに入る（texts.js には入れない）
  function injectTexts() {
    var T = window.TEXTS;
    if (!T) return;
    T.stages = T.stages || {};
    Object.keys(customTexts).forEach(function (id) { T.stages[id] = customTexts[id]; });
  }
  function testPlay() {
    var d = app.draft, def = SIO.toDef(R, d.state, d.name);
    d.texts.name = d.name;
    d.playId = def.id;
    registerStage(def, d.texts);
    loadScenario(def.id);
    app.history = [];   // テストプレイの「1手戻す」は、遊び始めより前（エディットの盤面）には戻らない
    addLog('テストプレイ「' + d.name + '」（E でエディットに戻ると、作っていた盤面のまま）', 'system');
    render();
  }
  // 自分のステージを読む（エディットの外でも。シナリオの一覧の「作ったステージ」から）。quiet: 中身だけ変えたとき（一覧は作り直さない）
  function stageStore() {
    try { var raw = window.localStorage.getItem(STAGE_KEY); return raw ? JSON.parse(raw) : {}; } catch (e) { return null; }
  }
  function stageStoreSet(obj, quiet) {
    try { window.localStorage.setItem(STAGE_KEY, JSON.stringify(obj)); if (!quiet) storeVersion++; return true; } catch (e) { return false; }
  }
  // シナリオ（チュートリアル・自分のステージ）を読む
  function loadScenario(id) {
    if (app.busy) skipPlayback();
    var s = id ? R.loadPreset(id) : R.createState();
    var preset = id ? R.findPreset(id) : null;
    app.scenario = id;
    addLog('シナリオ「' + (preset ? preset.name : '標準') + '」を読み込んだ', 'system');
    if (preset && !preset.tutorial) addLog(preset.desc, 'system');   // チュートリアルは説明を出さない（盤面と表示だけで伝わるかを見る）
    app.layout0 = R.clone(s);   // E を押したら、ここから作り始める
    setState(begin(s));
    recClear();
    app.resetPoint = R.clone(app.state);
    render();
    if (app.onStage) app.onStage('start');   // 文章（きっかけ: ステージの始め）
  }
  function isTutorial() { var p = app.scenario && R.findPreset(app.scenario); return !!(p && p.tutorial); }

  // エディット: このシナリオだけの数値（overrides）の名前と値
  function setLabel(path, v) { return path + ': ' + (v === true ? '入' : v === false ? '切' : v); }

  // ---------------------------------------------------------------
  // 盤面のクリック
  // ---------------------------------------------------------------
  // 盤面のクリックでできるのは、味方にさわる（選ぶ・緑のマスへ動く）と、押したマスを左上に出すことだけ（IMPROVE_controls 2章）。
  //   発動・クリア・次へ・演出を飛ばすは、右下のボタン（とおまけのキー）で
  function onPlayClick(x, y) {
    if (app.editMode) return;
    app.info = [x, y];   // 押したマスの情報を、盤面の左上に出す（オーナー 10/30）
    if (app.busy) { renderCellInfo(); return; }   // 演出の途中は、マスを出すだけ
    var u = selUnit();
    var occ = R.unitAt(app.state, x, y);
    var ally = occ && occ.side === 'ally' ? occ : null;
    if (app.state.result) { render(); return; }
    if (ally) {
      if (u && ally.id === u.id) { render(); return; }
      select(ally.id);
      return;
    }
    if (u && reachOf(u)[key(x, y)] !== undefined && (x !== u.x || y !== u.y)) { render(); doMove(x, y); return; }
    deselect();   // 味方以外（動けないマス・敵・置きもの）を押したら、選ぶのをやめる
  }

  function applyEdit(x, y, dragging) {
    var tool = app.editTool;
    var st = app.state;
    var res;
    // 駒（味方・敵・村・トロッコ）は、どの道具のときでも押すと選び、そのままドラッグで動かす（オーナー 10/30）
    var drag = app.stroke && app.stroke.drag;
    var at = dragging ? null : R.unitAt(st, x, y);
    if (drag) {
      var du = R.findUnit(st, drag.id);
      if (!dragging || !du || (du.x === x - drag.dx && du.y === y - drag.dy)) return;
      res = R.editMoveUnit(st, drag.id, x - drag.dx, y - drag.dy);
      var mv = res.ok && R.findUnit(res.state, drag.id);
      if (mv && mv.size > 1 && SIO.fits(R, res.state, mv)) res = null;   // 大きい敵は体の全部が収まる所だけ
      if (!res || !res.ok) return;
    } else if (at) {
      app.editPick = at.id;
      if (app.stroke) app.stroke.drag = { id: at.id, dx: x - at.x, dy: y - at.y };   // 大きい敵は、つかんだ所を保ったまま動く
      render();
      return;
    }
    else if (tool.indexOf('tile:') === 0) res = R.editPaint(st, x, y, tool.slice(5));   // 空きマスから塗り始めれば、駒のいるマスも塗れる
    else if (dragging) return;
    else if (tool === 'pick') { if (app.editPick) { app.editPick = null; render(); } return; }   // 道具を持っていない: 空きマスで選ぶのをやめる
    else if (tool === 'enemy' || tool.indexOf('ally:') === 0) {
      res = tool === 'enemy' ? R.editPlaceUnit(st, 'enemy', x, y) : R.editPlaceUnit(st, 'ally', x, y, tool.slice(5));
      if (res.ok) app.editPick = res.unit.id;   // 置いた駒をそのまま選ぶ（カードで設定できる）
    }
    else if (tool.indexOf('obj:') === 0) {
      res = R.editPlaceObject(st, tool.slice(4), x, y);
      if (res.ok) app.editPick = res.unit.id;
    }
    else if (tool.indexOf('mark:') === 0) res = R.editToggleCell(st, tool.slice(5), x, y);
    else if (tool === 'treasure') res = R.editPlaceTreasure(st, x, y);
    if (!res) return;
    if (!res.ok) {
      if (res.error !== '同じ地形' && !dragging) say(res.error);
      render();
      return;
    }
    if (!app.stroke || !app.stroke.pushed) {
      pushHistory();
      if (app.stroke) app.stroke.pushed = true;
    }
    app.state = res.state;
    render();
  }

  // ---------------------------------------------------------------
  // 描画
  // ---------------------------------------------------------------
  // 見た目（HD-2D の方針 10/31）: 遊ぶときはいつも奥行き view-depth（展示モードも開発モードも。オーナー 11/14）。
  //   エディットは、駒を置きやすいように真上 view-flat
  function viewNow() { return app.editMode || !window.CafiliaMode ? 'flat' : window.CafiliaMode.view(); }
  function applyView() {
    var h = document.documentElement, depth = viewNow() === 'depth';
    h.classList.toggle('view-depth', depth);
    h.classList.toggle('view-flat', !depth);
  }

  // 画面に出さない文字（オーナー 11/28「文字がなくても伝わるステージにしたい」）: ステージの quiet に並べたものを、遊ぶ画面で隠す（エディットでは全部出す）。
  //   どれを残すかは遊んで決めるので、開発モードの「文字」で1つずつ入/切できる（ステージと一緒に残る）。隠し方は style.css の html.q-○○
  var QUIET = [
    ['howto', '遊び方のボタン'],
    ['goal', '盤面の上の一言・ミッション'],
    ['cellInfo', '押したマスの情報'],
    ['retryHint', 'やり直したあとのヒント'],
    ['tileLabel', '自然の字（森・炎 など）'],
    ['unitText', '駒の字と HP の数（HP は棒に）'],
    ['marks', '予告・ゴールなどの印の字'],
    ['stanceTag', '構えの札（①風→）'],
    ['damage', 'ダメージの数字'],
    ['finisher', '決め手の名前（火×風！）'],
    ['side', '右上（味方・発動の順番・敵）'],
    ['symbols', 'ボタンを記号だけに']
  ];
  function quietOf(s) { return ((s || app.state) && (s || app.state).quiet) || []; }
  function applyQuiet() {
    var q = app.editMode ? [] : quietOf(), h = document.documentElement;
    QUIET.forEach(function (p) { h.classList.toggle('q-' + p[0], q.indexOf(p[0]) >= 0); });
  }

  function render(animate) {
    applyView();
    applyQuiet();
    renderMission();
    renderStatus();
    renderBoard(!!animate);
    renderSide();
    renderHint();
    renderCellInfo();
    if (app.editMode) renderShare();   // 共有のようす（地形を塗っただけでも変わる）
    renderSavePlay();   // プレイ集: クリアしたら「この攻略を保存する」
    fitBoard();
    fitDepth();
    applyCam();
  }

  // 画面が追う（オーナー 11/28「縦２０は欲しい」）: 縦が camera.rows 段より長い盤面は、その段数だけを今の大きさのマスで出し、
  //   風の人（選んでいる味方。いなければ動かせる最初の味方）に合わせて上下に送る。盤面の上でホイールを回すと手で送れる（動いた味方が変わると戻る）。
  //   盤面はまるごと描いたまま、ずらして（--cam-y）枠（.board-wrap.cam）で切る。マスの場所を測る見せ方（数字・光）は、ずらした後の場所を測るのでそのまま
  function camRows() { return Math.min(R.rowsOf(app.state), B.camera.rows); }
  function camFocusRow() {
    var st = app.state, u = app.sel ? R.findUnit(st, app.sel) : null;
    if (!u && app.editMode && app.editPick) u = R.findUnit(st, app.editPick);
    if (!u) u = R.controllableOf(st)[0] || R.alliesOf(st)[0];
    return u ? u.y : R.rowsOf(st) - 1;
  }
  function applyCam() {
    var b = el.board, wrap = el.boardWrap, st = app.state;
    var n = st.size, rows = R.rowsOf(st), vr = camRows();
    var on = rows > vr && cellEls.length === n * rows && !!wrap.offsetParent;
    wrap.classList.toggle('cam', on);
    if (!on) { b.style.removeProperty('--cam-y'); wrap.style.removeProperty('height'); app.camK = 0; return; }
    var focus = camFocusRow(), sig = (app.sel || app.editPick || '') + ':' + focus;
    if (app.camHand !== null && app.camHand !== undefined && app.camHandSig !== sig) app.camHand = null;   // 味方が動いたら、手で送った分は戻す
    var k = app.camHand !== null && app.camHand !== undefined ? app.camHand : focus - (vr - 1 - B.camera.below);
    k = Math.max(0, Math.min(rows - vr, k));
    app.camK = k;
    var top0 = cellEls[0].el.offsetTop, topK = cellEls[k * n].el.offsetTop;
    // 測るときは、すべらせる前の止まった形で測る（すべっている途中を測ると、枠が高くなりすぎる）
    var prevY = b.style.getPropertyValue('--cam-y'), nextY = (top0 - topK) + 'px';
    b.style.transition = 'none';
    b.style.setProperty('--cam-y', nextY);
    var last = cellEls[(k + vr - 1) * n].el;
    var flatH = last.offsetTop - topK + last.offsetHeight + 2 * top0;   // 見せる段だけの盤面の高さ（傾ける前）
    if (viewNow() !== 'depth') { wrap.style.height = flatH + 'px'; camSlide(prevY, nextY); return; }
    // 奥行き: 消点は、見せる段だけの盤面だったときと同じ所に止める（枠の高さで動かないように）。そのうえで、傾けた後の最後の段の下のふちまで
    wrap.style.setProperty('--cam-po', Math.round(flatH * 0.3) + 'px');
    var h = last.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top + top0;
    wrap.style.height = Math.max(120, Math.round(h)) + 'px';
    camSlide(prevY, nextY);
  }
  // 測り終えたら、前の場所から新しい場所へすべらせる
  function camSlide(prevY, nextY) {
    var b = el.board;
    if (prevY && prevY !== nextY) { b.style.setProperty('--cam-y', prevY); void b.offsetWidth; }
    b.style.transition = '';
    b.style.setProperty('--cam-y', nextY);
  }
  function camScroll(d) {
    if (!el.boardWrap.classList.contains('cam')) return false;
    app.camHand = Math.max(0, Math.min(R.rowsOf(app.state) - camRows(), (app.camK || 0) + d));
    app.camHandSig = (app.sel || app.editPick || '') + ':' + camFocusRow();
    applyCam();
    return true;
  }

  // 奥行きの見た目: 傾けると盤面の縦が縮むので、盤面の場所の横幅と画面の下に収まるまで大きくする（style.css の --fit）。
  //   見た目・盤面の大きさ・画面の大きさが変わったときだけ測り直す
  function fitDepth() {
    var b = el.board, depth = viewNow() === 'depth';
    // 山肌（slopeMesh）は描いたときのマスの大きさ（px）で作るので、マスの大きさが変わったら描き直す
    var mc = depth && cellEls[0] && cellEls[0].el;
    if (mc && mc.offsetWidth && [mc.offsetWidth, mc.offsetHeight, b.clientWidth].join('x') !== app.meshKey) renderBoard(false);
    var sig = [depth, b.offsetWidth, b.offsetHeight, window.innerWidth, window.innerHeight, app.aboveH].join(',');
    if (sig === app.depthSig) return;
    app.depthSig = sig;
    if (!depth || !b.offsetParent) { b.style.removeProperty('--fit'); return; }
    b.style.setProperty('--fit', 1);
    var r = b.getBoundingClientRect(), area = el.boardWrap.parentNode.getBoundingClientRect();
    // 5×5 より小さい盤面は、5×5 の盤面だったときと同じだけ大きくする（マスの大きさを 5×5 と同じに。オーナー 11/15）
    var n = app.state.size, rows = R.rowsOf(app.state), vw = r.width * Math.max(n, 5) / n, vh = r.height * Math.max(rows, 5) / rows;
    var vr = camRows(), top = r.top;
    if (rows > vr) { vh = r.height * vr / rows; top = el.boardWrap.getBoundingClientRect().top; }   // 画面が追う盤面: 見せる段だけで収める
    var availH = window.innerHeight - top - 16, s = area.width / vw;
    if (availH > 200) s = Math.min(s, availH / vh);   // 縦に並ぶ狭い画面では、横だけで決める
    b.style.setProperty('--fit', Math.max(0.5, s * 0.98).toFixed(3));
  }

  // 盤面の大きさ: 盤面の上の段（目標の帯・マスの情報・案内）の高さはステージの中で変わらないので、
  //   盤面の上端から画面の下までに収まる大きさにする（style.css の --above。ステージが変わったときと、画面の大きさを変えたときだけ動く）
  function fitBoard() {
    if (!el.boardWrap.offsetParent) return;
    var above = Math.round(el.boardWrap.getBoundingClientRect().top + window.scrollY + 20);
    if (above === app.aboveH) return;
    app.aboveH = above;
    document.documentElement.style.setProperty('--above', above + 'px');
  }
  window.addEventListener('resize', function () { app.aboveH = null; fitBoard(); fitDepth(); applyCam(); });
  el.boardWrap.addEventListener('wheel', function (e) {
    if (!e.deltaY || !camScroll(e.deltaY > 0 ? 1 : -1)) return;
    e.preventDefault();
  }, { passive: false });

  // 盤面の上の枠: このステージで何をすればいいかの一言（ステージの文 texts.goal）と、ミッションだけを出す。
  //   お題の名前・勝ち方・残りの数は出さない（オーナー 11/15「お題を消したい。敵残り一体もいらない」）
  var missionSig = '';
  function renderMission() {
    var info = R.missionInfo(app.state);
    // 一言: エディット中は作っているステージの文、遊んでいるときはそのステージの文
    var stx = app.editMode && app.draft ? app.draft.texts : stageTexts(app.state.stage);
    var goal = (stx && stx.goal) || '';
    // ミッション（then が mission の条件。最初から出す。達成したら ✔）
    var exm = (info.missions || []).map(function (m) {
      return '<span class="m-ex-mission' + (m.done ? ' done' : '') + '">' +
        '<b>' + esc(ui('exMission', 'ミッション')) + '</b> ' + esc(missionName(m)) + ' <span class="m-check">' + (m.done ? '✔ ' + esc(ui('exMissionDone', 'ミッション達成！')) : '□') + '</span></span>';
    }).join('');
    var html = '<span class="m-goal-text">' + esc(goal) + '</span>' + exm;
    if (html === missionSig) return;
    missionSig = html;
    el.missionBar.innerHTML = html;
  }

  function renderStatus() {
    var st = app.state;
    el.turnLabel.textContent = 'ターン ' + st.turn;
    var test = testing();
    if (ADV_IN) document.documentElement.classList.toggle('adv-won', st.result === 'win' && !app.busy);   // 外から突入: 勝ったら魔法使いが跳ねる
    var mode = app.editMode ? 'エディット中' : app.busy ? '処理中…' : st.result === 'win' ? '勝利' : st.result === 'lose' ? '敗北' : test ? 'テストプレイ中' : 'プレイ中';
    el.modeLabel.textContent = mode;
    el.modeLabel.className = 'pill mode' + (app.editMode ? ' edit' : app.busy ? ' busy' : test ? ' test' : '');
    renderGo();
    el.btnUndo.disabled = app.history.length === 0;
    el.btnEdit.classList.toggle('active', app.editMode);
    el.btnEdit.classList.toggle('test', test);
    el.btnEdit.innerHTML = (app.editMode ? '▶ テストプレイ' : test ? '✎ エディットに戻る' : 'エディット') + ' <kbd>E</kbd>';
    el.btnReset.disabled = app.editMode;
    // チュートリアル: やり直したあと（2回目以降の開始時）は、盤面の上にヒントを1行。
    //   ヒントのあるステージでは、出ていないときも場所をとっておく（やり直したときに盤面がずれないように。IMPROVE_controls 3-3）
    var sh = app.editMode ? null : R.stageHint(st);
    el.stageHint.hidden = app.editMode || !R.stageHint({ stage: st.stage, tries: 1 });
    el.stageHint.classList.toggle('blank', !sh);
    var shText = sh || '　';
    if (el.stageHint.textContent !== shText) el.stageHint.textContent = shText;
    el.playSide.hidden = app.editMode;
    el.side.classList.toggle('split', !app.editMode);   // 遊ぶ間は、右の欄を右上と右下に分ける（エディットは今までどおり上から並べる）
    el.editPanel.hidden = !app.editMode;
  }

  // 右下のボタン（IMPROVE_controls 5-2）: 同じ場所で文字が変わる。押すと（誰も選んでいないときの Enter も）その時の働き
  //   展示でクリアしたら「次へ」（少しあけてから押せる）／負けたら「やり直す」（チュートリアル）／
  //   ②で村への道をふさいだら「クリアする」（勝手には勝たない）／ほかは「発動」（動かせる味方が全員構え終えたら押せる）
  function goState() {
    var st = app.state;
    if (app.editMode) return null;
    if (st.result === 'win' && EXHIBIT && app.run) return { label: ui('next', '次へ'), on: !!app.exNextGo, act: function () { var go = app.exNextGo; app.exNextGo = null; go(); } };
    if (st.result === 'lose' && st.stage) return { label: ui('retry', 'やり直す'), on: !app.busy, act: retry };
    if (canControl() && R.sealReady(st)) return { label: ui('sealWin', 'クリアする'), on: true, act: doSealWin, ready: true };
    var ready = simul() && !st.result && R.controllableOf(st).length > 0 && R.allAlliesActed(st);
    var on = !app.busy && !app.fireWaiting && !st.result && (!simul() || ready || !R.controllableOf(st).length);
    return { label: simul() ? ui('fire', '発動') : ui('endTurn', 'ターン終了'), on: on, act: doEndTurn, ready: ready && on };
  }
  function renderGo() {
    var g = goState();
    if (!g) return;
    el.btnGo.textContent = g.label;
    el.btnGo.disabled = !g.on;
    el.btnGo.classList.toggle('fire-ready', !!g.ready);   // 押せば進むときは光る
    el.btnGo.classList.toggle('primary', g.on);
  }
  function goPress() {
    var g = goState();
    if (!g || !g.on) return false;
    g.act();
    return true;
  }

  // 敵の予告（エディット中・処理中は出さない）
  function forecastNow() {
    if (app.editMode || app.busy) return null;
    var u = selUnit();
    // 展示ステージ③（形だけの予測）: 敵の予告は今の盤面のまま（撃ったあとの盤面で計算し直すと、何が起きるかが分かってしまうため）
    if (u && app.plan && !app.state.result && !shapeOnly()) {
      var pv = previewNow(u);
      return memo('fcpv', [pv], function () { return R.forecast(pv.state); });
    }
    return memo('fc', [app.state], function () { return R.forecast(app.state); });
  }
  // 【新案・仮】あと一手のヒント（エディット中・処理中は出さない。展示ステージ③では答えになるので出さない）
  function hintsNow() {
    if (app.editMode || app.busy || shapeOnly()) return [];
    return memo('next', [app.state], function () { return R.nextHints(app.state); });
  }
  function guideNow(u) {
    return memo('guide', [app.state, u.id], function () { return R.guideMap(app.state, u.id); });
  }
  // 今いるマスから、選んでいる向きで撃ったら（移動はもう済んでいる。R.move）
  function previewNow(u) {
    var p = app.plan, at = [u.x, u.y];
    return memo('pv', [app.state, u.id, p.dir], function () {
      if (R.canShoot(app.state, u)) return R.previewAct(app.state, u.id, at, p.dir);
      // 奪取: 宝を持つ味方は撃てないので、待機したときの盤面を予測にする
      var r = R.act(app.state, u.id, { dir: p.dir, shoot: false });
      return { state: r.ok ? r.state : app.state, events: r.events, cells: [], tileChanges: [], damages: [], moves: [], finishers: [],
        from: at, to: at, dir: p.dir, waitOnly: true };
    });
  }

  var cellEls = [];

  // 奥行きの見た目で駒をすべらせるとき: 傾ける前の盤面の上の位置（駒のいるマスの、レイアウトの位置）
  function floorPos(t) {
    var c = t.parentNode;
    return { left: c.offsetLeft + t.offsetLeft, top: c.offsetTop + t.offsetTop };
  }

  // 駒の絵（HD-2D の方針 10/31）: img/ に決まった名前の画像を入れると、奥行きの見た目でその駒が絵に変わる。ないものは今の駒を立てる（仮置き）。
  //   名前（.png）: 味方 ally_<魔法>（ally_fire など）／敵 enemy_<魔法> → なければ enemy／ボス boss／取り巻き minion／村 village／トロッコ trolley。
  //   立ち絵と駒を分けたいときは、同じ名前に _koma を付けた画像を入れると、駒だけその絵になる（ally_fire_koma.png など）。
  //   あるかどうかは、奥行きの見た目で駒を描くときに1枚ずつ確かめる（エディットの真上では読みに行かない）
  var IMG_DIR = 'game/img/', imgState = {};   // 名前 → 'wait' | 'ok' | 'none'
  function imgNames(u) {
    var base = [];
    if (u.side === 'object') base = [u.kind === 'wagon' ? 'trolley' : u.kind];
    else if (u.side === 'ally') base = ['ally_' + u.magic];
    else if (u.stand === 'boss') base = ['boss'];
    else if (u.stand === 'float') base = ['minion'];
    else base = ['enemy_' + u.magic, 'enemy'];
    var names = [];
    base.forEach(function (b) { names.push(b + '_koma', b); });
    return names;
  }
  function probeUrl(src) {
    if (imgState[src]) return imgState[src];
    imgState[src] = 'wait';
    var im = new Image();
    im.onload = function () { imgState[src] = 'ok'; renderBoard(false); };
    im.onerror = function () { imgState[src] = 'none'; renderBoard(false); };
    im.src = src;
    return 'wait';
  }
  function probeImg(name) { return probeUrl(IMG_DIR + name + '.png'); }
  // キャラの戦闘の絵（オーナー 11/13）: 駒のキャラ（味方は魔法、敵は魔法 → デフォルト敵）の絵が先。
  //   undefined: キャラの絵がない（前の決まった名前の絵を見る）／null: 読み込み中／字: その絵
  function castImg(u) {
    var cid = CC && CC.castOf(u), ref = u.side === 'object' ? (CC ? CC.objectRef(u.kind) : '') : cid ? CC.battleRef(cid) : '';   // 村・トロッコは置きものの絵
    if (!ref) return undefined;
    var src = CC.url(ref);
    if (!src) return null;
    if (/^(data|blob):/.test(src)) return src;
    var st = probeUrl(src);
    return st === 'ok' ? src : st === 'wait' ? null : undefined;
  }
  function unitImg(u, facing) {
    if (viewNow() !== 'depth') return null;
    if (ADV_IN && window.ADV_LOOK) { var al = window.ADV_LOOK.url(u, ADV_IN.look, facing); if (al) return al; }   // 外から突入: 外で見た姿のまま
    var ci = castImg(u);
    if (ci !== undefined) return ci;
    var names = imgNames(u);
    for (var i = 0; i < names.length; i++) {
      var s = probeImg(names[i]);
      if (s === 'ok') return IMG_DIR + names[i] + '.png';
      if (s === 'wait') return null;
    }
    return null;
  }

  // 敵の個性: 駒の小さな印（狙い 人/近/自・危ない所も避ける 避・川を渡る 渡）と、一覧の説明
  var AIM_MARK = { count: '人', near: '近', nature: '自', target: '的' };
  function personaMark(u) {
    if (u.stand === 'still') return '止';
    if (u.stand === 'march') return '進';
    if (u.stand === 'rush') return '突';
    if (u.stand === 'boss') return '進';
    if (u.stand === 'float') return '浮';
    return AIM_MARK[u.aim] + (u.avoid === 'danger' ? '避' : '') + (u.cross === 'river' ? '渡' : '');
  }
  function personaText(u) {
    if (u.stand === 'still') return '動き: ' + R.PERSONA.stand.still + '（移動しない・撃たない・予告を出さない）';
    if (u.stand === 'rush') return '動き: ' + R.PERSONA.stand.rush + '（人は無視して一番近い村へ、1ターンに' + B.enemy.rushMove + 'マス。山・川・水たまり・泥沼・ユニットは通らない。魔法は撃たない。走り終えて村の隣なら体当たりで村を壊す）';
    if (u.stand === 'boss') return '動き: ボス（1ターンに1マス前へ進み、体の前の' + B.stage3.bossReach + '列に一撃を予告する。ふさがれていたら進まない。普通の魔法はほとんど効かない）';
    if (u.stand === 'float') return '動き: 浮く（地形に関係なく、風の人へまっすぐ1ターンに' + B.stage3.minionMove + 'マス。隣に来たら体当たりを予告する）';
    if (u.stand === 'march') return '動き: ' + R.PERSONA.stand.march + '（敵の番に、向いている方へ1マス進み、構える味方が魔法の真ん中に来たらそのまま撃つ。移動と魔法はセット）';
    return '狙い: ' + R.PERSONA.aim[u.aim] + '／避ける: ' + R.PERSONA.avoid[u.avoid] + '／越える: ' + R.PERSONA.cross[u.cross] +
      (R.wakeRange(u) ? '／気づく: ' + R.PERSONA.wake[u.wake] + '（外にいる間は、その場で前に撃つ）' : '') + (u.pace === 'one' ? '／歩み: 1マス' : '');
  }

  function unitHtml(u, st, view) {
    if (u.side === 'object') {
      // お題の置きもの: 村（四角・動かない）・トロッコ（角丸・運べる）
      var oc = ['unit', 'object', u.kind], oimg = unitImg(u);
      if (u.stuck) oc.push('stuck');
      if (oimg) oc.push('has-img');
      var oh = '<div class="' + oc.join(' ') + '" data-id="' + u.id + '"><span class="u-shadow"></span>' + (oimg ? '<img class="u-img" src="' + oimg + '" alt="">' : '') +
        '<span class="u-name">' + esc(R.OBJECT_INFO[u.kind].name) + '</span>' +
        '<span class="u-hp">HP' + u.hp + '</span>';
      if (u.burn > 0) oh += '<span class="u-burn">火傷' + u.burn + '</span>';
      if (view.warn) oh += '<span class="u-warn">予告 -' + view.warn + (view.warn >= u.hp ? ' 壊れる' : '') + '</span>';
      if (view.dmg) oh += '<span class="u-dmg">-' + view.dmg.amount + (view.dmg.dies ? ' 壊れる' : '') + '</span>';
      return oh + '</div>';
    }
    var cls = ['unit', u.side];
    if (u.npc) cls.push('npc');
    if (view.selected) cls.push('selected');
    if (u.side === 'ally' && u.acted && !u.npc && !app.editMode && !(simul() && u.stance)) cls.push('acted');   // 【一斉】薄いのは待機（撃たない）味方だけ
    if (u.stuck) cls.push('stuck');
    if (R.hidden(st, u)) cls.push('hidden');
    if (view.next) cls.push('next-ready');
    if (view.order) cls.push('stanced');
    var facing = view.facing || u.facing;
    cls.push('face-' + facing);   // 奥行きの見た目: 向きの三角を、立てた駒の頭の上・足もと・左右に出す（style.css）
    var name = u.side === 'ally' ? esc(R.magicName(u.magic)) : '敵<small>' + esc(u.letter) + '</small>';
    // 大きい敵（③のボス）・体（浮く）の見た目
    if (u.size > 1) cls.push('big');
    if (u.body) cls.push('body-' + u.body);
    if (u.exBoss) cls.push('boss');
    if (u.side === 'enemy' && u.stand === 'boss') name = 'ボス';            // 展示ステージ③
    if (u.side === 'enemy' && u.stand === 'float') name = '取り巻き<small>' + esc(u.letter) + '</small>';
    var img = unitImg(u, facing);
    if (img) cls.push('has-img');
    var h = '<div class="' + cls.join(' ') + '" data-id="' + u.id + '" style="--rot:' + DIR_ROT[facing] + 'deg' + (u.size > 1 ? ';--sz:' + u.size : '') + '">' +
      '<span class="u-shadow"></span>' + (u.npc ? '<span class="u-nomove" title="構える味方は動かせない"></span>' : '') + (img ? '<img class="u-img" src="' + img + '" alt="">' : '') +
      '<span class="facing"></span><span class="u-name">' + name + '</span><span class="u-hp">HP' + u.hp + '</span>' +
      '<span class="u-bar" style="--hpf:' + Math.max(0, Math.min(1, u.hp / (u.maxHp || u.hp || 1))).toFixed(3) + '"></span>';   // 字を出さないステージの HP（html.q-unitText のときだけ見える）
    if (u.side === 'enemy') {
      if (u.stand !== 'rush') h += '<span class="u-magic">' + esc(R.magicName(u.magic)) + '</span>';   // 突進の敵は魔法を撃たない
      h += '<span class="u-persona" title="' + esc(personaText(u)) + '">' + esc(personaMark(u)) + '</span>';
    }
    if (R.hidden(st, u)) h += '<span class="u-hide">隠</span>';
    if (st.mission && st.mission.carrier === u.id) h += '<span class="u-treasure" title="宝を持っている（撃てない）">宝</span>';
    if (u.burn > 0) h += '<span class="u-burn" title="火傷: ターン終了ごとに' + B.fire.burnDamage + '（水か氷で治る）">火傷' + u.burn + '</span>';
    if (view.warn) h += '<span class="u-warn">予告 -' + view.warn + '</span>';
    if (view.dmg) h += '<span class="u-dmg">-' + view.dmg.amount + (view.dmg.dies ? ' 倒れる' : '') + '</span>';
    // 構えの順番の札（駒の右上の丸）は出さない（オーナー 11/15「これいらないので消して」）。順番は右の「発動の順番」で見る
    return h + '</div>';
  }

  // 奥行き: 山（火山・桜も）は、つながった山のかたまりを1つの山として、頂上から斜めにまっすぐ下る山肌で描く
  //   （オーナー 10/31「山は山肌に。斜めに下、山だって感じに」「斜めにまっすぐで。今のは山脈っぽい。イメージは一つの山」）。
  //   頂上は、かたまりの頂上のマスの真ん中（山だけのかたまりはルールの斜面 R.mountainSlopes と同じ頂上。火山・桜が混ざるときは画面の頂上 peakAt）。
  //   かたまりのふち（隣が山でないマスの辺）の1辺ごとに、頂上とその辺を結ぶ三角を1枚張る（ふちは地面の高さ）。山の足もとは、通れないマスにぴったり合う。
  //   高さはかたまりが大きいほど少し高い（3.5 + √マス数 段。7 段まで。1段 = マスの幅 × --lvh）。
  //   三角は 100px の四角を matrix3d で3つの点へ写し、clip-path で三角に切る。光（左上の手前から）で明るさを変え、頂上に雪（火山は溶岩・桜は桃色の山）。
  //   山の三角は頂上のマスの中にまとめて置く。山のマスの面（印・予測・押した枠を出す所）は、そのマスの山肌の一番高い所に浮かせる（--lv）
  function slopeMesh(st, n, rows, peakAt, isMount) {
    var mesh = {}, c0 = cellEls[0] && cellEls[0].el;
    app.meshKey = '';
    if (!c0 || !c0.offsetWidth) return mesh;
    var cw = c0.offsetWidth, ch = c0.offsetHeight, g2 = 1.5;   // マスのすき間（3px）の半分だけ外へ広げる
    var px = n > 1 ? cellEls[1].el.offsetLeft - c0.offsetLeft : cw + 3, py = rows > 1 ? cellEls[n].el.offsetTop - c0.offsetTop : ch + 3;
    var zU = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lvh')) || 0.22) * (el.board.clientWidth - 12) / n;   // 1段の高さ（px。style.css の --lvh と同じ）
    app.meshKey = [cw, ch, el.board.clientWidth].join('x');
    var LIGHT = (function (v) { var l = Math.hypot(v[0], v[1], v[2]); return v.map(function (a) { return a / l; }); })([-0.45, 0.35, 0.82]);
    var BASE = { mountain: [150, 132, 104], volcano: [118, 72, 52], sakura: [214, 164, 182] };
    var num = function (a) { return +a.toFixed(4); };
    var seen = {};
    for (var sy = 0; sy < rows; sy++) {
      for (var sx = 0; sx < n; sx++) {
        if (!isMount(sx, sy) || seen[key(sx, sy)]) continue;
        // かたまり
        var comp = [], inC = {}, stack = [[sx, sy]];
        while (stack.length) {
          var q = stack.pop(), qk = key(q[0], q[1]);
          if (inC[qk] || !isMount(q[0], q[1])) continue;
          inC[qk] = seen[qk] = true;
          comp.push(q);
          stack.push([q[0] + 1, q[1]], [q[0] - 1, q[1]], [q[0], q[1] + 1], [q[0], q[1] - 1]);
        }
        // 頂上のマス
        var pure = comp.every(function (c) { return R.getTile(st, c[0], c[1]) === 'mountain'; });
        var ms = pure && B.tutorial.slope ? R.mountainSlopes(st, comp[0][0], comp[0][1]) : null;
        var apex = ms ? ms.peak : comp.filter(function (c) { return peakAt[key(c[0], c[1])]; })[0] || comp[0];
        var H = Math.min(7, 3.5 + Math.sqrt(comp.length)) * zU;
        // 頂上のマスの左上を原点にした px の位置
        var X = function (gx) { return (gx - apex[0]) * px; }, Y = function (gy) { return (gy - apex[1]) * py; };
        var A = [cw / 2, ch / 2];
        // ふちの辺ごとの三角（頂上 A・辺の両はし E1, E2。上から見て時計回り＝法線が上向き）
        var faces = [];
        comp.forEach(function (c) {
          var x0 = X(c[0]) - g2, x1 = X(c[0]) + cw + g2, y0 = Y(c[1]) - g2, y1 = Y(c[1]) + ch + g2, tile = R.getTile(st, c[0], c[1]);
          [[0, -1, [x0, y0], [x1, y0]], [1, 0, [x1, y0], [x1, y1]], [0, 1, [x1, y1], [x0, y1]], [-1, 0, [x0, y1], [x0, y0]]].forEach(function (d) {
            if (inC[key(c[0] + d[0], c[1] + d[1])]) return;
            var E1 = d[2], E2 = d[3];
            if ((E1[0] - A[0]) * (E2[1] - A[1]) - (E1[1] - A[1]) * (E2[0] - A[0]) < 0) { var sw = E1; E1 = E2; E2 = sw; }
            faces.push({ E1: E1, E2: E2, tile: tile });
          });
        });
        // 点 (x, y) の山肌の高さ（px。どの三角にも入らなければ 0）
        var hAt = function (x, y) {
          var best = 0;
          faces.forEach(function (f) {
            var ux = f.E1[0] - A[0], uy = f.E1[1] - A[1], vx = f.E2[0] - A[0], vy = f.E2[1] - A[1], det = ux * vy - uy * vx;
            if (!det) return;
            var a = ((x - A[0]) * vy - (y - A[1]) * vx) / det, b = (ux * (y - A[1]) - uy * (x - A[0])) / det;
            if (a >= -1e-6 && b >= -1e-6 && a + b <= 1 + 1e-6) best = Math.max(best, H * (1 - a - b));
          });
          return best;
        };
        var html = '';
        faces.forEach(function (f) {
          var e1 = [f.E1[0] - A[0], f.E1[1] - A[1], -H], e2 = [f.E2[0] - A[0], f.E2[1] - A[1], -H];
          var nv = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]], nl = Math.hypot(nv[0], nv[1], nv[2]) || 1;
          nv = nv.map(function (a) { return a / nl; });
          var shade = Math.min(1.15, 0.55 + 0.55 * Math.max(0, nv[0] * LIGHT[0] + nv[1] * LIGHT[1] + nv[2] * LIGHT[2]));
          var base = BASE[f.tile] || BASE.mountain;
          var rgb = 'rgb(' + base.map(function (a) { return Math.min(255, Math.round(a * shade)); }).join(',') + ')', bg = rgb;
          if (f.tile === 'mountain') bg = 'radial-gradient(circle at 0 0, rgb(' + [245, 245, 244].map(function (a) { return Math.round(a * Math.min(1, shade + 0.1)); }).join(',') + ') 0 16%, ' + rgb + ' 24%)';
          if (f.tile === 'volcano') bg = 'radial-gradient(circle at 0 0, #ffd166 0 6%, #f97316 13%, ' + rgb + ' 26%)';
          html += '<span class="slope" style="background:' + bg + ';transform:matrix3d(' +
            [num(e1[0] / 100), num(e1[1] / 100), num(e1[2] / 100), 0, num(e2[0] / 100), num(e2[1] / 100), num(e2[2] / 100), 0, num(nv[0]), num(nv[1]), num(nv[2]), 0, num(A[0]), num(A[1]), 0, 1].join(',') + ')"></span>';
        });
        // マスごとの面の高さ（そのマスの山肌の一番高い所。真ん中・辺の真ん中・角で測る）。頂上のマスは頂上の高さで、山肌はそこから下へ
        comp.forEach(function (c) {
          var isApex = c[0] === apex[0] && c[1] === apex[1], topPx = 0;
          if (isApex) topPx = H;
          else [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [0.5, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]].forEach(function (s) { topPx = Math.max(topPx, hAt(X(c[0]) + s[0] * cw, Y(c[1]) + s[1] * ch)); });
          mesh[key(c[0], c[1])] = { top: num(topPx / zU), html: isApex ? html : '' };
        });
      }
    }
    return mesh;
  }

  function renderBoard(animate) {
    var st = app.state;
    var n = st.size, rows = R.rowsOf(st);   // 横 n・縦 rows（チュートリアル②は 5×8）
    el.board.style.setProperty('--n', n);
    el.board.style.setProperty('--rows', rows);
    el.board.style.setProperty('--vrows', Math.min(rows, B.camera.rows));   // 画面が追う盤面: マスの大きさは見せる段数で決める（applyCam）
    // 盤面に立てる絵の高さ（設定。オーナー 11/13）: 元の高さ（style.css）に対する倍率。盤面の大きさごとに変えられる
    if (CS) {
      var ps = CS.pieceSize(curSettings, n, rows);
      el.board.style.setProperty('--piece-k', ps.size / CS.PIECES.size);
      el.board.style.setProperty('--object-k', ps.object / CS.PIECES.object);
      el.board.style.setProperty('--boss-k', ps.boss / CS.PIECES.size);   // ボスは、ふだんのキャラ（165%）に対する倍率
    }

    // 動きのアニメーション用: 描き直す前の位置（奥行きの見た目では、傾ける前の盤面の上の位置）
    var before = {}, depth = viewNow() === 'depth';
    if (animate) {
      Array.prototype.forEach.call(el.board.querySelectorAll('.unit[data-id]'), function (t) {
        before[t.getAttribute('data-id')] = depth ? floorPos(t) : t.getBoundingClientRect();
      });
    }

    if (cellEls.length !== n * rows || el.board.getAttribute('data-n') !== String(n)) {
      el.board.innerHTML = '';
      el.board.setAttribute('data-n', n);
      cellEls = [];
      for (var i = 0; i < n * rows; i++) {
        var d = document.createElement('div');
        d.setAttribute('data-x', i % n);
        d.setAttribute('data-y', Math.floor(i / n));
        el.board.appendChild(d);
        cellEls.push({ el: d, cls: null, html: null });
      }
    }

    var u = (!app.editMode && !app.busy) ? selUnit() : null;
    var so = shapeOnly();   // 展示ステージ③: 予測は魔法が届く形まで（何になるかは見せない）
    var reach = u ? reachOf(u) : {};
    // 動いたけれど、まだ撃っていない味方の元の位置（点線で薄く描く。オーナー 10/30）
    var moveFrom = {};
    if (!app.editMode && !st.result) R.controllableOf(st).forEach(function (a) { if (a.moved && (!a.acted || simul())) moveFrom[key(a.moved.from[0], a.moved.from[1])] = a; });   // 【一斉】構えていても、発動までは元の位置を出す
    var guide = (u && !st.result && !so) ? guideNow(u) : {};
    var pv = (u && app.plan && !st.result) ? previewNow(u) : null;
    var fc = forecastNow();

    // 【新案・仮】あと一手のヒント: かたまりの真ん中に1つだけ札を出す。今撃てる味方には光
    var nextAt = {}, nextReady = {};
    hintsNow().forEach(function (h) {
      var cx = 0, cy = 0;
      h.cells.forEach(function (c) { cx += c[0]; cy += c[1]; });
      cx /= h.cells.length; cy /= h.cells.length;
      var anchor = h.cells.reduce(function (a, c) { return (c[1] < a[1] || (c[1] === a[1] && c[0] < a[0])) ? c : a; });
      nextAt[key(anchor[0], anchor[1])] = { h: h, dx: cx - anchor[0], dy: cy - anchor[1] };
      h.shooters.forEach(function (sh) { nextReady[sh.id] = h; });
    });

    // 予測
    var shape = {}, range = {}, strong = {}, change = {}, dmg = {}, growPv = {}, growNo = {};
    if (pv && !so) pv.cells.forEach(function (c) { shape[key(c[0], c[1])] = true; });
    // 【一斉】予測の結果（変わるマス・決め手の範囲・ダメージ）は、構え全部の予告（下の fa）として出す
    if (pv && !simul() && !so) {
      pv.finishers.forEach(function (f) {
        f.cells.forEach(function (c) { range[key(c[0], c[1])] = true; });
        (f.strong || []).forEach(function (c) { strong[key(c[0], c[1])] = true; });
      });
      pv.tileChanges.forEach(function (c) { change[key(c.x, c.y)] = c.to; });
      pv.damages.forEach(function (d) { dmg[d.id] = d; });
    }
    if (pv && !so) {
      // 【育つ】育ったあとの形を薄く重ね、育てないマスに印
      (pv.grows || []).forEach(function (g) {
        g.cells.forEach(function (c, i) { growPv[key(c[0], c[1])] = (g.tiles && g.tiles[i]) || g.tile; });
        g.blocked.forEach(function (c) { growNo[key(c[0], c[1])] = true; });
      });
    }
    // 予告
    var fcShot = {}, fcGhost = {}, fcSpread = {}, fcOut = {}, fcChange = {}, fcRange = {}, fcStrong = {}, warn = {};
    // 構える味方の予告（青）: 「予告を表示」を切っていても常に出す。狙うマスの枠と向きの矢印、結果（変わるマス・決め手の範囲・ダメージ）
    var faShot = {}, faChange = {}, faRange = {}, faStrong = {}, npcIds = {}, stanceNo = {};
    var fcAll = (app.editMode || app.busy) ? null : forecastNow(true);
    if (fcAll) {
      fcAll.allies.forEach(function (p) {
        var a = R.findUnit(st, p.id);
        if (!a || p.cancelled) return;
        npcIds[p.id] = true;
        if (p.order) stanceNo[p.id] = p.order;
        if (so) return;   // 展示ステージ③: 構えは下の輪郭で描く（何になるか・ダメージは出さない）
        (p.cells || []).forEach(function (c) {
          var k = key(c[0], c[1]);
          // 【一斉】構えの印: マスごとに「発動の順番＋魔法」（敵の予告の文字と同じ置き方）
          if (simul()) (faShot[k] = faShot[k] || []).push({ n: p.order, magic: p.magic, dir: p.dir, npc: !!a.npc });
          else faShot[k] = p.dir;
        });
        (p.tileChanges || []).forEach(function (c) { faChange[key(c.x, c.y)] = c.to; });
        (p.finishers || []).forEach(function (f) {
          f.cells.forEach(function (c) { faRange[key(c[0], c[1])] = true; });
          (f.strong || []).forEach(function (c) { faStrong[key(c[0], c[1])] = true; });
        });
        (p.damages || []).forEach(function (d) {
          if (simul()) {   // 【一斉】構えで受けるダメージは「-20 倒れる」の形で（合計）
            var x = dmg[d.id] || (dmg[d.id] = { amount: 0, dies: false });
            x.amount += d.amount;
            if (d.dies) x.dies = true;
          } else warn[d.id] = (warn[d.id] || 0) + d.amount;
        });
      });
    }
    // 展示ステージ③: 構えと予測は、魔法の形の輪郭と向きで描く（自然のマスとは別の見た目。何になるかは出さない）
    var soCell = {};
    if (so) {
      var groups = [];
      if (fcAll) fcAll.allies.forEach(function (p) { if (!p.cancelled && !(u && p.id === u.id)) groups.push({ cells: p.cells || [], magic: p.magic, dir: p.dir, n: p.order }); });
      if (pv && u) groups.push({ cells: pv.cells || [], magic: u.magic, dir: app.plan.dir, n: pv.order || 0, planned: true });
      // 重なっても全部見えるように: 重なる形どうしは輪郭を内側へずらして入れ子にする（1つの形はどのマスでも同じ段。オーナー 11/09「両方見えるように」）
      var lvOf = {};   // マス → そのマスに描いた形の段
      groups.forEach(function (g) {
        var inG = {}, used = {};
        g.cells.forEach(function (c) {
          var k2 = key(c[0], c[1]);
          inG[k2] = true;
          (lvOf[k2] || []).forEach(function (l) { used[l] = true; });
        });
        var lv = 0;
        while (used[lv]) lv++;
        g.cells.forEach(function (c, i) {
          var k2 = key(c[0], c[1]);
          var edges = [];
          [['t', 0, -1], ['r', 1, 0], ['b', 0, 1], ['l', -1, 0]].forEach(function (d) { if (!inG[key(c[0] + d[1], c[1] + d[2])]) edges.push('e-' + d[0]); });
          (soCell[k2] = soCell[k2] || []).push({ magic: g.magic, edges: edges, first: i === 0, dir: g.dir, n: g.n, planned: !!g.planned, lv: lv });
          (lvOf[k2] = lvOf[k2] || []).push(lv);
        });
      });
    }
    // 外したときのヒント: 構える味方が狙っているマスを光らせる（文字は出さない）
    var tutHint = {};
    if (!app.editMode && !app.busy) R.npcHintCells(st).forEach(function (c) { tutHint[key(c[0], c[1])] = true; });
    if (fc) {
      fc.enemies.forEach(function (p) {
        var e = R.findUnit(st, p.id);
        if (!e || p.cancelled) return;
        (p.cells || []).forEach(function (c) {
          var k = key(c[0], c[1]);
          (fcShot[k] = fcShot[k] || []).push(e.letter);
        });
        (p.tileChanges || []).forEach(function (c) { fcChange[key(c.x, c.y)] = c.to; });
        (p.finishers || []).forEach(function (f) {
          f.cells.forEach(function (c) { fcRange[key(c[0], c[1])] = true; });
          (f.strong || []).forEach(function (c) { fcStrong[key(c[0], c[1])] = true; });
        });
      });
      // 「進む」敵: 次のターン終了で進むマスに、点線の丸と向き
      (fc.marches || []).forEach(function (m) {
        var me = R.findUnit(st, m.id);
        if (me) fcGhost[key(m.to[0], m.to[1])] = { letter: me.letter, dir: m.dir };
      });
      fc.fireSpread.forEach(function (c) { fcSpread[key(c[0], c[1])] = true; });
      (fc.burnOut || []).forEach(function (c) { fcOut[key(c[0], c[1])] = true; });
      fc.burn.forEach(function (b) { warn[b.id] = (warn[b.id] || 0) + b.amount; });
      fc.enemyDamage.forEach(function (d) { if (!npcIds[d.by]) warn[d.id] = (warn[d.id] || 0) + d.amount; });   // 構える味方の分は上で足した
    }

    // 護衛: トロッコの道筋（薄い線）と次の1マス（矢印）。敵の予告と同じく、予測中は撃ったあとの盤面で計算し直す
    var wLine = {}, wNext = null;
    var fcw = fc || forecastNow(true);
    if (fcw && fcw.wagon && fcw.wagon.next && !app.editMode) {
      var wg = fcw.wagon;
      var seq = [wg.from].concat(wg.path);
      var stepDir = function (a, b) { return b[0] > a[0] ? 'right' : b[0] < a[0] ? 'left' : b[1] > a[1] ? 'down' : 'up'; };
      var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
      seq.forEach(function (c, i) {
        var arms = wLine[key(c[0], c[1])] = [];
        if (i > 0) arms.push(OPP[stepDir(seq[i - 1], c)]);
        if (i < seq.length - 1) arms.push(stepDir(c, seq[i + 1]));
      });
      wNext = { k: key(wg.next[0], wg.next[1]), dir: stepDir(wg.from, wg.next), stuck: wg.stuck };
    }
    // 突進の敵（チュートリアル②）: 村へ走る道（赤い点線）と、次に走って止まるマス（点線の丸と向き）。「予告を表示」を切っていても常に出す。
    //   予測中は撃ったあとの盤面で計算し直す。村に届く道なら、その村に「予告 -1」
    var eLine = {}, eStop = {}, rushWarn = {};
    var fcr = (app.editMode || app.busy) ? null : forecastNow(true);
    (fcr && fcr.rushes || []).forEach(function (r) {
      var re = R.findUnit(st, r.id);
      if (!re) return;   // まだ現れていない増援
      var v = r.reach && r.village ? R.findUnit(st, r.village) : null;
      var seq = [r.from].concat(r.path).concat(v ? [[v.x, v.y]] : []);
      var stepDir = function (a, b) { return b[0] > a[0] ? 'right' : b[0] < a[0] ? 'left' : b[1] > a[1] ? 'down' : 'up'; };
      var OPP = { up: 'down', down: 'up', left: 'right', right: 'left' };
      if (seq.length > 1) seq.forEach(function (c, i) {
        var arms = eLine[key(c[0], c[1])] = eLine[key(c[0], c[1])] || [];
        var add = function (d) { if (arms.indexOf(d) < 0) arms.push(d); };
        if (i > 0) add(OPP[stepDir(seq[i - 1], c)]);
        if (i < seq.length - 1) add(stepDir(c, seq[i + 1]));
      });
      if (r.stop > 0) {
        var sc = r.path[r.stop - 1], sp = r.stop > 1 ? r.path[r.stop - 2] : r.from;
        eStop[key(sc[0], sc[1])] = { letter: re.letter, dir: stepDir(sp, sc) };
      }
      if (v) rushWarn[v.id] = v.hp;
    });
    Object.keys(rushWarn).forEach(function (id) { warn[id] = Math.max(warn[id] || 0, rushWarn[id]); });
    // 山の頂上と斜面（どこが高いか）。山の魔法の頂上と腕に加えて、10/29 から土の山・もとからある山も（R.slopeMap）
    var slopes = memo('slopes', [st], function () { return R.slopeMap(st); });

    var mi = st.mission || {};

    // 【新案】見た目: つながった山（火山も）を1つの大きな山として描く。頂上は、かたまりの真ん中のマスに大きく描く
    var isMount = function (x, y) { if (!R.inBounds(st, x, y)) return false; var tt = R.getTile(st, x, y); return tt === 'mountain' || tt === 'volcano' || tt === 'sakura'; };
    var isRiver = function (x, y) { return R.inBounds(st, x, y) && R.getTile(st, x, y) === 'river'; };
    var peakAt = {}, seenM = {};
    for (var my = 0; my < rows; my++) {
      for (var mx = 0; mx < n; mx++) {
        if (!isMount(mx, my) || seenM[key(mx, my)]) continue;
        var comp = [], stack = [[mx, my]], hot = false;
        while (stack.length) {
          var q = stack.pop();
          if (seenM[key(q[0], q[1])] || !isMount(q[0], q[1])) continue;
          seenM[key(q[0], q[1])] = true;
          comp.push(q);
          if (R.getTile(st, q[0], q[1]) === 'volcano') hot = true;
          stack.push([q[0] + 1, q[1]], [q[0] - 1, q[1]], [q[0], q[1] + 1], [q[0], q[1] - 1]);
        }
        var ax = 0, ay = 0;
        comp.forEach(function (q) { ax += q[0]; ay += q[1]; });
        ax /= comp.length; ay /= comp.length;
        var best = comp[0];
        comp.forEach(function (q) { if (Math.abs(q[0] - ax) + Math.abs(q[1] - ay) < Math.abs(best[0] - ax) + Math.abs(best[1] - ay)) best = q; });
        peakAt[key(best[0], best[1])] = { size: Math.min(2.6, 0.75 + 0.4 * (comp.length - 1)), dx: ax - best[0], dy: ay - best[1], hot: hot };
      }
    }

    // 奥行きの見た目の高さ（HD-2D の方針 10/31）: 丘は 1 段の台（崖つき）。山は山肌（slopeMesh）で描くので、ここでは 0（山の足もとは地面の高さ）。
    //   真上の見た目では使わない（.cliff と --lv は style.css が隠す）
    var heights = memo('heights', [st], function () {
      var hs = [];
      for (var hy = 0; hy < rows; hy++) {
        for (var hx = 0; hx < n; hx++) { var ht = R.getTile(st, hx, hy); hs.push(ht === 'hill' || ht === 'hillsakura' ? 1 : 0); }
      }
      return hs;
    });
    var lvAt = function (ax, ay) { return R.inBounds(st, ax, ay) ? heights[ay * n + ax] : 0; };

    var mesh = depth ? slopeMesh(st, n, rows, peakAt, isMount) : {};

    // 【育つ】見た目: つながった森・水たまり・氷・死の森も、1枚の大きな絵で描く（fx.bigPicture）。かたまりが大きいほど真ん中の絵も大きい
    var bigComp = {}, bigAt = {};
    if (B.fx.bigPicture) {
      for (var by = 0; by < rows; by++) {
        for (var bx = 0; bx < n; bx++) {
          var bt = R.getTile(st, bx, by);
          if (!BIG[bt] || bigComp[key(bx, by)]) continue;
          var bcomp = [], bstack = [[bx, by]], bseen = {};
          while (bstack.length) {
            var bq = bstack.pop(), bk = key(bq[0], bq[1]);
            if (bseen[bk] || !R.inBounds(st, bq[0], bq[1]) || R.getTile(st, bq[0], bq[1]) !== bt) continue;
            bseen[bk] = true;
            bcomp.push(bq);
            bstack.push([bq[0] + 1, bq[1]], [bq[0] - 1, bq[1]], [bq[0], bq[1] + 1], [bq[0], bq[1] - 1]);
          }
          if (bcomp.length < 2) { bigComp[key(bx, by)] = 'solo'; continue; }
          bcomp.forEach(function (q) { bigComp[key(q[0], q[1])] = bt; });
          var cx2 = 0, cy2 = 0;
          bcomp.forEach(function (q) { cx2 += q[0]; cy2 += q[1]; });
          cx2 /= bcomp.length; cy2 /= bcomp.length;
          var bbest = bcomp[0];
          bcomp.forEach(function (q) { if (Math.abs(q[0] - cx2) + Math.abs(q[1] - cy2) < Math.abs(bbest[0] - cx2) + Math.abs(bbest[1] - cy2)) bbest = q; });
          bigAt[key(bbest[0], bbest[1])] = { tile: bt, size: Math.min(3, 0.8 + 0.3 * (bcomp.length - 1)), dx: cx2 - bbest[0], dy: cy2 - bbest[1] };
        }
      }
    }

    var unitByCell = {};
    st.units.forEach(function (x) { unitByCell[key(x.x, x.y)] = x; });
    // 敵の気づく範囲（オーナー 11/28）: 範囲の中に入ると、その敵は動き出す。うすい色で出す（文字は出さない）
    var wakeAt = memo('wake', [st], function () {
      var o = {};
      R.enemiesOf(st).forEach(function (e) { R.wakeCells(st, e).forEach(function (c) { o[key(c[0], c[1])] = true; }); });
      return o;
    });

    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < n; x++) {
        var k = key(x, y);
        var tile = R.getTile(st, x, y);
        var cls = ['cell', 't-' + tile];
        if (wakeAt[k]) cls.push('wake');
        if (reach[k] !== undefined) cls.push('reach');
        if (moveFrom[k]) cls.push('move-from');
        if (app.info && app.info[0] === x && app.info[1] === y && !app.editMode) cls.push('info-at');
        if (guide[k] === 'finisher' && reach[k] !== undefined) cls.push('guide-finisher');
        if (shape[k]) cls.push('pv-shape');
        if (growPv[k]) cls.push('pv-grow');
        if (range[k]) cls.push('pv-range');
        if (strong[k]) cls.push('pv-strong');
        if (fcShot[k]) cls.push('fc-shot');
        if (fcRange[k]) cls.push('fc-range');
        if (fcStrong[k]) cls.push('fc-strong');
        if (faShot[k]) cls.push('fa-shot');
        if (faShot[k] && simul()) cls.push('st-shot');
        if (faRange[k]) cls.push('fa-range');
        if (faStrong[k]) cls.push('fa-strong');
        if (tutHint[k]) cls.push('tut-hint');
        if (soCell[k]) cls.push('so');
        if (app.hl[k]) cls.push('hl');
        if (app.flash[k]) cls.push('flash');
        if (nextAt[k]) cls.push('has-next');
        var isGoal = R.inCells(mi.goal, x, y), isExit = R.inCells(mi.exit, x, y);
        if (isGoal) cls.push('m-goal');
        if (isExit) cls.push('m-exit');
        var unit = unitByCell[k];
        if (app.editMode && app.editPick && unit && unit.id === app.editPick) cls.push('picked');

        var inner = '<span class="tile-label">' + esc(R.TILE_INFO[tile].label) + '</span>';
        if (tile === 'river') {
          var arms = '';
          [['up', x, y - 1], ['right', x + 1, y], ['down', x, y + 1], ['left', x - 1, y]].forEach(function (a) { if (isRiver(a[1], a[2])) arms += '<span class="stream ' + a[0] + '"></span>'; });
          inner += '<span class="stream c' + (arms ? '' : ' solo') + '"></span>' + arms;
        }
        var sl = tile === 'mountain' ? slopes[y * n + x] : undefined;
        if (sl === 'peak') cls.push('slope-peak');
        else if (sl) cls.push('slope-arm');
        if (tile === 'mountain' || tile === 'volcano' || tile === 'sakura') {
          var ms = [];
          if (isMount(x, y - 1)) ms.push('up'); if (isMount(x + 1, y)) ms.push('right'); if (isMount(x, y + 1)) ms.push('down'); if (isMount(x - 1, y)) ms.push('left');
          inner += '<span class="massif ' + ms.map(function (m) { return 'j-' + m; }).join(' ') + (tile === 'volcano' ? ' hot' : '') + '"></span>';
          if (tile === 'sakura') inner += '<span class="bloom"></span>';
          var pk = peakAt[k];
          if (pk && !sl) inner += '<span class="peak' + (pk.hot ? ' hot' : '') + '" style="--ps:' + pk.size.toFixed(2) + ';--pdx:' + pk.dx.toFixed(2) + ';--pdy:' + pk.dy.toFixed(2) + '"></span>';
          if (sl === 'peak') inner += '<span class="summit" title="山の頂上（一番高い）">▲</span>';
        }
        // 奥行き: 山は山肌（マスの面は山肌の一番高い所に浮かせる）。丘は崖（手前・左・右。隣より高い分だけ）
        var lvHere = heights[y * n + x];
        if (mesh[k]) { inner += mesh[k].html; lvHere = mesh[k].top; }
        else if (lvHere) [['f', x, y + 1], ['l', x - 1, y], ['r', x + 1, y]].forEach(function (a) {
          var dh = lvHere - lvAt(a[1], a[2]);
          if (dh > 0) inner += '<span class="cliff ' + a[0] + '" style="--ch:' + dh + '"></span>';
        });
        if (bigComp[k] && bigComp[k] !== 'solo') {
          var bj = [];
          [['up', x, y - 1], ['right', x + 1, y], ['down', x, y + 1], ['left', x - 1, y]].forEach(function (a) { if (R.inBounds(st, a[1], a[2]) && R.getTile(st, a[1], a[2]) === tile) bj.push('j-' + a[0]); });
          inner += '<span class="bigland ' + BIG[tile].cls + ' ' + bj.join(' ') + '"></span>';
        }
        if (bigAt[k]) {
          var ba = bigAt[k];
          inner += '<span class="bigmark ' + BIG[ba.tile].cls + '" style="--ps:' + ba.size.toFixed(2) + ';--pdx:' + ba.dx.toFixed(2) + ';--pdy:' + ba.dy.toFixed(2) + '" title="' + esc(BIG[ba.tile].name) + '">' + BIG[ba.tile].mark + '</span>';
        }
        // お題の印
        if (isGoal) inner += '<span class="m-mark goal">ゴール</span>';
        if (isExit) inner += '<span class="m-mark exit">帰り口</span>';
        if (mi.treasure && mi.treasure[0] === x && mi.treasure[1] === y) inner += '<span class="m-treasure' + (unit ? ' under' : '') + '" title="宝（このマスで移動を終えると持つ）">宝</span>';
        if (wLine[k]) inner += wLine[k].map(function (d) { return '<span class="wline ' + d + '"></span>'; }).join('') + '<span class="wline dot"></span>';
        if (eLine[k]) inner += eLine[k].map(function (d) { return '<span class="wline e ' + d + '"></span>'; }).join('') + '<span class="wline e dot"></span>';
        if (eStop[k] && !unit) inner += '<div class="ghost rush">' + esc(eStop[k].letter) + DIR_ARROW[eStop[k].dir] + '</div>';
        if (wNext && wNext.k === k) inner += '<span class="wnext' + (wNext.stuck ? ' stuck' : '') + '" title="次のターン終了でトロッコが進むマス">' + DIR_ARROW[wNext.dir] + '</span>';
        if (guide[k] && reach[k] !== undefined) {
          inner += guide[k] === 'finisher' ? '<span class="b-guide finisher">◆</span>' : '<span class="b-guide change" title="変化が起きる"></span>';
        }
        if (growPv[k]) inner += '<span class="g-ghost ' + growPv[k] + '" title="育ったあとの形（' + esc(SHORT[growPv[k]]) + '）"></span>';
        if (growNo[k]) inner += '<span class="b-nogrow" title="育たない（ユニットがいる・ほかの自然がある）">×</span>';
        if (change[k]) inner += '<span class="b-change">→' + esc(SHORT[change[k]]) + '</span>';
        else if (faChange[k]) inner += '<span class="b-change ally">→' + esc(SHORT[faChange[k]]) + '</span>';
        else if (fcChange[k]) inner += '<span class="b-change enemy">→' + esc(SHORT[fcChange[k]]) + '</span>';
        var badges = '';
        if (fcSpread[k]) badges += '<span class="spread">燃</span>';
        if (fcOut[k]) badges += '<span class="burnout" title="次のターン終了で燃え尽きる">尽</span>';
        if (faShot[k] && simul()) badges += faShot[k].map(function (f) {
          return '<span class="ally stance' + (f.npc ? ' npc' : '') + '" title="' + esc(f.n + '番目に発動: ' + R.magicName(f.magic)) + '">' + (ORDER_MARK[f.n] || f.n) + esc(R.magicName(f.magic)) + '</span>';
        }).join('');
        else if (faShot[k]) badges += '<span class="ally" title="構える味方が狙っているマス">' + DIR_ARROW[faShot[k]] + '</span>';
        if (fcShot[k]) badges += '<span class="enemy">' + esc(fcShot[k].join('')) + '</span>';
        if (badges) inner += '<span class="b-fc">' + badges + '</span>';
        if (fcGhost[k] && !unit) inner += '<div class="ghost">' + esc(fcGhost[k].letter) + DIR_ARROW[fcGhost[k].dir] + '</div>';
        if (moveFrom[k] && !unit) inner += '<div class="ghost ally move-from" title="' + esc(R.unitLabel(st, moveFrom[k]) + 'の元の位置（押すと戻る）') + '"></div>';
        if (soCell[k]) {   // 展示ステージ③: 魔法の形の輪郭（外側の辺だけ）と、術者に一番近いマスに「①火→」。重なった形は段ごとに内側へ、札は縦に並べる
          var soTags = '';
          soCell[k].forEach(function (sc) {
            inner += '<span class="so-line so-' + sc.magic + ' ' + sc.edges.join(' ') + (sc.planned ? ' planned' : '') + '" style="--sl:' + sc.lv + '"></span>';
            if (sc.first) soTags += '<span class="so-tag so-' + sc.magic + (sc.planned ? ' planned' : '') + '">' + (sc.n ? (ORDER_MARK[sc.n] || sc.n) : '') + esc(R.magicName(sc.magic)) + DIR_ARROW[sc.dir] + '</span>';
          });
          if (soTags) inner += '<span class="so-tags">' + soTags + '</span>';
        }
        if (nextAt[k]) {
          var nx = nextAt[k], ready = nx.h.shooters.length > 0;
          inner += '<span class="b-next' + (ready ? ' ready' : '') + '" style="--ndx:' + nx.dx.toFixed(2) + ';--ndy:' + nx.dy.toFixed(2) + '">' +
            '<b>あと一手' + (ready ? '！' : '') + '</b><span class="m">' + esc(R.magicName(nx.h.magic)) + '</span>→ ' + esc(nx.h.name) + '</span>';
        }
        if (unit) {
          inner += unitHtml(unit, st, {
            selected: (u && unit.id === u.id) || (app.editMode && unit.id === app.editPick),
            facing: (u && unit.id === u.id) ? app.plan.dir : null,
            warn: warn[unit.id],
            dmg: dmg[unit.id],
            next: !!nextReady[unit.id],
            order: stanceNo[unit.id] || 0
          });
        }

        var c = cellEls[y * n + x];
        var clsText = cls.join(' ');
        if (c.cls !== clsText) { c.el.className = clsText; c.cls = clsText; }
        if (c.html !== inner) { c.el.innerHTML = inner; c.html = inner; }
        if (c.lv !== lvHere) { if (lvHere) c.el.style.setProperty('--lv', lvHere); else c.el.style.removeProperty('--lv'); c.lv = lvHere; }
      }
    }

    // 動いたユニットを、前の位置からすべらせる
    if (animate) {
      Array.prototype.forEach.call(el.board.querySelectorAll('.unit[data-id]'), function (t) {
        var b = before[t.getAttribute('data-id')];
        if (!b) return;
        if (depth) {   // 奥行き: 立てた駒の向き（transform）は残したまま、盤面の上を translate ですべらせる
          var f = floorPos(t), fx = b.left - f.left, fy = b.top - f.top;
          if (Math.abs(fx) < 1 && Math.abs(fy) < 1) return;
          t.style.transition = 'none';
          t.style.translate = fx + 'px ' + fy + 'px';
          void t.offsetWidth;
          t.style.transition = 'translate .3s ease';
          t.style.translate = '';
          return;
        }
        var a = t.getBoundingClientRect();
        var dx = b.left - a.left, dy = b.top - a.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        t.style.transition = 'none';
        t.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
        void t.offsetWidth;
        t.style.transition = 'transform .3s ease';
        t.style.transform = '';
      });
    }
  }

  // サイドパネル: 中身が変わったときだけ作り直す
  var sideSig = '';
  function renderSide() {
    var st = app.state;
    var fc = forecastNow();
    var fcAll = forecastNow(true);
    var sig = JSON.stringify([app.editMode, app.busy, app.sel, app.plan, app.dirs, app.editTool, app.editPick, st.units, st.enemyActs, st.size, st.h, st.ex, st.spawn, st.result, st.mission, st.overrides, fc ? fc.enemies : null, fcAll ? fcAll.allies : null, fcAll ? fcAll.rushes : null, hintsNow(), storeVersion, B.turnMode,
      app.editMode && app.draft ? [app.draft.name, app.draft.texts] : null]);
    if (app.editMode) keepDraft();   // 作りかけを残す（同じなら書かない）
    if (sig === sideSig) return;
    sideSig = sig;
    if (app.editMode) renderEditPanel(); else renderPlayPanel(fc);
  }

  function planText(p, st) {
    var e = R.findUnit(st, p.id);
    if (!e) return '';
    if (p.cancelled) return '予告: ' + DIR_ARROW[p.dir] + ' ' + R.magicName(e.magic) + ' → 先に倒れるので発動しない';
    var out = [];
    (p.finishers || []).forEach(function (f) { out.push(f.name + '！'); });
    var hits = (p.damages || []).map(function (d) {
      var t = R.findUnit(st, d.id);
      return (t ? R.unitLabel(st, t) : d.id) + 'に' + d.amount + (d.dies ? '（倒れる）' : '');
    });
    if (hits.length) out.push(hits.join('、'));
    var changes = (p.tileChanges || []).length;
    if (!out.length) out.push(changes ? '自然が' + changes + 'マス変わる' : '何も起きない');
    return '予告: ' + DIR_ARROW[p.dir] + ' ' + R.magicName(e.magic) + ' → ' + out.join('／');
  }

  function renderPlayPanel(fc) {
    var st = app.state;
    var warn = {}, fa = forecastNow(true), npcIds = {};
    if (fa) fa.allies.forEach(function (p) { npcIds[p.id] = true; if (!shapeOnly()) (p.damages || []).forEach(function (d) { warn[d.id] = (warn[d.id] || 0) + d.amount; }); });   // 展示ステージ③: 構えのダメージは出さない
    if (fc) {
      fc.burn.forEach(function (b) { warn[b.id] = (warn[b.id] || 0) + b.amount; });
      fc.enemyDamage.forEach(function (d) { if (!npcIds[d.by]) warn[d.id] = (warn[d.id] || 0) + d.amount; });
    }
    // 味方（IMPROVE_controls 4-1）: アイコンだけ。押すと、盤面のその味方のマスを押したのと同じ（選ぶ＋左上にマスの情報）。
    //   魔法で構えた・待機した味方は薄く（選べない）。移動しただけなら薄くしない。構える味方は点線の丸（選べない。構えの中身は発動の順番に出る）。
    //   名前・HP・ようすは、押すと左上に出る。予告でダメージを受ける味方だけ、アイコンに赤い印（倒れるなら「!」）【仮】
    var icon = function (a, cls) {
      var w = warn[a.id], tip = R.unitLabel(st, a) + (w ? '　予告: ' + w + 'ダメージを受ける' + (w >= a.hp ? '（倒れる）' : '') : '');
      return '<button type="button" class="ally-icon' + cls + '" data-id="' + a.id + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '">' +
        '<span class="dot">' + esc(R.magicName(a.magic)) + '</span>' +
        (w ? '<span class="ai-warn' + (w >= a.hp ? ' dies' : '') + '">' + (w >= a.hp ? '!' : '-' + w) + '</span>' : '') + '</button>';
    };
    var al = R.controllableOf(st), npcs = R.alliesOf(st).filter(function (a) { return a.npc; });
    el.roster.innerHTML = al.length || npcs.length
      ? al.map(function (a) { return icon(a, (a.id === app.sel ? ' selected' : '') + (a.acted && !(simul() && a.stance) ? ' acted' : '')); }).join('') +   // 【一斉】薄いのは待機の味方だけ
        npcs.map(function (a) { return icon(a, ' npc'); }).join('')
      : '<p class="muted">' + (ADV_IN ? '倒れてしまった' : '味方がいません（エディットで置けます）') + '</p>';

    renderOrderPanel(fa);

    var en = R.enemiesOf(st);
    var plans = {};
    if (fc) fc.enemies.forEach(function (p) { plans[p.id] = p; });
    var marchTo = {};
    if (fc) (fc.marches || []).forEach(function (m) { marchTo[m.id] = m; });
    var rushTo = {};
    if (fa) (fa.rushes || []).forEach(function (r) { rushTo[r.id] = r; });
    var rushText = function (r) {
      if (r.reach) {
        var v = R.findUnit(st, r.village);
        var left = r.path.length - r.stop;
        return (v ? R.unitLabel(st, v) : '村') + 'へ走る' + (r.stop ? '（次に' + r.stop + 'マス）' : '') + (left ? '。あと' + left + 'マスで' : '。次の移動で') + '体当たり';
      }
      return '村への道がない' + (r.stop ? '（近くまで' + r.stop + 'マス走って待つ）' : '（その場で待つ）');
    };
    var html = en.map(function (e) {
      var note = (e.stuck ? '（泥沼: 次は移動できない）' : '') + (e.burn > 0 ? '（火傷: あと' + e.burn + '回）' : '');
      return '<div class="enemy-row"><span class="dot">' + esc(e.letter) + '</span><span>' + esc(e.name) + (e.stand === 'rush' ? ' ' : '（' + esc(R.magicName(e.magic)) + '）') + 'HP ' + e.hp + '/' + e.maxHp +
        (warn[e.id] ? ' <span class="danger">予告で -' + warn[e.id] + (warn[e.id] >= e.hp ? '（倒れる）' : '') + '</span>' : '') +
        '<span class="hpbar"><span style="width:' + Math.max(0, e.hp / e.maxHp * 100) + '%"></span></span> ' + DIR_ARROW[e.facing] + esc(note) + '</span>' +
        (rushTo[e.id] ? '<span class="plan">ターンの終わりに: ' + esc(rushText(rushTo[e.id])) + '</span>' : '') +
        (marchTo[e.id] ? '<span class="plan">ターンの終わりに ' + DIR_ARROW[marchTo[e.id].dir] + ' へ1マス進む' + (plans[e.id] ? '。そのまま撃つ' : '') + '</span>' : '') +
        (plans[e.id] ? '<span class="plan">' + esc(planText(plans[e.id], st)) + '</span>' : '') + '</div>';
    }).join('');
    html += '<p class="note' + (st.enemyActs ? ' x-more' : '') + '">' + (st.enemyActs ? '敵は行動する' : '確認用: 敵は動かない') + '設定（エディットで切り替え）</p>';   // いつもと違う（何もしない）ときだけ出したまま
    el.enemyList.innerHTML = en.length ? html : '<p class="muted">' + (ADV_IN ? 'もういない' : '敵がいません（エディットで置けます）') + '</p>';

    renderActPanel();
  }

  // 【一斉】発動の順番の一覧（行をドラッグで並べ替え。構える味方はステージで決めた番で動かせない）と、合体の予告
  function renderOrderPanel(fa) {
    if (!el.orderPanel) return;
    var st = app.state;
    // 展示モードでも出す（オーナー 11/03。前は展示では出さず、順番は「魔法」を押した順だった 10/31）
    //   外から突入したステージで味方が1人なら、並べる順番がないので出さない（12/26）
    if (!simul() || app.editMode || (ADV_IN && R.alliesOf(st).length <= 1)) { el.orderPanel.hidden = true; el.orderPanel.innerHTML = ''; return; }
    // 予告（fa）の並び ＝ 盤面の番号と同じ。選んでいる味方の、まだ確定していない構えも入る
    var list = (fa ? fa.allies : []).map(function (p) { return { p: p, a: R.findUnit(st, p.id) }; }).filter(function (x) { return x.a; });
    var mine = R.stanceList(st).filter(function (a) { return !a.npc; }).map(function (a) { return a.id; });
    var can = canControl();
    var rows = list.map(function (x, i) {
      var a = x.a, p = x.p, fixed = !!a.npc, k = mine.indexOf(a.id), planned = !fixed && k < 0;
      var res = p && !p.cancelled ? planText(p, st).replace(/^予告: /, '') : '';
      if (shapeOnly() && p) res = DIR_ARROW[p.dir] + ' ' + R.magicName(a.magic);   // 展示ステージ③: 何が起きるかは出さない
      var drag = !planned && !fixed && can && mine.length > 1;   // つかんで動かせる行
      return '<li class="order-row' + (fixed ? ' fixed' : '') + (drag ? ' draggable' : '') + (a.id === app.sel ? ' selected' : '') + '"' + (drag ? ' data-drag="' + a.id + '" title="ドラッグで順番を変える"' : '') + '>' +
        '<span class="o-no">' + (ORDER_MARK[i + 1] || (i + 1)) + '</span>' +
        '<span class="o-name"><b>' + esc(R.unitLabel(st, a)) + (planned ? '（選んでいる構え）' : '') + '</b>' + (res ? '<small>' + esc(res) + '</small>' : '') + '</span>' +
        (fixed ? '<span class="o-fixed">' + esc(a.fireAt ? ui('orderFixed', '動かせない') : ui('orderLast', '最後（動かせない）')) + '</span>' : drag ? '<span class="o-grip" aria-hidden="true">≡</span>' : '') +
        '</li>';
    }).join('');
    var combos = [];
    if (fa && !shapeOnly()) fa.allies.forEach(function (p) { (p.combos || []).forEach(function (c) { combos.push(comboText({ comboMagics: c.magics }) + ' → ' + finName(c.name) + '！'); }); });
    // 待機の味方（撃たない）: 欄の下に薄く。順番からは外れる（構えに戻すと最後に並ぶ）
    var shown = {};
    list.forEach(function (x) { shown[x.a.id] = true; });
    var waits = R.controllableOf(st).filter(function (a) { return a.acted && !a.stance && !shown[a.id]; }).map(function (a) {
      return '<li class="order-row waiting' + (a.id === app.sel ? ' selected' : '') + '"><span class="o-no">－</span><span class="o-name"><b>' + esc(R.unitLabel(st, a)) + '</b><small>' + esc(ui('orderWait', '待機（撃たない）')) + '</small></span></li>';
    }).join('');
    el.orderPanel.hidden = false;
    el.orderPanel.classList.toggle('x-more', !rows && !waits);   // 誰もいないときは、欄ごと隠す（x-more）
    el.orderPanel.innerHTML = '<h3>' + esc(ui('order', '発動の順番')) + '</h3>' +
      (rows ? '<ol class="order-list">' + rows + '</ol>' : '<p class="muted">みんな待機しています</p>') +
      (waits ? '<ul class="order-list order-waits">' + waits + '</ul>' : '') +
      (combos.length ? '<p class="order-combo">' + combos.map(esc).join('<br>') + '</p>' : '');
  }

  // 右下のコントローラー（IMPROVE_controls 5-1）: 十字の矢印（真ん中は「向き」）と「魔法」「待機」。
  //   だれを動かしているかは、右上の光っているアイコンで見る。撃てないときは、魔法ボタンに理由を書く（宝を持つ味方）
  function renderActPanel() {
    var u = canControl() ? selUnit() : null;
    el.actPanel.classList.toggle('off', !u);
    Array.prototype.forEach.call(el.actPanel.querySelectorAll('.dir'), function (b) {
      b.disabled = !u;
      b.classList.toggle('active', !!u && app.plan.dir === b.getAttribute('data-dir'));
    });
    var shootOk = !!u && R.canShoot(app.state, u);
    el.btnShoot.disabled = !shootOk;
    el.btnWait.disabled = !u;
    // 【一斉】今どちらなのか（構え／待機）をボタンの光り方で見せる（オーナー 11/03）
    el.btnShoot.classList.toggle('on', !!u && simul() && !!u.stance);
    el.btnWait.classList.toggle('on', !!u && simul() && u.acted && !u.stance);
    el.btnShoot.textContent = u && !shootOk ? ui('cantShoot', '宝を持つので撃てない') : simul() ? ui('stance', '構える') : ui('shoot', '撃つ');
    el.btnWait.textContent = ui('wait', '待機');
    el.dirCenter.textContent = ui('dirCenter', '向き');
  }

  var storeVersion = 0;
  // 前の保存（配置だけ）。段0で自分のステージに移すときだけ読む
  function storeGet() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return null; }
  }

  // エディット: カードのゴミ箱（絵文字はフォントで小さく灰色になるので、線で描く）
  var TRASH_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.8 9.5h6.4L12 4M6.6 6.5v4.5M9.4 6.5v4.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // エディット: 駒の一覧に出す短い名前（盤面の駒と同じ文字）
  function chipName(u) {
    if (u.side === 'object') return R.OBJECT_INFO[u.kind].name;
    if (u.side === 'ally') return R.magicName(u.magic);
    return u.stand === 'boss' ? 'ボス' : (u.stand === 'float' ? '取り巻き' : '敵') + u.letter;
  }
  // エディット: 選んだ1体の設定（魔法・向き・指示か動き方・HP）
  function unitCardHtml(st, u) {
    var id = u.id;
    var h = '<div class="u-card ' + u.side + '"><div class="u-card-head">' +
      '<span class="chip-piece ' + u.side + (u.side === 'object' ? ' ' + u.kind : '') + '">' + esc(chipName(u)) + '</span>' +
      '<b>' + esc(R.unitLabel(st, u)) + '</b><span class="muted">(' + u.x + ',' + u.y + ')</span>' +
      '<button type="button" class="u-del" data-uact="remove" data-id="' + id + '" title="消す（Delete）" aria-label="消す">' + TRASH_SVG + '</button></div>';
    if (u.side === 'object') return h + '<div class="u-card-row muted">HP ' + u.maxHp + '</div></div>';
    h += '<div class="u-card-row"><span class="lbl">魔法</span>';
    if (u.side === 'ally') {
      h += '<span class="u-magics">' + R.allyMagics(st).map(function (m) {
        return '<button type="button" class="ut-piece ally' + (u.magic === m ? ' active' : '') + '" data-uact="magic" data-v="' + m + '" data-id="' + id + '">' + esc(R.magicName(m)) + '</button>';
      }).join('') + '</span>';
    } else {
      h += '<select data-id="' + id + '" data-field="magic" aria-label="魔法">' + R.MAGICS.map(function (m) {
        return '<option value="' + m + '"' + (u.magic === m ? ' selected' : '') + '>' + R.magicName(m) + '</option>';
      }).join('') + '</select>';
    }
    h += '</div><div class="u-card-row"><span class="lbl">向き</span><span class="u-dirs">' + R.DIR_ORDER.map(function (d) {
      return '<button type="button" class="' + (u.facing === d ? 'active' : '') + '" data-uact="facing" data-v="' + d + '" data-id="' + id + '" title="' + R.DIRS[d].name + '（矢印キー）">' + DIR_ARROW[d] + '</button>';
    }).join('') + '</span></div>';
    if (u.side === 'ally') {
      h += '<div class="u-card-row"><span class="lbl">指示</span><select data-id="' + id + '" data-field="npc">' +
        '<option value=""' + (u.npc ? '' : ' selected') + '>プレイヤーが動かす</option>' +
        '<option value="1"' + (u.npc ? ' selected' : '') + '>構える味方（毎ターン今の向きで構えて撃つ）</option></select></div>';
      // 構える味方の発動の番（オーナー 11/15）。最後か、1番目〜味方の人数番目
      if (u.npc) {
        var nAl = Math.max(R.alliesOf(app.state).length, u.fireAt || 0);
        var fopts = ['<option value="0"' + (u.fireAt ? '' : ' selected') + '>最後</option>'];
        for (var fn = 1; fn <= nAl; fn++) fopts.push('<option value="' + fn + '"' + (u.fireAt === fn ? ' selected' : '') + '>' + (fn === 1 ? '最初（1番目）' : fn + '番目') + '</option>');
        h += '<div class="u-card-row"><span class="lbl">発動の番</span><select data-id="' + id + '" data-field="fireAt" title="一斉に発動するとき、何番目に撃つか">' + fopts.join('') + '</select></div>';
      }
    } else {
      h += '<div class="u-card-grid">' + Object.keys(R.PERSONA).map(function (f) {
        var label = { aim: '狙い', avoid: '避ける', cross: '越える', stand: '動き', wake: '気づく', pace: '歩み' }[f] || f;
        return '<span class="lbl">' + label + '</span><select data-id="' + id + '" data-field="' + f + '">' + Object.keys(R.PERSONA[f]).map(function (v) {
          return '<option value="' + v + '"' + (u[f] === v ? ' selected' : '') + '>' + esc(R.PERSONA[f][v]) + '</option>';
        }).join('') + '</select>';
      }).join('') +
        '<span class="lbl">HP</span><span><input type="number" class="hp-in" min="1" max="999" step="1" data-id="' + id + '" data-field="hp" value="' + (u.hpBase || u.maxHp) + '">' +
        (u.size > 1 ? ' <span class="muted">体 ' + u.size + '×' + u.size + '</span>' : '') +
        (u.body ? ' <span class="muted">' + (u.body === 'float' ? '浮いている' : esc(u.body)) + '</span>' : '') + '</span></div>';
    }
    return h + '</div>';
  }

  function renderEditPanel() {
    var st = app.state;
    el.tilePalette.innerHTML = R.TILES.map(function (t) {
      var k = 'tile:' + t;
      return '<button type="button" class="' + (app.editTool === k ? 'active' : '') + '" data-tool="' + k + '">' +
        '<span class="swatch t-' + t + '">' + esc(R.TILE_INFO[t].label) + '</span>' + esc(R.TILE_INFO[t].name) + '</button>';
    }).join('');
    // ユニットの道具（オーナー 10/30）: 味方は魔法ごとの駒、敵は1つ（魔法はカードで変える）。選ぶ・動かす・消すは盤面の駒とカードで
    var tb = function (tool, cls, label, title) {
      return '<button type="button" class="' + cls + (app.editTool === tool ? ' active' : '') + '" data-tool="' + tool + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + label + '</button>';
    };
    el.unitTools.innerHTML =
      '<div class="ut-row"><span class="ut-label">味方</span>' + R.allyMagics(st).map(function (m) {
        return tb('ally:' + m, 'ut-piece ally', esc(R.magicName(m)), '味方「' + R.magicName(m) + '」を置く');
      }).join('') + '</div>' +
      '<div class="ut-row"><span class="ut-label">敵</span>' + tb('enemy', 'ut-piece enemy', '敵', '敵を置く（魔法・動き方は置いたあとカードで）') + '</div>';
    // 勝ち方（ルールにある決まりから選ぶ）。足りない置きものがあれば書いておく
    var win = SIO.winOf(R, st);
    el.winSelect.innerHTML = SIO.WINS.map(function (w) {
      return '<option value="' + w.id + '"' + (w.id === win ? ' selected' : '') + '>' + esc(w.name) + '</option>';
    }).join('');
    el.winTurnsLabel.hidden = win !== 'defense';
    if (document.activeElement !== el.winTurns) el.winTurns.value = SIO.turnsOf(R, st);
    var mi = st.mission || {}, lack = [];
    if (win === 'boss' && !R.enemiesOf(st).some(function (e) { return e.stand === 'boss'; })) lack.push('動きが「ボス」の敵がいない（どれか1体を倒しただけで勝ちになる）');
    if (win === 'defense' && !R.objectsOf(st, 'village').length) lack.push('村がない');
    if (win === 'escort' && !R.objectsOf(st, 'wagon').length) lack.push('トロッコがない');
    if ((win === 'escort' || win === 'reach') && !(mi.goal || []).length) lack.push('ゴールがない');
    if (win === 'retrieve' && !mi.treasure) lack.push('宝がない');
    if (win === 'retrieve' && !(mi.exit || []).length) lack.push('帰り口がない');
    if (!R.controllableOf(st).length) lack.push('動かせる味方がいない');
    el.winNote.textContent = (win === 'boss' && st.ex && st.ex.spawn ? '取り巻きが湧く（③の決まり）。' : '') +
      (st.spawn ? '増援が (' + st.spawn.x + ',' + st.spawn.y + ') から出る（②の決まり）。' : '') +
      (lack.length ? '足りない: ' + lack.join('・') : '');
    var mtools = [['obj:village', '村を置く'], ['obj:wagon', 'トロッコを置く'], ['mark:goal', 'ゴール'], ['treasure', '宝を置く'], ['mark:exit', '帰り口']];
    el.missionTools.innerHTML = mtools.map(function (t) {
      return '<button type="button" class="' + (app.editTool === t[0] ? 'active' : '') + '" data-tool="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    // 置いた駒の一覧（押すと選ぶ）と、選んだ1体の設定のカード
    var pick = app.editPick && R.findUnit(st, app.editPick);
    if (!pick) app.editPick = null;
    el.unitList.innerHTML = (st.units.length ? '<div class="u-chips">' + st.units.map(function (u) {
      return '<button type="button" class="u-chip ' + u.side + (pick && u.id === pick.id ? ' on' : '') + '" data-pick="' + u.id + '" title="' + esc(R.unitLabel(st, u)) + '">' +
        '<span class="chip-piece ' + u.side + (u.side === 'object' ? ' ' + u.kind : '') + '">' + esc(chipName(u)) + '</span>' +
        (u.side === 'object' ? '' : '<span class="chip-dir">' + DIR_ARROW[u.facing] + '</span>') + '</button>';
    }).join('') + '</div>' : '<p class="muted">ユニットがいません</p>') +
      (pick ? unitCardHtml(st, pick) : st.units.length ? '<p class="u-card-empty">駒をクリックすると、ここで魔法・向き・動き方を変えられる</p>' : '');
    if (st.overrides) {
      el.unitList.innerHTML += '<p class="note">このシナリオだけの数値（JSON の overrides）: ' +
        esc(Object.keys(st.overrides).map(function (p) { return setLabel(p, st.overrides[p]); }).join('・')) + '</p>';
    }
    el.enemyStill.checked = !st.enemyActs;
    if (document.activeElement !== el.boardW) el.boardW.value = st.size;
    if (document.activeElement !== el.boardH) el.boardH.value = R.rowsOf(st);

    // ステージの名前とやり直しのヒント（打っている途中の欄は書き換えない）。会話の窓の文の欄はなくした（オーナー 10/31）
    var d = app.draft, tx = d.texts, hint = tx.hint || {};
    var put = function (e, v) { if (document.activeElement !== e && e.value !== v) e.value = v; };
    put(el.saveName, d.name);
    if (document.activeElement !== el.saveDiff) el.saveDiff.value = d.tut ? 'tutorial' : d.difficulty || '';
    el.saveDiff.disabled = !!d.tut;   // チュートリアルの難易度は、いつも「チュートリアル」
    el.stageSaveNote.textContent = d.tut ? '「チュートリアルに保存する」を押すまで変わらない' : '直すたびに自動で残る';
    put(el.txGoal, tx.goal || '');
    put(el.txHintSimul, hint.simul || '');
    put(el.txHintSingle, hint.single || '');
    // 会話（まえげき・あとげき）: 盤面（エディットの状態）が持っている
    var talk = st.talk || {}, CH = window.CHARS || {};
    put(el.txTalkBefore, SIO.talkToText(talk.before, CH));
    put(el.txTalkAfter, SIO.talkToText(talk.after, CH));
    var names = Object.keys(CH).map(function (id) { return CH[id].name; }).join('・');
    if (el.talkChars.textContent !== names) el.talkChars.textContent = names;
  }

  // 押したマスの情報（オーナー 10/30・IMPROVE_controls 3-2）: いつも2行。盤面が変わったら今の中身で出し直す
  //   1行目: 地形の絵・名前・印（通れない・入ると止まる・ゴール・帰り口・宝）。2行目: 駒の絵・名前・HP・ようす（いなければ空ける）。
  //   印・ようすは短い文のまま並べ、並びきらない分は切る（高さは変えない。盤面をずらさないため）。座標・魔法・向きは出さない
  function renderCellInfo() {
    var box = el.cellInfo;
    box.hidden = app.editMode;
    var st = app.state, c = app.info;
    box.className = 'cell-info';
    if (!c || !R.inBounds(st, c[0], c[1])) {
      box.classList.add('empty');
      box.innerHTML = '<div class="ci-row">' + esc(ui('cellInfoIdle', 'マスを押すと、ここにそのマスの情報')) + '</div><div class="ci-row"></div>';
      return;
    }
    var x = c[0], y = c[1], tile = R.getTile(st, x, y), mi = st.mission || {}, tags = [];
    if (!R.TILE_INFO[tile].passable) tags.push('通れない');
    if (tile === 'mud' || tile === 'hill') tags.push('入ると止まる');
    if (R.inCells(mi.goal, x, y)) tags.push('ゴール');
    if (R.inCells(mi.exit, x, y)) tags.push('帰り口');
    if (mi.treasure && mi.treasure[0] === x && mi.treasure[1] === y) tags.push('宝');
    var tagHtml = function (list) { return list.filter(Boolean).map(function (t) { return '<span class="ci-tag">' + esc(t) + '</span>'; }).join(''); };
    var u = R.unitAt(st, x, y), unit = '';
    if (u && u.side === 'object') {
      unit = '<span class="ci-piece obj">' + esc(R.OBJECT_INFO[u.kind].name.charAt(0)) + '</span><b>' + esc(R.unitLabel(st, u)) + '</b><span>HP ' + u.hp + '</span>';
    } else if (u) {
      var state = [];
      if (u.side === 'ally' && !u.npc && !st.result) state.push(u.stance ? '構えた' : u.acted ? '待機' : u.moved ? '移動した' : '');   // 決着のあとは出さない（発動した味方が「待機」に見えないように）
      if (u.stuck) state.push('泥沼で休み');
      if (mi.carrier === u.id) state.push('宝を持つ');
      if (u.burn > 0) state.push('火傷');
      var mark = u.side === 'enemy' ? u.letter : R.magicName(u.magic);
      unit = '<span class="ci-piece ' + u.side + (u.npc ? ' npc' : '') + '">' + esc(mark) + '</span><b>' + esc(R.unitLabel(st, u)) + '</b>' +
        '<span>HP ' + u.hp + '/' + u.maxHp + '</span>' + tagHtml(state);
    }
    box.innerHTML = '<div class="ci-row"><span class="ci-tile t-' + tile + '"></span><b>' + esc(R.TILE_INFO[tile].name) + '</b>' + tagHtml(tags) + '</div>' +
      '<div class="ci-row' + (u ? ' ' + u.side : '') + '">' + unit + '</div>';
  }

  function renderHint() {
    var st = app.state;
    var h = el.hint;
    h.className = 'hint';
    h.title = '';
    // 遊んでいるときは、ここに文字を出さない（オーナー 11/15「みんな構えている…・緑のマスを押すと…のところ、いらない。ここに表示される文字が一つもいらない」）。
    //   場所はそのまま空けておく（盤面がずれないように）。エディット中の道具の案内だけは出す
    if (!app.editMode) { if (h.textContent) h.textContent = ''; return; }
    if (app.message && app.message.until > Date.now()) {
      h.textContent = app.message.text;
      h.classList.add('warn');
      return;
    }
    if (app.busy) { h.textContent = '処理中…'; h.classList.add('busy'); return; }   // 盤面のクリックでは飛ばさない（キーはおまけで飛ばせる。IMPROVE_controls 2章）
    if (st.result && !app.editMode) {
      // チュートリアルのクリア・負けの文（texts.js）があればそれ、なければルールの文
      var stx = stageTexts(st.stage), own = stx && (st.result === 'win' ? stx.win : stx.lose);
      h.textContent = own || st.resultText || (st.result === 'win' ? '勝利！ 敵を全員倒しました' : '敗北… 味方が全員倒れました');
      if (own && st.resultText) h.title = st.resultText;
      if (app.exNextGo) h.textContent += '　' + ui('exNext', '右下の「次へ」で先へ進む');   // 展示: クリアしたら右下の「次へ」
      h.classList.add('result');
      return;
    }
    if (app.editMode) {
      var tool = app.editTool;
      var off = '（道具をもう一度押すとやめる）';
      if (tool.indexOf('tile:') === 0) h.textContent = 'マスをクリック（ドラッグ）で「' + R.TILE_INFO[tool.slice(5)].name + '」を塗る。駒のマスは、となりからドラッグで塗れる';
      else if (tool === 'pick') h.textContent = app.editPick ? '駒をドラッグで動かす・矢印キーで向き・ゴミ箱か Delete で消す' : '駒をクリックで選ぶ・ドラッグで動かす。右で置くものを選ぶと、マスに置ける';
      else if (tool.indexOf('ally:') === 0) h.textContent = '味方「' + R.magicName(tool.slice(5)) + '」を置くマスをクリック' + off;
      else if (tool.indexOf('obj:') === 0) h.textContent = '「' + R.OBJECT_INFO[tool.slice(4)].name + '」を置くマスをクリック' + off;
      else if (tool.indexOf('mark:') === 0) h.textContent = '「' + (tool === 'mark:goal' ? 'ゴール' : '帰り口') + '」の印をつけるマスをクリック（もう一度で外す）';
      else if (tool === 'treasure') h.textContent = '宝を置くマスをクリック（1つだけ。置き直すと移る）';
      else h.textContent = '敵を置くマスをクリック' + off;
      return;
    }
    var u = selUnit();
    if (!u) {
      if (R.sealReady(st)) { h.textContent = ui('sealReady', '村への道をふさいだ！ 右下の「クリアする」を押す'); h.classList.add('ready'); return; }   // ステージ②
      // 【一斉】全員構えたら発動へ
      if (simul() && R.controllableOf(st).length && R.allAlliesActed(st)) { h.textContent = ui('readyToFire', '全員構えた。右下の「発動」を押す'); h.classList.add('ready'); return; }
      h.textContent = ui('pickAlly', '味方をクリックして選ぶ'); h.classList.add('guide'); return;   // 操作の案内
    }
    h.textContent = simul() ? ui('guideSimul') : ui('guideSingle');
    h.classList.add('guide');
  }

  // ---------------------------------------------------------------
  // 入力
  // ---------------------------------------------------------------
  function cellFrom(e) {
    var t = e.target;
    if (!t || !t.closest || !el.board.contains(t)) return null;
    // 奥行きの見た目: 自然（山・丘の高さ、崖、印）も駒（キャラの絵）も押す判定を持たない。押した所の真下の、平らな盤のマス
    //   （オーナー 11/15「キャラに当たり判定いらない。マスにほしい」）
    if (viewNow() === 'depth' && typeof e.clientX === 'number') return flatCellAt(e.clientX, e.clientY);
    var c = t.closest('[data-x]');
    if (!c || !el.board.contains(c)) return null;
    return { x: Number(c.getAttribute('data-x')), y: Number(c.getAttribute('data-y')) };
  }
  // 画面の点 → 傾けた盤（高さ0の面）のマス。盤の四すみに小さな印を置いて画面の位置を測り、
  //   四すみの対応（射影）を逆にたどって、盤の上の位置にする。そこからマスの並び（余白・すき間）で何列・何行か
  function flatCellAt(px, py) {
    var b = el.board, q = [[0, 0], [100, 0], [100, 100], [0, 100]].map(function (p) {
      var m = document.createElement('span');
      m.style.cssText = 'position:absolute;width:0;height:0;padding:0;border:0;pointer-events:none;left:' + p[0] + '%;top:' + p[1] + '%';
      b.appendChild(m);
      var r = m.getBoundingClientRect();
      b.removeChild(m);
      return [r.left, r.top];
    });
    // 単位の正方形 → 四すみ（Heckbert の式）
    var x0 = q[0][0], y0 = q[0][1], x1 = q[1][0], y1 = q[1][1], x2 = q[2][0], y2 = q[2][1], x3 = q[3][0], y3 = q[3][1];
    var dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    var det = dx1 * dy2 - dx2 * dy1, g = 0, h = 0;
    if (Math.abs(dx3) + Math.abs(dy3) > 1e-6 && Math.abs(det) > 1e-9) { g = (dx3 * dy2 - dx2 * dy3) / det; h = (dx1 * dy3 - dx3 * dy1) / det; }
    var a = x1 - x0 + g * x1, bb = x3 - x0 + h * x3, d = y1 - y0 + g * y1, ee = y3 - y0 + h * y3;
    // 逆: (a - g X) u + (bb - h X) v = X - x0、(d - g Y) u + (ee - h Y) v = Y - y0
    var A = a - g * px, B = bb - h * px, C = d - g * py, D = ee - h * py, den = A * D - B * C;
    if (Math.abs(den) < 1e-9) return null;
    var u = ((px - x0) * D - B * (py - y0)) / den, v = (A * (py - y0) - C * (px - x0)) / den;
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    var cs = getComputedStyle(b), n = Number(b.getAttribute('data-n')) || cellEls.length, rows = Math.round(cellEls.length / n);
    var W = b.clientWidth, H = b.clientHeight, padL = parseFloat(cs.paddingLeft) || 0, padT = parseFloat(cs.paddingTop) || 0;
    var gx = parseFloat(cs.columnGap) || 0, gy = parseFloat(cs.rowGap) || 0;
    var cw = (W - padL - (parseFloat(cs.paddingRight) || 0) - (n - 1) * gx) / n, ch = (H - padT - (parseFloat(cs.paddingBottom) || 0) - (rows - 1) * gy) / rows;
    var col = Math.floor((u * W - padL + gx / 2) / (cw + gx)), row = Math.floor((v * H - padT + gy / 2) / (ch + gy));
    return { x: Math.max(0, Math.min(n - 1, col)), y: Math.max(0, Math.min(rows - 1, row)) };
  }

  el.board.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 || app.replay) return;
    var c = cellFrom(e);
    if (!c) return;
    e.preventDefault();
    if (app.editMode) {
      app.stroke = { pushed: false };
      applyEdit(c.x, c.y, false);
    } else {
      onPlayClick(c.x, c.y);
    }
  });
  el.board.addEventListener('pointerover', function (e) {
    var c = cellFrom(e);
    if (c && app.editMode && app.stroke && (e.buttons & 1)) applyEdit(c.x, c.y, true);
  });
  window.addEventListener('pointerup', function () { app.stroke = null; });
  // 盤面の外を押しても、選ぶのをやめる（オーナー 10/31）。右下の欄（十字・魔法・待機・右下のボタン）・味方のアイコン・ほかのボタンや欄は除く
  document.addEventListener('pointerdown', function (e) {
    var t = e.target;
    if (!app.sel || app.editMode || app.home || app.replay || e.button !== 0 || !t.closest) return;
    //   もう画面にない所: 盤面で押した駒が、その場で描き直されたとき（奥行きの見た目では、立てた駒そのものを押せる）
    if (!t.isConnected || el.board.contains(t) || t.closest('#ctrlPanel, #roster, button, input, select, textarea, label, .howto-dialog')) return;
    deselect();
  });

  // ボタンを押したらフォーカスを外す（Enter で押し直されないように）
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (b) setTimeout(function () { b.blur(); }, 0);
  });

  // 味方のアイコンは、盤面のその味方のマスを押したのと同じ（IMPROVE_controls 4-1）
  el.roster.addEventListener('click', function (e) {
    var b = e.target.closest('[data-id]');
    var u = b && R.findUnit(app.state, b.getAttribute('data-id'));
    if (u) onPlayClick(u.x, u.y);
  });
  el.actPanel.addEventListener('click', function (e) {
    var d = e.target.closest('.dir');
    if (d) setDir(d.getAttribute('data-dir'));
  });
  el.btnShoot.addEventListener('click', function () { doAct(true); });
  el.btnWait.addEventListener('click', function () { doAct(false); });
  el.btnGo.addEventListener('click', goPress);
  el.btnUndo.addEventListener('click', undo);
  el.btnReset.addEventListener('click', reset);
  el.btnEdit.addEventListener('click', function () { setEditMode(!app.editMode); });
  el.btnEditDone.addEventListener('click', function () { setEditMode(false); });
  // 発動の順番: 行をつかんで上下に動かし、離した所の順番にする（構える味方の行・選んでいる構えの行は動かない）
  if (el.orderPanel) (function () {
    var drag = null;
    var rowsOf = function () { return Array.prototype.slice.call(el.orderPanel.querySelectorAll('.order-list:not(.order-waits) > .order-row[data-drag]')); };
    el.orderPanel.addEventListener('pointerdown', function (e) {
      var row = e.target.closest && e.target.closest('.order-row[data-drag]');
      if (!row || e.button > 0) return;
      e.preventDefault();
      drag = { row: row, id: row.getAttribute('data-drag'), y: e.clientY, moved: false };
      row.classList.add('dragging');
      try { row.setPointerCapture(e.pointerId); } catch (x) { /* つかめなくても、window で追う */ }
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (Math.abs(e.clientY - drag.y) > 4) drag.moved = true;
      // 指より下にある最初の行（動かせる行の中で）の前へ。なければ動かせる行の最後へ
      var rows = rowsOf(), list = drag.row.parentNode;
      var before = rows.filter(function (x) { if (x === drag.row) return false; var r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; })[0] || null;
      if (before) { if (before !== drag.row.nextElementSibling) list.insertBefore(drag.row, before); }
      else { var last = rows.filter(function (x) { return x !== drag.row; }).pop(); if (last && last.nextElementSibling !== drag.row) list.insertBefore(drag.row, last.nextSibling); }
    });
    var end = function () {
      if (!drag) return;
      var d = drag;
      drag = null;
      d.row.classList.remove('dragging');
      reorderTo(d.id, rowsOf().indexOf(d.row));
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  })();

  // 遊び方（texts.js の操作の案内。ターンの形に合う行だけ）。初めて開いたときに1回だけ自動で出す（閉じたら覚える）
  var HOWTO_KEY = 'caffilia-howto-seen';
  function renderHowto() {
    el.howtoTitle.textContent = ui('howtoTitle', 'あそびかた');
    el.howtoClose.textContent = ui('howtoStart', 'はじめる');
    // 「見出し：中身」の行は、見出しを太く（IMPROVE_controls 7-1）
    el.howtoList.innerHTML = ((TX().ui || {}).howto || []).filter(modeOk).map(function (l) {
      var m = /^([^：]{1,8})：(.*)$/.exec(l.text);
      return '<li>' + (m ? '<b>' + esc(m[1]) + '</b>：' + esc(m[2]) : esc(l.text)) + '</li>';
    }).join('');
  }
  function setHowto(on) {
    el.howto.hidden = !on;
    if (on) el.howtoClose.focus();
    else { try { window.localStorage.setItem(HOWTO_KEY, '1'); } catch (e) { /* 覚えられなくても遊べる */ } }
  }
  el.btnHowto.addEventListener('click', function () { setHowto(true); el.btnHowto.blur(); });
  el.howtoClose.addEventListener('click', function () { setHowto(false); });
  el.howto.addEventListener('click', function (e) { if (e.target === el.howto) setHowto(false); });
  el.howto.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); setHowto(false); }
  });
  renderHowto();
  app.simul = simul;
  app.modeOk = modeOk;

  function onToolClick(e) {
    var b = e.target.closest('[data-tool]');
    if (!b) return;
    var t = b.getAttribute('data-tool');
    app.editTool = app.editTool === t ? 'pick' : t;   // 持っている道具をもう一度押すと、道具なし（駒を選ぶ・動かすだけ）
    render();
  }
  el.tilePalette.addEventListener('click', onToolClick);
  el.unitTools.addEventListener('click', onToolClick);
  el.missionTools.addEventListener('click', onToolClick);
  // 勝ち方（ボスの決まりを外すときは中身を覚えておき、ボスに戻したら使う）
  function applyWin() {
    var st = app.state;
    if (st.ex) app.draft.exKeep = SIO.keepEx(R, st);   // 外すボスの決まりと、ミッションの条件を覚えておく
    pushHistory();
    app.state = SIO.setWin(R, st, el.winSelect.value, el.winTurns.value, app.draft.exKeep);
    render();
  }
  el.winSelect.addEventListener('change', applyWin);
  el.winTurns.addEventListener('change', applyWin);
  el.unitList.addEventListener('change', function (e) {
    var s = e.target.closest('select, input');
    if (!s) return;
    var id = s.getAttribute('data-id');
    var field = s.getAttribute('data-field');
    if (!field) return;
    var res = field === 'magic' ? R.editSetMagic(app.state, id, s.value)
      : field === 'facing' ? R.editSetFacing(app.state, id, s.value)
      : field === 'npc' ? R.editSetNpc(app.state, id, !!s.value)
      : field === 'fireAt' ? R.editSetFireAt(app.state, id, Number(s.value))
      : field === 'hp' ? SIO.setHp(R, app.state, id, s.value)
      : R.editSetPersona(app.state, id, field, s.value);
    if (res.ok) { pushHistory(); app.state = res.state; render(); } else { say(res.error); sideSig = ''; render(); }
  });
  // 駒の一覧を押すと選ぶ。カードの魔法・向き・消す
  el.unitList.addEventListener('click', function (e) {
    var b = e.target.closest('[data-pick], [data-uact]');
    if (!b) return;
    if (b.hasAttribute('data-pick')) { app.editPick = b.getAttribute('data-pick'); render(); return; }
    editUnitAct(b.getAttribute('data-uact'), b.getAttribute('data-id'), b.getAttribute('data-v'));
  });
  function editUnitAct(act, id, v) {
    var u = R.findUnit(app.state, id);
    if (!u || (act === 'magic' && u.magic === v) || (act === 'facing' && u.facing === v)) return;
    var res = act === 'magic' ? R.editSetMagic(app.state, id, v)
      : act === 'facing' ? R.editSetFacing(app.state, id, v)
      : act === 'remove' ? R.editRemoveUnit(app.state, u.x, u.y) : null;
    if (!res) return;
    if (!res.ok) { say(res.error); return; }
    pushHistory();
    app.state = res.state;
    if (act === 'remove') app.editPick = null;
    render();
  }
  // 確認用: 敵を動かさない（ふつうは動く。オーナー 10/30）
  el.enemyStill.addEventListener('change', function () {
    pushHistory();
    app.state = R.editSetEnemyActs(app.state, !el.enemyStill.checked).state;
    render();
  });
  // 盤面の横・縦。置いた物は同じ位置のまま（はみ出した物は外す）
  el.btnResize.addEventListener('click', function () {
    var r = SIO.resize(R, app.state, el.boardW.value, el.boardH.value);
    pushHistory();
    app.state = r.state;
    say('盤面を 横' + r.state.size + '×縦' + R.rowsOf(r.state) + ' にしました' + (r.dropped ? '（はみ出した ' + r.dropped + 'つを外した）' : ''));
    render();
  });
  el.btnClearTiles.addEventListener('click', function () {
    var s = R.clone(app.state);
    for (var i = 0; i < s.tiles.length; i++) s.tiles[i] = 'empty';
    pushHistory();
    app.state = s;
    render();
  });

  // ステージの名前とやり直しのヒント（欄を離れたら入る。1手戻すで戻せる）。自分のステージの中で名前が重なる変え方は受け付けない
  el.saveName.addEventListener('change', function () {
    var v = el.saveName.value.trim().replace(/^my:/, '');
    if (!v || v === app.draft.name) { el.saveName.value = app.draft.name; return; }
    if (!app.draft.tut && (stageStore() || {})[v]) { say('「' + v + '」は自分のステージにもうあります。ほかの名前にしてください'); el.saveName.value = app.draft.name; return; }
    pushHistory();
    app.draft.name = v;
    render();
  });
  // 難易度（オーナー 11/03。IMPROVE_ステージ一覧 段1）
  el.saveDiff.innerHTML = '<option value="">なし</option>' + SIO.DIFFICULTIES.map(function (d) { return '<option value="' + d.id + '">' + esc(d.name) + '</option>'; }).join('');
  el.saveDiff.addEventListener('change', function () {
    var v = el.saveDiff.value;
    if (!app.draft || v === (app.draft.difficulty || '')) return;
    pushHistory();
    app.draft.difficulty = v;
    render();
  });
  // 会話（まえげき・あとげき）の欄: 書きかえたら、盤面（エディットの状態）の talk に入れる。「見る」は、今の欄の中身をその場で流す
  [['txTalkBefore', 'before', 'btnTalkBefore'], ['txTalkAfter', 'after', 'btnTalkAfter']].forEach(function (p) {
    var read = function () { return SIO.textToTalk(el[p[0]].value, window.CHARS || {}); };
    el[p[0]].addEventListener('change', function () {
      if (!app.editMode) return;
      var lines = read(), cur = (app.state.talk && app.state.talk[p[1]]) || [];
      if (JSON.stringify(lines) === JSON.stringify(cur)) return;
      pushHistory();
      app.state = SIO.setTalk(R, app.state, p[1], lines);
      render();
    });
    el[p[2]].addEventListener('click', function () {
      var t = {}; t[p[1]] = read();
      if (!app.talk || !app.talk.preview(p[1], t)) say(p[1] === 'before' ? 'まえげきの文がまだありません' : 'あとげきの文がまだありません');
    });
  });
  el.btnTalkForget.addEventListener('click', function () { if (app.talk) { app.talk.forget(); say('会話の「見たしるし」を消しました'); } });
  // 一言（盤面の上の枠に出る、このステージで何をすればいいか）
  el.txGoal.addEventListener('change', function () {
    var t = app.draft.texts, v = el.txGoal.value.trim();
    if ((t.goal || '') === v) return;
    pushHistory();
    t.goal = v;
    render();
  });
  [['txHintSimul', 'simul'], ['txHintSingle', 'single']].forEach(function (p) {
    el[p[0]].addEventListener('change', function () {
      var t = app.draft.texts;
      if ((t.hint[p[1]] || '') === el[p[0]].value) return;
      pushHistory();
      t.hint[p[1]] = el[p[0]].value;
      render();
    });
  });

  // 保存ボタンはない（直すたびに自分のステージに自動で残る。IMPROVE_v3 段0）。開く・消す・新しく作るは、開発の最初の画面から（段2）
  el.btnTestPlay.addEventListener('click', function () { setEditMode(false); });
  // 新しいステージ: 作り始めた時点で、自分のステージが1つ増える。味方3人（初期の魔法）と敵1体から（R.createState の初めの形）
  function newStage(size) { return { state: R.createState({ size: size }), name: '新しいステージ', texts: null }; }

  // ---------------------------------------------------------------
  // 共有（IMPROVE_v3 段4）: みんなのステージと展示の並びを Cloudflare（今の公開先）に置く。置き場所のプログラムは tools/stage_worker.mjs
  //   http(s) で開いたときは同じところの /api/（公開した版・手元の tests/serve.js）、ファイルから開いたとき（file://）は公開先の /api/。
  //   ネットにつながっていないときは、共有する・展示の並びは押せない。展示モードはチュートリアル①②③だけになる
  // ---------------------------------------------------------------
  var SITE_API = 'https://caffilia-jkwzvlbc7.kate108superstar.workers.dev/api/';
  var API = window.CAFILIA_API || (/^https?:$/.test(window.location.protocol) ? '/api/' : SITE_API);
  var NET_MS = 8000;   // これより待っても答えがなければ、つながっていないことにする
  app.shared = { ok: false, loaded: false, stages: {}, lineup: null, trash: null, settings: null, hasSettings: false, plays: {}, hasPlays: false, tutorials: null, hasTutorials: false, order: {}, hasOrder: false, chars: null, hasChars: false, why: '' };
  function api(method, path, body) {
    return new Promise(function (resolve) {
      var done = false, finish = function (r) { if (!done) { done = true; resolve(r); } };
      setTimeout(function () { finish({ ok: false, offline: true }); }, NET_MS);
      try {
        fetch(API + path, { method: method, cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined })
          .then(function (r) {
            return r.json().then(function (j) { return { ok: r.ok && !!j && j.ok !== false, status: r.status, data: j }; }, function () { return { ok: false, status: r.status, data: null }; });
          })
          .then(finish, function () { finish({ ok: false, offline: true }); });
      } catch (e) { finish({ ok: false, offline: true }); }
    });
  }
  function netWhy(res) {
    return res.offline ? 'ネットにつながっていません' : '共有の置き場所につながりません' + (res.data && res.data.error ? '（' + res.data.error + '）' : res.status ? '（' + res.status + '）' : '');
  }
  // みんなのステージと展示の並びを読み直す
  function fetchShared() {
    return api('GET', 'all').then(function (res) {
      // trash: ゴミ箱（ゴミ箱のない古い置き場所では null。そのときは「消す」は今までどおり完全に消す）
      // plays: プレイ集の記録（チュートリアル・みんなのステージの分。オーナー 11/10）。記録を置けない古い置き場所では hasPlays が false
      app.shared = res.ok ? { ok: true, loaded: true, stages: res.data.stages || {}, lineup: res.data.lineup || null, trash: res.data.trash || null,
          settings: res.data.settings || null, hasSettings: res.data.settings !== undefined, plays: res.data.plays || {}, hasPlays: res.data.plays !== undefined,
          tutorials: res.data.tutorials || null, hasTutorials: res.data.tutorials !== undefined,
          order: res.data.order || {}, hasOrder: res.data.order !== undefined,
          chars: res.data.chars || null, hasChars: res.data.chars !== undefined, why: '' }
        : { ok: false, loaded: true, stages: {}, lineup: null, trash: null, settings: null, hasSettings: false, plays: {}, hasPlays: false, tutorials: null, hasTutorials: false, order: {}, hasOrder: false, chars: null, hasChars: false, why: netWhy(res) };
      applyTutorials();   // チュートリアル: 置き場所にあればその中身、つながらなければこのブラウザの控え、控えもなければコードの①②③
      // 設定: 置き場所にあれば（まだ誰も保存していなければ元の色と名前）当てて、このブラウザにも写す。設定の画面で直している間は当てない
      if (app.shared.hasSettings && !(app.home && app.homeView === 'settings')) {
        if (CS) CS.cacheSet(app.shared.settings);
        applySettings(app.shared.settings);
        if (!app.home) render();
      }
      applyChars();
      // チュートリアルがまだ置かれていない置き場所には、コードの①②③を最初の中身として一度だけ置く（開発モードだけ）
      if (!EXHIBIT && app.shared.hasTutorials && !app.shared.tutorials) return seedTutorials();
      return app.shared;
    });
  }
  // ---------------------------------------------------------------
  // チュートリアルをデータにする（オーナー 11/12）: 中身（盤面の定義と文）は、みんなのステージと同じ形 { def, texts } で共有の置き場所に置く。
  //   コードの①②③（rules.js の TUTORIALS と texts.js の stages）は、最初の中身（一度だけ置く）と、控えもないときに出すもの。
  //   つながっているときに読んだ中身は、このブラウザに控えておく（TUT_CACHE_KEY）。つながらないときは、その控えを出す。
  //   控えがない（一度もつながったことがない）ときだけ、コードの①②③を出す。どれを出しているかは app.tutSource（開発の一覧に出す）。
  //   出す中身が決まったら、R.TUTORIALS と文（TEXTS.stages）をその中身に差し替える。id（tut1 など）は変わらないので、
  //   展示の並び（tut:tut1）・プレイ集の記録・やり直し・ヒントは、今までどおり同じ道で動く。
  //   texts はそのステージの文の全部（scenes { 場面: 文の並び }）。場面を足せば、シナリオも一緒に持てる
  // ---------------------------------------------------------------
  var TUT_BUILTIN = {};
  R.TUTORIALS.forEach(function (p) { TUT_BUILTIN[p.id] = { def: p, texts: SIO.clone(stageTexts(p.id)) }; });
  // 今あるチュートリアルの id（足す・消すで変わる。オーナー 11/12）。順番を決めていないときの並び（①②③が先、足したものは足した順）
  function tutIds() { return R.TUTORIALS.map(function (p) { return p.id; }); }
  function isTutId(id) { return tutIds().indexOf(id) >= 0; }
  function tutCacheGet() { try { var raw = window.localStorage.getItem(TUT_CACHE_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
  function tutCacheSet(t) { try { window.localStorage.setItem(TUT_CACHE_KEY, JSON.stringify({ tutorials: t, at: Date.now() })); } catch (e) { /* 控えられなくても遊べる（つながらないときは、コードの①②③になる） */ } }
  // 今どれを出しているか。from: 'cloud'（置き場所）・'cache'（このブラウザの控え）・'code'（コード）。at: 控えた時刻。bad: 読めずにコードの形で出しているもの
  app.tutSource = { from: 'code', at: 0, bad: [] };
  function applyTutorials() {
    if (app.shared.ok && app.shared.tutorials) tutCacheSet(app.shared.tutorials);   // つながっているときに読んだものを控える
    var src = SIO.tutorialSource(app.shared, app.shared.ok ? null : tutCacheGet()), t = src.tutorials, bad = [], defs = [];
    // 出すチュートリアル: 置き場所・控えにあるものだけ（足したものも出る。消したものは①②③でも出ない）。コードのときは①②③
    (t ? SIO.tutorialIds(t, EXHIBIT_STAGES) : EXHIBIT_STAGES).forEach(function (id) {
      var rec = t && t[id], base = TUT_BUILTIN[id], use = !!(rec && SIO.build(R, rec.def).ok);
      if (t && !use) { bad.push(id); if (!base) return; }   // 読めないもの: ①②③はコードの形で出す。足したものは出さない
      var def = use ? SIO.clone(rec.def) : base.def;
      if (use) {
        def.id = id; delete def.custom; delete def.uid;
        if (def.talk === undefined && base && base.def.talk) def.talk = SIO.clone(base.def.talk);   // 会話をまだ持っていない①②③には、コードの会話を出す（保存すると、置き場所のものになる）
        if (!def.tutorial) def.tutorial = base ? base.def.tutorial : true;
      }
      defs.push(def);
      customTexts[id] = use && rec.texts ? rec.texts : base ? SIO.clone(base.texts) : SIO.blankTexts(def.name);
    });
    R.TUTORIALS.length = 0;   // 同じ並び（R.findPreset が見ているもの）の中身を入れ替える
    defs.forEach(function (d) { R.TUTORIALS.push(d); });
    injectTexts();
    app.tutSource = { from: src.from, at: src.at, bad: bad };
  }
  // 開発の一覧に出す札と、その説明
  function tutSourceTag() {
    var s = app.tutSource, sh = app.shared;
    if (!sh.loaded) return '<span class="src-tag src-wait" title="共有の置き場所を読み込み中…">読み込み中…</span>';
    var name = s.from === 'cloud' ? '置き場所' : s.from === 'cache' ? '控え' : 'コード';
    var why = s.from === 'cloud' ? '共有の置き場所のチュートリアルを出しています'
      : s.from === 'cache' ? 'つながらないので、このブラウザの控え（' + fmtTime(s.at) + ' に読んだもの）を出しています'
      : !sh.ok ? 'つながらず、このブラウザに控えもないので、コードに入っている①②③を出しています'
      : !sh.hasTutorials ? '共有の置き場所がまだ古いので、コードに入っている①②③を出しています'
      : '共有の置き場所にまだチュートリアルがないので、コードに入っている①②③を出しています';
    if (s.bad.length) why += '（読めないものが ' + s.bad.length + 'つ。①②③はコードの形で出し、足したものは出さない）';
    return '<span class="src-tag src-' + s.from + '" title="' + esc(why) + '">' + name + (s.from === 'cache' ? '（' + esc(fmtTime(s.at)) + '）' : '') + (s.bad.length ? ' ⚠' : '') + '</span>';
  }
  function seedTutorials() {
    var src = {};
    EXHIBIT_STAGES.forEach(function (id) { src[id] = { def: SIO.clone(TUT_BUILTIN[id].def), texts: SIO.clone(TUT_BUILTIN[id].texts) }; });
    return api('PUT', 'tutorials', { tutorials: src }).then(function (res) {
      if (res.ok && res.data.tutorials) { app.shared.tutorials = res.data.tutorials; applyTutorials(); if (app.home && app.homeView === 'list') renderHome(); }
      return app.shared;
    });
  }
  // 今のチュートリアルの中身（遊ぶときに読むもの）
  function tutNow(id) { return { def: R.findPreset(id), texts: stageTexts(id) }; }
  // 中身のしるし。エディットの形（盤面 → 定義）にそろえてからくらべる（コードの書き方と、保存した形のちがいは見ない）
  function tutSig(rec) {
    var b = SIO.build(R, rec.def), nm = (rec.texts && rec.texts.name) || '';
    return (b.ok ? stageSig({ def: SIO.toDef(R, b.state, 'x'), texts: fillTexts(rec.texts, nm) }) : '?') + '|' + nm;
  }
  // チュートリアルを直すための作りかけ。自分のステージは増やさない（d.tut が、直しているチュートリアルの id）
  function draftFromTut(id) {
    var now = tutNow(id), st = SIO.build(R, now.def).state, name = stageName(now.def);
    delete st.stage;
    return { state: st, name: name, tut: id, texts: fillTexts(now.texts, name), exKeep: null, base: tutSig(now) };
  }
  // 作りかけ → 置き場所に置く形。id・説明（desc）・番号は元のまま、名前の欄は一覧に出す短い名前
  function tutDraftRec() {
    var d = app.draft, cur = R.findPreset(d.tut), def = SIO.toDef(R, app.editMode ? app.state : d.state, d.name);
    def.id = d.tut; def.name = cur.name; def.short = d.name; def.tutorial = cur.tutorial;
    if (cur.desc) def.desc = cur.desc;
    delete def.custom;
    var texts = SIO.clone(d.texts);
    texts.name = d.name;
    return { def: def, texts: texts };
  }
  function tutDirty() { return !!(app.draft && app.draft.tut) && tutSig(tutDraftRec()) !== tutSig(tutNow(app.draft.tut)); }
  // チュートリアルを作る側で開く: 元を直すか、今までどおり写し（自分のステージ）を作るかを選ぶ
  function editTutAsk(id) {
    choose('チュートリアル「' + stageName(R.findPreset(id)) + '」を作る側で開く', [
      ['このチュートリアルを直す', function () { startDraft(draftFromTut(id)); enterEdit(false); }],
      ['写しを作る（自分のステージに）', function () { startDraft(draftFromScenario()); enterEdit(false); }]
    ]);
  }
  // ---------------------------------------------------------------
  // チュートリアルを足す・消す（オーナー 11/12・11/13）: どちらも共有の置き場所をすぐ変える（どのパソコンでも変わる）。
  //   足す: みんなのステージの行を、チュートリアルの枠へドラッグする（moveAcross。写しではなく移る）。
  //         前にあった「＋ チュートリアルを足す」（空から作る・写す）は外した（オーナー 11/13）。新しく作るときは、自分のステージで作って共有してから持ってくる。
  //   消す: 確かめてから消す（元に戻せない）。展示の並びに入っていれば、そのことも窓に出す（展示では飛ばす。決めてある並びには「見つからない」と残る）。
  //         最後の1つは消せない（チュートリアルが空になると、コードの①②③に戻ってしまうため）
  // ---------------------------------------------------------------
  function tutEditWhy() {
    var sh = app.shared;
    return !sh.loaded ? '読み込み中…' : !sh.ok ? sh.why + '（つながると、足す・消すができます）' :
      !sh.hasTutorials ? '共有の置き場所がまだ古いので、足す・消すができません（公開すると使えます）' :
      !sh.tutorials ? '共有の置き場所に、まだチュートリアルが置かれていません' : '';
  }
  function tutDelete(id) {
    var why = tutEditWhy() || (tutIds().length <= 1 ? '最後の1つは消せません' : ''), p = R.findPreset(id);
    if (why) { window.alert(why); return; }
    if (!p) return;
    var name = stageName(p);
    if (!window.confirm('チュートリアル「' + name + '」を消します。\n⚠ どのパソコンからも消えます。元に戻せません。' +
      '\n⚠ 展示モードの「はじめから遊ぶ」「ステージを選んで遊ぶ」からも消えます。\n消しますか？')) return;
    api('DELETE', 'tutorials/' + id).then(function (res) {
      if (!res.ok) window.alert('消せませんでした: ' + netWhy(res));
      fetchShared().then(function () {
        if (!app.home) return;
        if (res.ok) { addLog('チュートリアル「' + name + '」を消した', 'system'); homeNote('チュートリアル「' + name + '」を消した'); }
        else renderHome();
      });
    });
  }
  function renderTutShare() {
    var d = app.draft, sh = app.shared, dirty = tutDirty(), other = tutSig(tutNow(d.tut)) !== d.base;
    el.btnShare.textContent = 'チュートリアルに保存する';
    el.btnShare.disabled = !sh.ok || !sh.hasTutorials || !!app.sharing || !dirty;
    el.shareNote.textContent = app.sharing ? '保存しています…' : !sh.loaded ? '読み込み中…' : !sh.ok ? sh.why + '（つながると保存できます）' :
      !sh.hasTutorials ? '共有の置き場所がまだ古いので、保存できません（公開すると使えます。node tests/serve.js で開けば手元で試せます）' :
      !dirty ? 'チュートリアルと同じです' : other ? '開いたあとに、ほかの人が直しています。保存すると、その人の直した所が消えます ⚠' : '保存していない所があります';
    el.shareNote.classList.toggle('danger', sh.ok && dirty && other);
  }
  // チュートリアルに保存する: 確かめてから、置き場所のチュートリアルを上書きする（どのパソコンの展示モードも変わる）
  function saveTut() {
    var d = app.draft;
    if (!d || !d.tut || app.sharing) return;
    app.sharing = true;
    renderShare();
    var stop = function (msg) { app.sharing = false; renderShare(); if (msg) window.alert(msg); };
    fetchShared().then(function () {
      if (!app.shared.ok) { stop(app.shared.why); return; }
      if (!app.shared.tutorials) { stop('共有の置き場所に、チュートリアルを置けませんでした'); return; }
      var rec = tutDraftRec(), other = tutSig(tutNow(d.tut)) !== d.base;
      if (!window.confirm('チュートリアル「' + d.name + '」を、この形に変えます。\n展示モードのチュートリアルが、どのパソコンでも変わります。' +
        (other ? '\n⚠ 開いたあとに、ほかの人が直しています。その人の直した所は消えます。' : '') + '\n保存しますか？')) { stop(); return; }
      api('PUT', 'tutorials/' + d.tut, rec).then(function (res) {
        if (!res.ok) { stop('保存できませんでした: ' + netWhy(res)); return; }
        app.shared.tutorials[d.tut] = { def: rec.def, texts: rec.texts, at: res.data.at };
        applyTutorials();
        d.base = tutSig(tutNow(d.tut));
        app.sharing = false;
        addLog('チュートリアル「' + d.name + '」を保存した（どのパソコンの展示モードも、この形になる）', 'system');
        say('チュートリアル「' + d.name + '」を保存しました');
        render();
        renderShare();
      });
    });
  }
  function refreshShare() { fetchShared().then(renderShare); }
  // ステージの中身のしるし（名前は除く）。共有のようすで、どちらが直したかを見分けるのに使う
  function stageSig(rec) {
    var x = SIO.clone(rec.def), t = rec.texts || {};
    delete x.id; delete x.name; delete x.uid;   // 背番号はくらべない
    var str = JSON.stringify([x, t.scenes || null, t.hint || null]), h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0;
    return h.toString(36) + ':' + str.length;
  }
  // 共有すると上書きするみんなのステージ（オーナー 11/16）: 元の背番号（from）のステージがあれば、名前が変わっていてもそれ。
  //   前からの自分のステージは from がないので、自分の背番号で共有したものを探す。どちらもなければ、同じ名前のもの（今までどおり）。なければ null
  function cloudByUid(uid) { return !uid ? null : sharedList().filter(function (nm) { return P.uidOf(app.shared.stages[nm], nm) === uid; })[0] || null; }
  function shareTarget(d) { return cloudByUid(d.from) || cloudByUid(d.uid) || (app.shared.stages[d.name] ? d.name : null); }
  // 共有のようす: none まだない・same 同じ・mine 自分が直した・theirs ほかの人が直した・both 両方が直した
  //   （一度も共有・写しをしていないのに同じ名前のものがあるときも both。共有すると、その人のものが消えるため）
  var SHARE_TEXT = { none: 'みんなのステージにはまだありません', same: 'みんなのステージと同じです', mine: '共有したあとに直した所があります', theirs: 'ほかの人が直しています', both: '共有すると、ほかの人が直した所が消えます ⚠' };
  //   name: 上書きするみんなのステージの名前（shareTarget。なければ null）
  function shareState(name, rec) {
    var cloud = name ? app.shared.stages[name] : null;
    if (!cloud) return 'none';
    var mine = stageSig(rec), theirs = stageSig(cloud), base = rec.base;
    if (mine === theirs) return 'same';
    if (!base) return 'both';
    if (theirs === base) return 'mine';
    if (mine === base) return 'theirs';
    return 'both';
  }
  function renderShare() {
    var d = app.draft;
    if (!d || !app.editMode) return;
    if (d.tut) { renderTutShare(); return; }
    el.btnShare.textContent = '共有する';
    el.btnShare.disabled = !app.shared.ok || !!app.sharing;
    var target = app.shared.ok ? shareTarget(d) : null, st = app.shared.ok ? shareState(target, draftRecord()) : '';
    var renamed = target && target !== d.name ? (app.shared.stages[d.name] ? '（「' + d.name + '」は別のステージにあるので、名前を変えないと共有できません）' : '（「' + target + '」の名前を変えて上書きします）') : '';
    el.shareNote.textContent = app.sharing ? '共有しています…' : !app.shared.loaded ? '読み込み中…' : app.shared.ok ? SHARE_TEXT[st] + renamed : app.shared.why;
    el.shareNote.classList.toggle('danger', app.shared.ok && (st === 'both' || (!!renamed && !!app.shared.stages[d.name])));
  }
  // 共有する: 同じステージ（元の背番号）があれば確かめてから上書き。名前を変えていたら、元のステージの名前も変える（オーナー 11/16）。
  //   ほかの人が直した所が消えるときは ⚠ を足す
  function shareDraft() {
    var d = app.draft;
    if (!d || app.sharing) return;
    if (d.tut) { saveTut(); return; }
    keepDraft();
    app.sharing = true;
    renderShare();
    var stop = function (msg) { app.sharing = false; renderShare(); if (msg) window.alert(msg); };
    fetchShared().then(function () {
      if (!app.shared.ok) { stop(app.shared.why); return; }
      var rec = draftRecord(), name = d.name, target = shareTarget(d), st = shareState(target, rec), rename = !!target && target !== name;
      if (rename && app.shared.stages[name]) { stop('みんなのステージに「' + name + '」がもうあります（別のステージ）。\n名前を変えてから共有してください'); return; }
      if (st === 'same' && !rename) { stop('みんなのステージと同じです（共有しなくてよい）'); return; }
      var warn = st === 'both' || st === 'theirs' ? '\n⚠ ほかの人が直した所が消えます' : '';
      // 背番号（オーナー 11/10・11/16）: 上書きなら、みんなのステージの背番号のまま（プレイ集の記録・一覧の場所がついていく）。
      //   新しく置くときは自分のステージの背番号。別のステージとして置くときは新しい背番号
      var put = function (asNew) {
        var over = target && !asNew;
        rec.def.uid = over ? P.uidOf(app.shared.stages[target], target) : asNew ? P.newId('s') : d.uid || P.newId('s');
        var body = { def: rec.def, texts: rec.texts };
        if (over && rename) body.from = target;
        api('PUT', 'stages/' + encodeURIComponent(name), body).then(function (res) {
          if (!res.ok) { stop('共有できませんでした: ' + netWhy(res)); return; }
          if (res.data.uid) rec.def.uid = res.data.uid;   // 置き場所が決めた背番号（上書きなら前のまま）
          if (res.data.renamed) delete app.shared.stages[res.data.renamed];
          app.shared.stages[name] = { def: rec.def, texts: rec.texts, at: res.data.at };
          d.from = rec.def.uid;   // 次に共有するときも、ここへ上書きする
          d.base = stageSig(rec);
          keepDraft();
          app.sharing = false;
          var msg = res.data.renamed ? '「' + res.data.renamed + '」を「' + name + '」に変えて共有した' : '「' + name + '」を共有した';
          addLog(msg + '（みんなのステージ）', 'system');
          say(msg.replace(/した$/, 'しました'));
          if (res.data.renamed) fetchShared();   // 一覧の順番・メインステージの名前も付け替わっている
          render();
          renderShare();
        });
      };
      if (rename) {
        choose('みんなのステージ「' + target + '」を、名前を「' + name + '」に変えて上書きしますか？' + warn.replace('\n', ' '), [
          ['上書きする（名前を変える）', function () { put(false); }],
          ['別のステージとして共有する', function () { put(true); }]
        ], function () { stop(); });
        return;
      }
      if (st !== 'none' && !window.confirm('同じステージがみんなのステージにあります。上書きしますか？' + warn)) { stop(); return; }
      put(false);
    });
  }
  el.btnShare.addEventListener('click', shareDraft);
  // みんなのステージを R.PRESETS に足す（id は 'all:名前'。遊ぶ・展示の並びで読む）
  function registerShared(name) {
    var rec = app.shared.stages[name], def = SIO.clone(rec.def);
    def.id = 'all:' + name; def.name = name; def.custom = true; def.tutorial = true; def.shared = true;
    registerStage(def, fillTexts(rec.texts, name));
    return def.id;
  }
  // みんなのステージを作る側にする: 自分のステージに同じ名前の写しを作る（共有するまで、みんなのステージは変わらない）。
  //   自分のステージにもう同じ名前があるときは、選んでもらう
  function editShared(name) {
    var cloud = app.shared.stages[name], own = (stageStore() || {})[name];
    var b = cloud && SIO.build(R, cloud.def);
    if (!b || !b.ok) { window.alert('みんなのステージに「' + name + '」が見つかりません（消されたかもしれません）'); return; }
    var fromCloud = function (key) {
      var bs = SIO.build(R, cloud.def).state;
      delete bs.stage;
      //   背番号: 写しは新しい背番号。自分のステージを置きかえるときは、その自分のステージの背番号のまま（記録がついていく）
      //   from: 元のみんなのステージの背番号（名前を変えて共有しても、そこへ上書きする。オーナー 11/16）
      return { state: bs, name: name, key: key, texts: fillTexts(cloud.texts, name), exKeep: null, base: stageSig(cloud), difficulty: SIO.diffOf(cloud.def), uid: key ? P.uidOf(own, key) : P.newId('s'), from: P.uidOf(cloud, name) };
    };
    var go = function (d) { startDraft(d); enterEdit(false); };
    if (!own) { go(fromCloud()); return; }
    choose('自分のステージにも「' + name + '」があります', [
      ['自分のステージを開く', function () { go(draftFromRecord(name, own)); }],
      ['みんなのステージの形で置きかえる ⚠', function () {
        if (window.confirm('自分のステージ「' + name + '」で直していた所は消えます。置きかえますか？')) go(fromCloud(name));
      }]
    ]);
  }
  // 選ぶ窓（遊び方の窓と同じ見た目）。options: [[ボタンの文, 押したとき], …]。「やめる」も出す
  //   窓の外を押す・Esc は「やめる」。開いている間のキーは盤面に届かない（Enter で発動しない）
  //   onCancel: 「やめる」・窓の外・Esc で閉じたときに呼ぶ（なくてもよい）
  function choose(title, options, onCancel) {
    choose.cancel = onCancel || null;
    el.choiceTitle.textContent = title;
    el.choiceButtons.innerHTML = options.map(function (o, i) { return '<button type="button" data-c="' + i + '"' + (i === 0 ? ' class="primary"' : '') + '>' + esc(o[0]) + '</button>'; }).join('') +
      '<button type="button" data-c="-1">やめる</button>';
    el.choice.hidden = false;
    el.choiceButtons.querySelector('button').focus();
    el.choiceButtons.onclick = function (e) {
      var b = e.target.closest && e.target.closest('[data-c]');
      if (!b) return;
      el.choice.hidden = true;
      var i = Number(b.getAttribute('data-c')), c = choose.cancel;
      choose.cancel = null;
      if (i >= 0) options[i][1](); else if (c) c();
    };
  }
  function chooseCancel() { el.choice.hidden = true; var c = choose.cancel; choose.cancel = null; if (c) c(); }
  el.choice.addEventListener('click', function (e) { if (e.target === el.choice) chooseCancel(); });
  el.choice.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); chooseCancel(); }
  });

  // ---------------------------------------------------------------
  // 展示の並び（IMPROVE_v3 段3・段4）: 展示モードで遊ぶステージと順番。開発モードの「展示の並び」で決める
  //   { start: はじめから遊ぶ の順番, pick: 選んで遊ぶ に出すもの }。中身は 'tut:tut1'（チュートリアル）か 'all:名前'（みんなのステージ）。
  //   共有の置き場所（Cloudflare）に置く（段4。段3 のこのブラウザの並び cafilia-mock-exhibit-lineup はもう読まない）
  // ---------------------------------------------------------------
  // 初めの形: 初めからある①②③のうち、今あるもの（消したものは入れない）。①②③が1つもなければ、今あるチュートリアル
  function lineupDefault() {
    var ids = EXHIBIT_STAGES.filter(isTutId);
    return { start: (ids.length ? ids : tutList()).map(function (id) { return 'tut:' + id; }), pick: [] };
  }
  function lineupGet() {
    var v = app.shared.lineup;
    return v && Array.isArray(v.start) && Array.isArray(v.pick) ? { start: v.start.slice(), pick: v.pick.slice() } : lineupDefault();
  }
  function refKind(ref) { return String(ref).slice(0, String(ref).indexOf(':')); }
  function refId(ref) { return String(ref).slice(String(ref).indexOf(':') + 1); }
  // 並びの1つが、今あるステージか（みんなのステージが読めないときは見つからない）
  // 外の仕掛けのステージの盤面。既存のチュートリアルを使うもの（from）は、今の中身（置き場所か控え）を優先し、なければ手元の写し。出さない文字だけ外に合わせる
  function advDef(as) {
    var t = as.from && isTutId(as.from) ? SIO.clone(R.findPreset(as.from)) : null;
    if (!t || !SIO.build(R, t).ok) return as.def;
    t.quiet = as.def.quiet;
    return t;
  }
  function refOk(ref) {
    if (refKind(ref) === 'tut') return isTutId(refId(ref));
    if (refKind(ref) === 'adv') { var as = window.ADV_STAGES && window.ADV_STAGES.find(ref); return !!(as && SIO.build(R, advDef(as)).ok); }
    var rec = refKind(ref) === 'all' ? app.shared.stages[refId(ref)] : null;
    return !!(rec && SIO.build(R, rec.def).ok);
  }
  function refName(ref) { return refKind(ref) === 'tut' ? stageName(R.findPreset(refId(ref))) : refId(ref); }
  function inLineup(ref) { var v = lineupGet(); return v.start.indexOf(ref) >= 0 || v.pick.indexOf(ref) >= 0; }
  // 並びの1つを読む。みんなのステージは、チュートリアルと同じ道で読む（R.PRESETS に足して loadScenario）
  function loadRef(ref) {
    if (refKind(ref) === 'adv') {   // 外の仕掛けのステージ（adventure/stages.js）。みんなのステージと同じ道で読む
      var as = window.ADV_STAGES.find(ref), def = SIO.clone(advDef(as));
      def.id = ref; def.custom = true; def.tutorial = true;
      registerStage(def, fillTexts(as.texts, def.name));
      loadScenario(ref);
      return;
    }
    loadScenario(refKind(ref) === 'tut' ? refId(ref) : registerShared(refId(ref)));
  }

  // ---------------------------------------------------------------
  // 展示モードの流れ（IMPROVE_v3 段3）
  //   最初の画面 → [はじめから遊ぶ] 並び（はじめから）の順に1つずつ → ありがとう！
  //             → [ステージを選んで遊ぶ] 並び（選んで遊ぶ）の一覧から1つ → クリア！
  //   ありがとう！・クリア！では [最初の画面に戻る] [ほかのステージで遊ぶ]。文は texts.js の ui に置けば替わる（なければ【仮】の文）
  // ---------------------------------------------------------------
  // 遊べる並び（見つからないものは飛ばす）。どちらも空なら、チュートリアル①②③を「はじめから」にする【仮】
  //   はじめから: 開発の一覧のチュートリアルの並び（≡ のドラッグ・▲▼ で決める順番）そのまま。足したチュートリアルも自動で入る
  //   （オーナー 11/15「現状の動かし方で、実際の展示でも出せるようにしてほしいだけ」）。選んで遊ぶ: 展示の並びの pick
  //   選んで遊ぶ: チュートリアルの並び ＋ メインステージの並び（非公開ステージは出さない。オーナー 11/16）
  function exhibitLists() {
    if (!app.shared.ok) { var def = lineupDefault().start; return { start: def, pick: def.slice(), tuts: def.slice(), main: [] }; }   // つながっていないとき: チュートリアル①②③だけ（どちらも）
    var tuts = tutList().map(function (id) { return 'tut:' + id; }).filter(refOk);
    var main = mainList().map(function (nm) { return 'all:' + nm; }).filter(refOk);
    if (!tuts.length && !main.length) tuts = lineupDefault().start;
    return { start: tuts, pick: tuts.concat(main), tuts: tuts, main: main };
  }
  function renderExhibitHome(view) {
    var L = exhibitLists();
    var btn = function (attr, label, cls) { return '<button type="button" class="' + (cls || 'home-stage') + '" ' + attr + '>' + esc(label) + '</button>'; };
    var back = btn('data-ex="title"', ui('exBackTitle', '最初の画面に戻る'));
    var other = L.pick.length ? btn('data-ex="pick"', ui('exOther', 'ほかのステージで遊ぶ'), 'primary home-stage') : '';
    var logo = '<h2 class="ex-head ex-logo">' + esc(ui('exTitle', 'カフィーリア')) + '</h2>';
    // 最初の画面だけ: 題字を上に大きく、ボタンを真ん中に大きく、その下に「タッチでプレイ！！」（オーナー 10/31）
    el.home.classList.toggle('ex-title-view', view !== 'pick' && view !== 'thanks' && view !== 'clear');
    el.home.classList.toggle('ex-pick-view', view === 'pick');
    if (view === 'pick') {
      // 選んで遊ぶ: 開発の一覧と同じ行（難易度の札・タイトル・使う魔法・クリア方法）で、チュートリアルとメインステージの2段。
      //   タイトルを押すと遊ぶ。並び替え・消すはない（オーナー 11/16）
      var sec = function (title, refs) {
        return !refs.length ? '' : '<section class="ex-sec"><h3>' + esc(title) + '</h3><div class="home-rows ex-rows">' + refs.map(function (r) {
          var tut = refKind(r) === 'tut', def = tut ? R.findPreset(refId(r)) : app.shared.stages[refId(r)].def;
          return stageRow({ cls: 'ex-row', open: r, title: refName(r), def: def, diff: tut ? 'tutorial' : SIO.diffOf(def) });
        }).join('') + '</div></section>';
      };
      el.home.innerHTML = '<h2 class="ex-head">' + esc(ui('exPick', 'ステージを選んで遊ぶ')) + '</h2>' +
        sec(ui('exSecTut', 'チュートリアル'), L.tuts) + sec(ui('exSecMain', 'メインステージ'), L.main) +
        '<div class="home-list ex-menu">' + back + '</div>';
    } else if (view === 'thanks' || view === 'clear') {
      // ありがとう！（チュートリアルを遊び終えたあと）・クリア！（選んで遊ぶ）: 試遊アンケートの QR とひとこと（オーナー 10/31）
      var survey = '<div class="ex-survey"><img src="game/survey_qr.png" alt="試遊アンケートの QR コード">' +
        '<p>' + esc(ui('exSurvey', 'よかったらアンケートお願いします！')) + '</p></div>';
      el.home.innerHTML = '<h2 class="ex-head big">' + esc(view === 'thanks' ? ui('exThanks', 'ここまで遊んでくれてありがとう！') : ui('exClear', 'クリア！')) + '</h2>' +
        survey + '<div class="home-list ex-menu">' + back + other + '</div>';
    } else if (!app.shared.loaded) {
      el.home.innerHTML = logo + '<div class="ex-mid"><p class="muted">' + esc(ui('exLoading', '読み込み中…')) + '</p></div>';
    } else {
      el.home.innerHTML = logo + '<div class="ex-mid">' +
        '<div class="home-list ex-menu ex-menu-big">' +
        (L.start.length ? btn('data-ex="start"', ui('exStart', 'はじめから遊ぶ'), 'primary home-stage') : '') +
        (L.pick.length ? btn('data-ex="pick"', ui('exPick', 'ステージを選んで遊ぶ')) : '') +
        (window.ADV_MAP ? btn('data-ex="adventure"', ui('exAdventure', 'アドベンチャーモード')) : '') + '</div>' +
        '<p class="ex-touch">' + esc(ui('exTouch', 'タッチでプレイ！！')) + '</p></div>';
    }
  }
  // 並びの i 番目から遊ぶ（見つからなくなったものは飛ばす）
  function exhibitPlay(kind, list, i) {
    while (i < list.length && !refOk(list[i])) i++;
    if (i >= list.length) { if (kind === 'adventure') advReturn('leave'); else exhibitScreen(kind === 'start' ? 'thanks' : 'clear'); return; }
    app.run = { kind: kind, list: list, i: i };
    showHome(false);
    loadRef(list[i]);
    app.history = [];   // 前のステージには「1手戻す」で戻らない
    render();
  }
  function exhibitScreen(view) {
    if (app.busy) skipPlayback();
    if (app.closeDialog) app.closeDialog();
    if (app.onNewPlayer) app.onNewPlayer();   // 会話: 次の人には、まえげき・あとげきをまた出す（talk.js）
    app.run = null;
    app.sel = null; clearPlans();
    app.history = [];
    showHome(true, view);
    render();
  }

  // ---------------------------------------------------------------
  // 開発モードの「展示の並び」（IMPROVE_v3 段3）: 展示モードで遊ぶステージと順番を見るだけ（オーナー 11/16 から）。
  //   はじめから遊ぶ ＝ チュートリアルの並び。選んで遊ぶ ＝ チュートリアル ＋ メインステージ。変えるのは一覧で
  // ---------------------------------------------------------------
  function renderLineup() {
    var L = exhibitLists();
    var sec = function (title, note, refs) {
      return '<section class="home-sec"><h3>' + esc(title) + ' <small>' + esc(note) + '</small></h3><div class="home-rows">' +
        (refs.length ? refs.map(function (r, i) {
          var tut = refKind(r) === 'tut', def = tut ? R.findPreset(refId(r)) : app.shared.stages[refId(r)].def;
          return stageRow({ cls: 'lu-row', lead: '<b class="lu-no">' + (i + 1) + '</b>', open: r, title: refName(r), def: def, diff: tut ? 'tutorial' : SIO.diffOf(def) });
        }).join('') : '<p class="lu-empty muted">まだありません（展示では、この段のボタンを出さない）</p>') + '</div></section>';
    };
    el.home.innerHTML = '<h2>展示の並び <small>展示モードで遊ぶステージと順番（見るだけ。変えるのは一覧で）</small></h2>' +
      sec('はじめから遊ぶ の順番', 'チュートリアルの並びどおり', L.start) +
      sec('ステージを選んで遊ぶ に出すもの', 'チュートリアルと、メインステージ（どちらも一覧の並びどおり。非公開ステージは出ない）', L.pick) +
      '<div class="home-list"><button type="button" data-lu-back="1">一覧に戻る</button></div>';
  }
  // ---------------------------------------------------------------
  // アドベンチャーモードの順番（開発モード。オーナー 12/04「展示はそれでいいけど、開発モードにしたらその順番入れ替えができるように」）
  //   外の地図（adventure/map.js の MAPS）と区画のステージを進む順番。はじめの順は adventure/map.js の COURSE。
  //   ▲▼ で入れ替えると、このブラウザに覚える（ADV_MAP.COURSE_KEY。外のページ adventure.html が読む）。共有の置き場所には書かない
  // ---------------------------------------------------------------
  function advOrderGet() {
    try { return JSON.parse(window.localStorage.getItem(window.ADV_MAP.COURSE_KEY) || 'null'); } catch (e) { return null; }
  }
  function advCourse() { return window.ADV_MAP.course(advOrderGet()); }
  function advOrderSet(steps) {
    try { window.localStorage.setItem(window.ADV_MAP.COURSE_KEY, JSON.stringify(steps.map(window.ADV_MAP.stepKey))); }
    catch (e) { window.alert('順番を覚えられませんでした（このブラウザでは残せません）'); }
  }
  function renderAdvCourse() {
    var AM = window.ADV_MAP, steps = advCourse(), changed = advOrderGet() !== null;
    var rows = steps.map(function (st, i) {
      var miss = st.map ? !AM.find(st.map) : (app.shared.loaded && !refOk(st.stage));
      return '<div class="home-row adv-row' + (miss ? ' missing' : '') + '">' +
        '<b class="lu-no">' + (i + 1) + '</b>' +
        '<span class="adv-kind ' + (st.map ? 'map' : 'stage') + '">' + (st.map ? '外の地図' : '区画') + '</span>' +
        '<span class="home-title">' + esc(AM.stepName(st)) + (miss ? ' <small class="danger">見つかりません（読めないと、入っても外へ戻る）</small>' : '') + '</span>' +
        '<span class="adv-how muted">' + esc(st.map ? 'G に着くと次へ' : 'クリアすると次へ') + '</span>' +
        '<span class="adv-mv">' +
          '<button type="button" data-advc-mv="' + i + '" data-to="' + (i - 1) + '" title="上へ"' + (i ? '' : ' disabled') + '>▲</button>' +
          '<button type="button" data-advc-mv="' + i + '" data-to="' + (i + 1) + '" title="下へ"' + (i < steps.length - 1 ? '' : ' disabled') + '>▼</button>' +
        '</span></div>';
    }).join('');
    el.home.innerHTML = '<h2>アドベンチャーモード <small>最初の画面の「アドベンチャーモード」で進む順番。▲▼ で入れ替えると、このブラウザに覚える（共有はしない）</small></h2>' +
      '<section class="home-sec"><h3>順番 <small>' + esc(changed ? '入れ替えた順' : 'はじめの順（adventure/map.js の COURSE）') + '。最後のあとは「ここまで」</small></h3>' +
      '<div class="home-rows">' + rows + '</div></section>' +
      '<div class="home-list">' +
        '<button type="button" class="primary home-new" data-advc-play="1">この順で遊ぶ</button>' +
        '<button type="button" class="home-new" data-advc-reset="1"' + (changed ? '' : ' disabled') + '>はじめの順に戻す</button>' +
        '<button type="button" class="home-new" data-advc-back="1">一覧に戻る</button>' +
      '</div>';
  }
  function advCourseAction(b) {
    if (b.hasAttribute('data-advc-mv')) {
      var steps = advCourse(), from = Number(b.getAttribute('data-advc-mv')), to = Number(b.getAttribute('data-to'));
      if (to < 0 || to >= steps.length) return;
      var st = steps.splice(from, 1)[0]; steps.splice(to, 0, st);
      advOrderSet(steps); renderAdvCourse(); return;
    }
    if (b.hasAttribute('data-advc-reset')) {
      try { window.localStorage.removeItem(window.ADV_MAP.COURSE_KEY); } catch (e) { /* 覚えていなければ、そのまま */ }
      renderAdvCourse(); return;
    }
    if (b.hasAttribute('data-advc-play')) { window.location.href = 'adventure.html'; return; }
    if (b.hasAttribute('data-advc-back')) { app.homeView = 'list'; renderHome(); }
  }
  // ---------------------------------------------------------------
  // 設定の画面（開発モード。オーナー 11/03。archive/仕様と調査/IMPROVE_設定.md）: 画面の主な色（RGB）と、名前（自然・マップの字・魔法・シナジー）。
  //   変えるとすぐ、このページに当たって見える（下書き app.settingsDraft）。「この設定で保存する」で共有の置き場所へ。
  //   保存すると、どのパソコンの展示モード・開発モードもこの設定で出る（展示の並びと同じ）。やめたら保存した設定に戻す
  // ---------------------------------------------------------------
  function settingsSaved() { return CS.clean(app.shared.hasSettings ? app.shared.settings : CS.cacheGet()); }
  function settingsBare(x) { x = CS.clean(x); delete x.at; return JSON.stringify(x); }
  function settingsDirty() { return settingsBare(app.settingsDraft) !== settingsBare(settingsSaved()); }
  function settingsWhy() {
    if (!app.shared.loaded) return '共有の置き場所を読み込み中…';
    if (!app.shared.ok) return app.shared.why + '（つながると保存できます）';
    if (!app.shared.hasSettings) return '共有の置き場所がまだ古いので、保存できません（公開すると使えます。node tests/serve.js で開けば手元で試せます）';
    return '';
  }
  function openSettings() {
    if (!CS) return;
    app.settingsDraft = settingsSaved();
    app.settingsNote = '';
    app.homeView = 'settings';
    renderSettings();
  }
  // 会話のキャラの大きさと位置の欄（設定の画面）
  function talkRows() {
    var d = app.settingsDraft.talk || {};
    return Object.keys(CS.TALK).map(function (k) {
      var t = CS.TALK[k];
      return '<div class="set-row set-names"><span class="set-name"><b>' + esc(t.name) + '</b><small>' + esc(t.note) + '・元 ' + t.def + '</small></span>' +
        '<label class="set-pctl"><input type="number" class="set-pct" min="' + t.min + '" max="' + t.max + '" step="1" inputmode="numeric" data-talkset="' + k + '" value="' + (d[k] !== undefined ? d[k] : '') + '" placeholder="' + t.def + '" aria-label="' + esc(t.name) + '">%</label></div>';
    }).join('');
  }
  // 会話で見ながら決める（オーナー 11/14「数字を入れるだけだと分からないから、実際にプレビューしながら決めたい」）:
  //   本物の会話の画面（talk.js）を見本の文で開き、その上に動かす窓を重ねる。動かすとすぐ下書きに入り、画面に当たる。閉じると設定の画面に戻る（保存はまだ）
  var tuneEl = null;
  function talkTune() {
    if (!app.talk || !CS) return;
    var ids = Object.keys(window.CHARS || {});
    if (!ids.length) { window.alert('キャラがいません（「キャラ」で足してください）'); return; }
    app.tuneL = ids.indexOf(app.tuneL) >= 0 ? app.tuneL : ids[0];
    app.tuneR = ids.indexOf(app.tuneR) >= 0 ? app.tuneR : ids[Math.min(1, ids.length - 1)];
    var d = app.settingsDraft;
    d.talk = d.talk || {};
    var val = function (k) { return d.talk[k] !== undefined ? d.talk[k] : CS.TALK[k].def; };
    var opt = function (sel) { return ids.map(function (id) { return '<option value="' + esc(id) + '"' + (id === sel ? ' selected' : '') + '>' + esc(window.CHARS[id].name) + '</option>'; }).join(''); };
    if (!tuneEl) { tuneEl = document.createElement('div'); tuneEl.id = 'talk-tune'; document.body.appendChild(tuneEl); }
    tuneEl.innerHTML = '<div class="tt-head"><b>会話のキャラ</b><small>動かすとすぐ画面に出る（まだ保存していない）</small></div>' +
      Object.keys(CS.TALK).map(function (k) {
        var t = CS.TALK[k];
        return '<label class="tt-row"><span>' + esc(t.name) + '<small>' + esc(t.note) + '</small></span>' +
          '<input type="range" min="' + t.min + '" max="' + t.max + '" step="1" data-tt="' + k + '" value="' + val(k) + '">' +
          '<input type="number" min="' + t.min + '" max="' + t.max + '" step="1" data-tt="' + k + '" value="' + val(k) + '"></label>';
      }).join('') +
      '<label class="tt-row"><span>左に出す</span><select data-tt-who="left">' + opt(app.tuneL) + '</select></label>' +
      '<label class="tt-row"><span>右に出す</span><select data-tt-who="right">' + opt(app.tuneR) + '</select></label>' +
      '<div class="tt-btns"><button type="button" data-tt-reset="1">元の値に戻す</button><button type="button" class="primary" data-tt-close="1">閉じる</button></div>';
    tuneEl.hidden = false;
    var lines = function () {
      return [{ who: app.tuneL, side: 'left', text: '（見本）左のキャラが喋っている。押すと次の文へ' }, { who: app.tuneR, side: 'right', text: '（見本）右のキャラが喋っている。右上の窓で大きさと位置を動かす' },
        { who: app.tuneL, side: 'left', text: '（見本）会話の窓の文は、この長さくらい。最後まで進むと、また最初から' }];
    };
    var play = function () { app.talk.open(lines(), 'before', function () { if (tuneEl && !tuneEl.hidden) play(); }); };
    play();
    app.tuneReplay = function () { app.talk.close(); };   // 閉じると done で最初から（キャラを替えたとき）
  }
  function talkTuneClose() {
    if (!tuneEl || tuneEl.hidden) return;
    tuneEl.hidden = true;
    if (app.talk) app.talk.close();
    renderSettings();
  }
  function talkTuneSet(k, v) {
    var d = app.settingsDraft, t = CS.TALK[k];
    v = Math.round(Number(v));
    if (!CS.okTalk(k, v)) return;
    d.talk = d.talk || {};
    if (v === t.def) delete d.talk[k]; else d.talk[k] = v;
    Array.prototype.forEach.call(tuneEl.querySelectorAll('[data-tt="' + k + '"]'), function (n) { if (Number(n.value) !== v) n.value = v; });
    applySettings(d);
  }
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!tuneEl || tuneEl.hidden || !tuneEl.contains(t)) return;
    if (t.hasAttribute('data-tt')) talkTuneSet(t.getAttribute('data-tt'), t.value);
  });
  // Esc は、会話（talk.js）より先に受け取って、見ながら決める窓ごと閉じる
  document.addEventListener('keydown', function (e) {
    if (!tuneEl || tuneEl.hidden || e.key !== 'Escape') return;
    e.preventDefault(); e.stopImmediatePropagation();
    talkTuneClose();
  }, true);
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (!tuneEl || tuneEl.hidden || !tuneEl.contains(t) || !t.hasAttribute('data-tt-who')) return;
    if (t.getAttribute('data-tt-who') === 'left') app.tuneL = t.value; else app.tuneR = t.value;
    app.tuneReplay();
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#talk-tune button');
    if (!b) return;
    if (b.hasAttribute('data-tt-close')) talkTuneClose();
    else if (b.hasAttribute('data-tt-reset')) Object.keys(CS.TALK).forEach(function (k) { talkTuneSet(k, CS.TALK[k].def); });
  });
  // 今あるステージの盤面の大きさ（'横x縦' → ステージの名前の並び）: チュートリアル・みんなのステージ・自分のステージ
  function boardSizes() {
    var out = {}, add = function (def, name) {
      var rows = def && def.rows;
      if (!Array.isArray(rows) || !rows.length || typeof rows[0] !== 'string') return;
      var k = rows[0].length + 'x' + rows.length;
      if (!CS.okBoard(k)) return;
      (out[k] = out[k] || []).push(name);
    };
    R.TUTORIALS.forEach(function (p) { add(p, SIO.plainTitle(p.short || p.name || p.id)); });
    Object.keys(app.shared.stages || {}).forEach(function (n) { add(app.shared.stages[n].def, n); });
    var own = stageStore() || {};
    Object.keys(own).forEach(function (n) { add(own[n] && own[n].def, n + '（自分）'); });
    return out;
  }
  function settingsBack() {
    if (settingsDirty() && !window.confirm('設定で変えたところを捨てて、一覧に戻りますか？')) return;
    applySettings(settingsSaved());   // 下書きで見ていた色と名前を、保存した設定に戻す
    app.homeView = 'list';
    renderHome();
  }
  function renderSettings() {
    var d = app.settingsDraft = CS.clean(app.settingsDraft), o = CS.originals(R, TX()), why = settingsWhy();
    var colorRows = CS.COLORS.map(function (c) {
      var v = d.colors[c.key] || c.def, rgb = CS.rgbOf(v);
      return '<div class="set-row" data-ckey="' + c.key + '">' +
        '<span class="set-name"><b>' + esc(c.name) + '</b><small>' + esc(c.note) + '</small></span>' +
        '<input type="color" class="set-color" data-color="' + c.key + '" value="' + v + '" aria-label="' + esc(c.name) + 'の色">' +
        '<span class="set-rgb">' + ['R', 'G', 'B'].map(function (n, i) {
          return '<label>' + n + '<input type="number" min="0" max="255" step="1" inputmode="numeric" data-rgb="' + c.key + '" data-i="' + i + '" value="' + rgb[i] + '"></label>';
        }).join('') + '</span>' +
        '<button type="button" class="set-reset" data-creset="' + c.key + '"' + (d.colors[c.key] ? '' : ' disabled') + '>元に戻す</button></div>';
    }).join('');
    var nameInput = function (attr, key, val, ph, max, label) {
      return '<input type="text" ' + attr + '="' + esc(key) + '" value="' + esc(val || '') + '" placeholder="' + esc(ph) + '" maxlength="' + max + '" aria-label="' + esc(label) + '">';
    };
    var tileRows = Object.keys(o.tiles).map(function (k) {
      var v = d.tiles[k] || {}, t0 = o.tiles[k];
      return '<div class="set-row set-names"><span class="set-name"><b>' + esc(t0.name) + '</b><small>' + esc(k) + '</small></span>' +
        '<label>表示名' + nameInput('data-tname', k, v.name, t0.name, CS.MAX_NAME, t0.name + 'の表示名') + '</label>' +
        '<label>マップの字' + nameInput('data-tlabel', k, v.label, t0.label || '（なし）', CS.MAX_LABEL, t0.name + 'のマップの字') + '</label></div>';
    }).join('');
    var magicRows = Object.keys(o.magics).map(function (k) {
      return '<div class="set-row set-names"><span class="set-name"><b>' + esc(o.magics[k]) + '</b><small>' + esc(k) + '</small></span>' +
        '<label>名前' + nameInput('data-mname', k, d.magics[k], o.magics[k], CS.MAX_NAME, o.magics[k] + 'の魔法の名前') + '</label></div>';
    }).join('');
    var synRows = Object.keys(o.synergies).map(function (k) {
      return '<div class="set-row set-names"><span class="set-name"><b>' + esc(o.synergies[k]) + '</b></span>' +
        '<label>名前' + nameInput('data-sname', k, d.synergies[k], o.synergies[k], CS.MAX_NAME, o.synergies[k] + 'の名前') + '</label></div>';
    }).join('');
    // 盤面に立てる絵の高さ（オーナー 11/13）: ふだん・置きもの・盤面の大きさごと（今あるステージの大きさを並べる）
    var P = CS.PIECES, pc = d.pieces, sizes = boardSizes(), bk = Object.keys(sizes);
    Object.keys(pc.boards || {}).forEach(function (k) { if (!sizes[k]) { sizes[k] = []; bk.push(k); } });
    bk.sort(function (a, b) { var x = a.split('x').map(Number), y = b.split('x').map(Number); return x[0] - y[0] || x[1] - y[1]; });
    var pctInput = function (attr, key, val, ph, label) {
      return '<input type="number" class="set-pct" min="' + P.min + '" max="' + P.max + '" step="5" inputmode="numeric" ' + attr + '="' + esc(key) + '" value="' + (val || '') + '" placeholder="' + ph + '" aria-label="' + esc(label) + '">';
    };
    var pieceRows =
      '<div class="set-row set-names"><span class="set-name"><b>キャラ</b><small>どの盤面でも（下で盤面ごとに変えられる）</small></span><label class="set-pctl">' + pctInput('data-pc', 'size', pc.size, P.size, 'キャラの高さ') + '%</label></div>' +
      '<div class="set-row set-names"><span class="set-name"><b>村・トロッコ</b><small>置きもの</small></span><label class="set-pctl">' + pctInput('data-pc', 'object', pc.object, P.object, '置きものの高さ') + '%</label></div>' +
      '<div class="set-row set-names"><span class="set-name"><b>ボス</b><small>大きい体の敵（③）。体の真ん中に立てる</small></span><label class="set-pctl">' + pctInput('data-pc', 'boss', pc.boss, P.boss, 'ボスの高さ') + '%</label></div>' +
      bk.map(function (k) {
        var used = sizes[k];
        return '<div class="set-row set-names"><span class="set-name"><b>' + esc(k.replace('x', '×')) + ' の盤面のキャラ</b><small>' + esc(used.length ? used.slice(0, 3).join('・') + (used.length > 3 ? ' ほか' + (used.length - 3) : '') : '今はこの大きさのステージがない') + '</small></span>' +
          '<label class="set-pctl">' + pctInput('data-pc-board', k, (pc.boards || {})[k], pc.size || P.size, k + 'の盤面のキャラの高さ') + '%</label></div>';
      }).join('');
    el.home.innerHTML = '<h2>設定 <small>画面の色と名前。展示モードも、保存した設定で出る</small></h2>' +
      '<p class="lu-warn">⚠ 「この設定で保存する」を押すと、展示モードの色と名前がどのパソコンでも変わります</p>' +
      '<section class="home-sec"><h3>文字の形 <small>画面のすべての字のフォント。選ぶとすぐ画面に出る（保存するまでは、このページだけ）</small></h3>' +
        '<div class="set-row set-names"><span class="set-name"><b>フォント</b><small>' + esc((CS.fontOf(d.font) || CS.FONTS[0]).note) + '</small></span>' +
        '<label>フォント<select data-font="1" aria-label="フォント">' + CS.FONTS.map(function (f) {
          return '<option value="' + esc(f.key) + '"' + ((d.font || '') === f.key ? ' selected' : '') + (f.family ? ' style="font-family:&quot;' + esc(f.family) + '&quot;"' : '') + '>' + esc(f.name) + '</option>';
        }).join('') + '</select></label></div></section>' +
      '<section class="home-sec"><h3>色 <small>RGB（0〜255）か、色の四角を押して選ぶ。変えるとすぐ画面に出る（保存するまでは、このページだけ）</small></h3>' + colorRows + '</section>' +
      '<section class="home-sec"><h3>自然の名前 <small>表示名（押したマスの情報・ログ など）と、マップに出る字（' + CS.MAX_LABEL + '文字まで）。空なら元の名前</small></h3>' + tileRows + '</section>' +
      '<section class="home-sec"><h3>魔法の名前 <small>駒の字・ログ など。空なら元の名前</small></h3>' + magicRows + '</section>' +
      '<section class="home-sec"><h3>シナジーの名前 <small>真ん中に出る文字・ログ など。空なら元の名前</small></h3>' + synRows + '</section>' +
      '<section class="home-sec"><h3>会話のキャラの大きさと位置 <small>まえげき・あとげき（オーナー 11/14）。数で決めるか、「会話で見ながら決める」で本物の会話の画面を見ながら動かす。空なら元の値</small></h3>' + talkRows() +
        '<div class="home-list"><button type="button" class="primary" data-talk-tune="1">会話で見ながら決める</button></div></section>' +
      '<section class="home-sec"><h3>盤面に立てる絵の大きさ <small>マスの高さの何%か（' + P.min + '〜' + P.max + '）。絵を入れた駒だけに効く（奥行きの見た目）。空なら元の大きさ。幅も同じ割合で変わる</small></h3>' + pieceRows + '</section>' +
      '<div class="home-list set-actions"><button type="button" class="primary" data-set-save="1">この設定で保存する</button>' +
      '<button type="button" data-set-back="1"></button>' +
      '<button type="button" data-set-clear="1">ぜんぶ元に戻す</button></div>' +
      '<p class="note set-why"' + (why ? '' : ' hidden') + '>' + esc(why) + '</p>' +
      '<p class="note set-note"' + (app.settingsNote ? '' : ' hidden') + '>' + esc(app.settingsNote || '') + '</p>';
    settingsButtons();
  }
  // 打っている途中の欄はそのままで、ボタンの「押せる・押せない」と字だけを直す
  function settingsButtons() {
    var dirty = settingsDirty(), why = settingsWhy();
    var save = el.home.querySelector('[data-set-save]'), back = el.home.querySelector('[data-set-back]');
    if (save) { save.disabled = !dirty || !!why; save.title = why; }
    if (back) back.textContent = dirty ? 'やめて一覧に戻る（変えたところは捨てる）' : '一覧に戻る';
  }
  function settingsAction(b) {
    var d = app.settingsDraft;
    if (b.hasAttribute('data-set-back')) { settingsBack(); return; }
    if (b.hasAttribute('data-talk-tune')) { talkTune(); return; }
    if (b.hasAttribute('data-creset')) { delete d.colors[b.getAttribute('data-creset')]; applySettings(d); renderSettings(); return; }
    if (b.hasAttribute('data-set-clear')) { app.settingsDraft = CS.clean({}); applySettings(app.settingsDraft); app.settingsNote = '元の色と名前にした（まだ保存していない）'; renderSettings(); return; }
    if (b.hasAttribute('data-set-save')) {
      var body = CS.clean(d);
      delete body.at;
      b.disabled = true;
      api('PUT', 'settings', body).then(function (res) {
        if (!res.ok) { window.alert('保存できませんでした: ' + netWhy(res)); settingsButtons(); return; }
        body.at = res.data && res.data.at;
        app.shared.settings = body;
        CS.cacheSet(body);
        app.settingsNote = '保存しました。展示モードも、この色と名前で出ます（ほかのパソコンには1分ほどで届きます）';
        if (app.home && app.homeView === 'settings') renderSettings();
      });
    }
  }
  // 色・名前の欄を打ったら: 下書きを直して、すぐ当てる（画面は作り直さない。打っている欄の字が消えないように）
  function settingsInput(t) {
    var d = app.settingsDraft, row = t.closest('.set-row');
    var setColor = function (key, hex) {
      if (hex === CS.colorDef(key)) delete d.colors[key]; else d.colors[key] = hex;
      var rgb = CS.rgbOf(hex), pick = row.querySelector('[data-color]');
      if (pick && pick !== t) pick.value = hex;
      Array.prototype.forEach.call(row.querySelectorAll('[data-rgb]'), function (n) { if (n !== t) n.value = rgb[Number(n.getAttribute('data-i'))]; });
      var rs = row.querySelector('[data-creset]');
      if (rs) rs.disabled = !d.colors[key];
    };
    var put = function (box, key, field, v) {
      v = String(v || '').trim();
      if (field) { box[key] = box[key] || {}; if (v) box[key][field] = v; else delete box[key][field]; if (!Object.keys(box[key]).length) delete box[key]; }
      else if (v) box[key] = v; else delete box[key];
    };
    if (t.hasAttribute('data-font')) {
      if (CS.fontOf(t.value)) d.font = t.value; else delete d.font;
      var fnote = row.querySelector('.set-name small');
      if (fnote) fnote.textContent = (CS.fontOf(d.font) || CS.FONTS[0]).note;
    }
    else if (t.hasAttribute('data-color')) setColor(t.getAttribute('data-color'), t.value.toLowerCase());
    else if (t.hasAttribute('data-rgb')) {
      var key = t.getAttribute('data-rgb');
      setColor(key, CS.hexOf([0, 1, 2].map(function (i) { return row.querySelector('[data-rgb][data-i="' + i + '"]').value; })));
    } else if (t.hasAttribute('data-tname')) put(d.tiles, t.getAttribute('data-tname'), 'name', t.value);
    else if (t.hasAttribute('data-tlabel')) put(d.tiles, t.getAttribute('data-tlabel'), 'label', t.value);
    else if (t.hasAttribute('data-mname')) put(d.magics, t.getAttribute('data-mname'), null, t.value);
    else if (t.hasAttribute('data-sname')) put(d.synergies, t.getAttribute('data-sname'), null, t.value);
    else if (t.hasAttribute('data-talkset')) {
      var tk = t.getAttribute('data-talkset'), tv = t.value === '' ? null : Math.round(Number(t.value));
      d.talk = d.talk || {};
      if (tv === null || !CS.okTalk(tk, tv) || tv === CS.TALK[tk].def) delete d.talk[tk]; else d.talk[tk] = tv;
    }
    else if (t.hasAttribute('data-pc') || t.hasAttribute('data-pc-board')) {
      var pk = t.getAttribute('data-pc'), bkey = t.getAttribute('data-pc-board'), num = t.value === '' ? null : Math.round(Number(t.value));
      var box = pk ? d.pieces : (d.pieces.boards = d.pieces.boards || {}), key2 = pk || bkey;
      if (num === null || !CS.okPct(num)) delete box[key2]; else box[key2] = num;   // 範囲の外は、打ち終わるまで元の大きさ
    }
    else return;
    app.settingsNote = '';
    var note = el.home.querySelector('.set-note');
    if (note) note.hidden = true;
    applySettings(d);
    settingsButtons();
  }
  el.home.addEventListener('input', function (e) { if (!EXHIBIT && app.home && app.homeView === 'settings' && CS) settingsInput(e.target); });

  // ---------------------------------------------------------------
  // キャラ（オーナー 11/13。.claude/IMPROVE_キャラ.md。データの形と絵の読み込みは game/chars.js）
  //   キャラの一覧（名前・色・会話の絵（表情ごと）・戦闘の絵）と、魔法 → キャラ。共有の置き場所の chars に置く。
  //   出す順: 置き場所 → このブラウザの控え → コード（chars.js の DEFAULT）。絵は置き場所の img:<id> から読み、1枚ずつ控える
  // ---------------------------------------------------------------
  if (CC) {
    CC.setFetcher(function (id) { return api('GET', 'img/' + id).then(function (res) { return res.ok && res.data ? res.data.data : null; }); });
    CC.onImg(function () {
      if (!app.home) renderBoard(false);
      else if (app.homeView === 'chars') renderChars();
    });
    CC.preload(CC.now());
  }
  function charsSaved() {
    if (app.shared.ok && app.shared.hasChars) return CC.clean(app.shared.chars || CC.DEFAULT);
    return CC.cacheGet() || CC.clean(CC.DEFAULT);
  }
  // 置き場所から読んだら当てる（つながっていれば控えにも写す）
  function applyChars() {
    if (!CC) return;
    var d = CC.apply(charsSaved());
    if (app.shared.ok && app.shared.hasChars) { CC.cacheSet(d); CC.pruneCache(d); }
    CC.preload(d);
    if (!app.home) renderBoard(false);
  }
  function charsBare(x) { x = CC.clean(x); delete x.at; return JSON.stringify(x); }
  function charsDirty() { return charsBare(app.charsDraft) !== charsBare(charsSaved()); }
  function charsWhy() {
    if (!app.shared.loaded) return '共有の置き場所を読み込み中…';
    if (!app.shared.ok) return app.shared.why + '（つながると保存・絵を上げられます）';
    if (!app.shared.hasChars) return '共有の置き場所がまだ古いので、保存できません（公開すると使えます。node tests/serve.js で開けば手元で試せます）';
    return '';
  }
  // 同じ名前のキャラ（会話の欄は名前で書くので、重なると見分けられない）
  function charsDupNames(d) {
    var seen = {}, dup = [];
    Object.keys(d.list).forEach(function (id) { var n = d.list[id].name; if (seen[n] && dup.indexOf(n) < 0) dup.push(n); seen[n] = 1; });
    return dup;
  }
  function openChars() {
    if (!CC) return;
    app.charsDraft = charsSaved();
    app.charsNote = '';
    app.charsUp = 0;
    app.homeView = 'chars';
    renderChars();
  }
  function charsBack() {
    if (charsDirty() && !window.confirm('キャラで変えたところを捨てて、一覧に戻りますか？')) return;
    app.homeView = 'list';
    renderHome();
  }
  function charThumb(ref, big) {
    var src = CC.url(ref);
    return '<span class="ch-thumb' + (big ? ' big' : '') + '">' + (src ? '<img src="' + esc(src) + '" alt="">' : '<small>' + (ref ? '読み込み中…' : '絵なし') + '</small>') + '</span>';
  }
  function renderChars() {
    var d = app.charsDraft = CC.clean(app.charsDraft), why = charsWhy(), ids = Object.keys(d.list);
    var off = why || app.charsUp ? ' disabled title="' + esc(why || '絵を上げています…') + '"' : '';
    var pick = function (id, slot) { return '<button type="button" data-ch-pick="' + esc(id) + '" data-slot="' + esc(slot) + '"' + off + '>絵を選ぶ</button>'; };
    var cards = ids.map(function (id) {
      var c = d.list[id];
      var faces = Object.keys(c.faces).map(function (f) {
        var normal = f === 'normal';
        return '<div class="ch-face">' + charThumb(c.faces[f]) +
          (normal ? '<span class="ch-fname"><b>ふだん</b><small>normal</small></span>'
            : '<input type="text" class="ch-fname" data-ch-face="' + esc(id) + '" data-old="' + esc(f) + '" value="' + esc(f) + '" maxlength="' + CC.MAX_FACE + '" aria-label="表情の名前">') +
          pick(id, 'face:' + f) +
          (normal ? (c.faces[f] ? '<button type="button" data-ch-clear="' + esc(id) + '" data-slot="face:normal">絵を外す</button>' : '')
            : '<button type="button" data-ch-delface="' + esc(id) + '" data-face="' + esc(f) + '">消す</button>') + '</div>';
      }).join('');
      var used = ['ally', 'enemy'].reduce(function (n, s) { return n + Object.keys(d.cast[s]).filter(function (m) { return d.cast[s][m] === id; }).length; }, 0) + (d.cast.enemyDefault === id ? 1 : 0);
      return '<div class="ch-card" data-ch="' + esc(id) + '">' +
        '<div class="ch-head"><input type="color" data-ch-color="' + esc(id) + '" value="' + c.color + '" aria-label="' + esc(c.name) + 'の色">' +
          '<input type="text" class="ch-name" data-ch-name="' + esc(id) + '" value="' + esc(c.name) + '" maxlength="' + CC.MAX_NAME + '" aria-label="名前">' +
          '<small class="ch-id">' + esc(id) + (used ? '・魔法 ' + used + 'つ' : '') + '</small>' +
          '<button type="button" class="home-del" data-ch-del="' + esc(id) + '">このキャラを消す</button></div>' +
        '<div class="ch-body">' +
          '<div class="ch-battle"><h4>戦闘の絵 <small>盤面に立てる。空なら会話のふだんの絵</small></h4>' + charThumb(c.battle || c.faces.normal, true) +
            '<div class="ch-btns">' + pick(id, 'battle') + (c.battle ? '<button type="button" data-ch-clear="' + esc(id) + '" data-slot="battle">会話の絵と同じにする</button>' : '') + '</div></div>' +
          '<div class="ch-talk"><h4>会話の絵 <small>表情ごと。会話の欄で「名前:表情「文」」</small></h4>' + faces +
            (Object.keys(c.faces).length < CC.MAX_FACES ? '<button type="button" data-ch-addface="' + esc(id) + '">＋ 表情を足す</button>' : '') + '</div>' +
        '</div></div>';
    }).join('');
    var opt = function (sel, none) {
      return '<option value="">' + esc(none) + '</option>' + ids.map(function (id) { return '<option value="' + esc(id) + '"' + (sel === id ? ' selected' : '') + '>' + esc(d.list[id].name) + '</option>'; }).join('');
    };
    var magics = Object.keys(R.MAGIC_INFO);
    var castRows = magics.map(function (m) {
      return '<tr><th>' + esc(R.magicName(m)) + ' <small>' + esc(m) + '</small></th>' +
        '<td><select data-cast="ally" data-m="' + m + '" aria-label="' + esc(R.magicName(m)) + 'の味方">' + opt(d.cast.ally[m], '（なし。今の駒）') + '</select></td>' +
        '<td><select data-cast="enemy" data-m="' + m + '" aria-label="' + esc(R.magicName(m)) + 'の敵">' + opt(d.cast.enemy[m], '（デフォルト敵）') + '</select></td></tr>';
    }).join('');
    var dup = charsDupNames(d);
    el.home.innerHTML = '<h2>キャラ <small>会話に出す人と、盤面に立てる絵。展示モードも、保存したキャラで出る</small></h2>' +
      '<p class="lu-warn">⚠ 「このキャラで保存する」を押すと、どのパソコンの会話と駒の絵も変わります。絵は選んだときに置き場所へ上がります（保存するまでは、どこにも使われない）</p>' +
      '<section class="home-sec"><h3>キャラの一覧 <small>名前は会話の欄で使う（同じ名前は2人に付けられない）</small></h3>' + cards +
        '<div class="home-list"><button type="button" class="home-new" data-ch-add="1"' + (ids.length >= CC.MAX_CHARS ? ' disabled' : '') + '>＋ キャラを足す</button></div></section>' +
      '<section class="home-sec"><h3>魔法とキャラ <small>駒の魔法で、どのキャラの戦闘の絵を立てるか。ボス・取り巻きも、その敵の魔法で決まる</small></h3>' +
        '<table class="ch-cast"><thead><tr><th>魔法</th><th>味方</th><th>敵</th></tr></thead><tbody>' + castRows + '</tbody></table>' +
        '<p class="ch-def"><label>デフォルト敵 <small>敵で、魔法にキャラを決めていないとき</small> <select data-cast="def">' + opt(d.cast.enemyDefault, '（なし。今の駒）') + '</select></label></p></section>' +
      '<section class="home-sec"><h3>村・トロッコ <small>盤面に立てる絵（オーナー 11/13）。空なら今の形</small></h3><div class="ch-body">' +
        CC.OBJECTS.map(function (k) {
          return '<div class="ch-battle"><h4>' + esc((R.OBJECT_INFO[k] || {}).name || k) + '</h4>' + charThumb(d.objects[k], true) +
            '<div class="ch-btns">' + pick('', 'obj:' + k) + (d.objects[k] ? '<button type="button" data-ch-clear="" data-slot="obj:' + k + '">絵を外す</button>' : '') + '</div></div>';
        }).join('') + '</div></section>' +
      '<div class="home-list set-actions"><button type="button" class="primary" data-ch-save="1">このキャラで保存する</button>' +
      '<button type="button" data-ch-back="1"></button></div>' +
      '<p class="note ch-dup"' + (dup.length ? '' : ' hidden') + '>同じ名前のキャラがいます（' + esc(dup.join('・')) + '）。名前を変えてから保存してください</p>' +
      '<p class="note set-why"' + (why ? '' : ' hidden') + '>' + esc(why) + '</p>' +
      '<p class="note set-note"' + (app.charsNote ? '' : ' hidden') + '>' + esc(app.charsNote || '') + '</p>' +
      '<input type="file" accept="image/png,image/webp,image/jpeg,image/gif" hidden data-ch-file="1">';
    charsButtons();
  }
  function charsButtons() {
    var dirty = charsDirty(), why = charsWhy(), dup = charsDupNames(app.charsDraft);
    var save = el.home.querySelector('[data-ch-save]'), back = el.home.querySelector('[data-ch-back]'), dn = el.home.querySelector('.ch-dup');
    if (save) { save.disabled = !dirty || !!why || !!dup.length || !!app.charsUp; save.title = why || (dup.length ? '同じ名前のキャラがいます' : ''); }
    if (back) back.textContent = dirty ? 'やめて一覧に戻る（変えたところは捨てる）' : '一覧に戻る';
    if (dn) { dn.hidden = !dup.length; dn.textContent = '同じ名前のキャラがいます（' + dup.join('・') + '）。名前を変えてから保存してください'; }
  }
  function charsSet(id, slot, ref) {
    if (slot.indexOf('obj:') === 0) { app.charsDraft.objects[slot.slice(4)] = ref; return; }   // 村・トロッコ
    var c = app.charsDraft.list[id];
    if (!c) return;
    if (slot === 'battle') c.battle = ref;
    else if (slot.indexOf('face:') === 0) c.faces[slot.slice(5)] = ref;
  }
  // 選んだ絵を、長い辺 IMG_SIDE までに縮める（透明はそのまま。webp、使えなければ png）
  var IMG_SIDE = 768;
  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onerror = function () { reject(new Error('ファイルを読めませんでした')); };
      fr.onload = function () {
        var im = new Image();
        im.onerror = function () { reject(new Error('絵として読めませんでした')); };
        im.onload = function () {
          var k = Math.min(1, IMG_SIDE / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(im.naturalWidth * k));
          cv.height = Math.max(1, Math.round(im.naturalHeight * k));
          cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
          var out = cv.toDataURL('image/webp', 0.9);
          if (!/^data:image\/webp/.test(out) || out.length > CC.MAX_IMG) out = cv.toDataURL('image/png');
          if (out.length > CC.MAX_IMG) { reject(new Error('縮めても大きすぎました')); return; }
          resolve(out);
        };
        im.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }
  function charsUpload(file) {
    var to = app.charsPick;
    app.charsPick = null;
    if (!file || !to) return;
    app.charsUp++;
    app.charsNote = '絵を上げています…';
    renderChars();
    var fail = function (msg) { app.charsUp--; app.charsNote = ''; window.alert('絵を上げられませんでした: ' + msg); if (app.home && app.homeView === 'chars') renderChars(); };
    shrinkImage(file).then(function (data) {
      var id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      return api('PUT', 'img/' + id, { data: data }).then(function (res) {
        if (!res.ok) { fail(netWhy(res)); return; }
        CC.remember(id, data);
        app.charsUp--;
        charsSet(to.id, to.slot, 'up:' + id);
        app.charsNote = '絵を上げました（まだ保存していない）';
        if (app.home && app.homeView === 'chars') renderChars();
      });
    }, function (e) { fail(e.message); });
  }
  function charsAction(b) {
    var d = app.charsDraft;
    if (b.hasAttribute('data-ch-back')) { charsBack(); return; }
    app.charsNote = '';
    if (b.hasAttribute('data-ch-add')) {
      var nid = CC.newId(d), n = 1;
      while (charsDupNames({ list: Object.assign({ x: { name: '新しいキャラ' + n } }, d.list) }).length) n++;
      d.list[nid] = { name: '新しいキャラ' + n, color: '#57534e', faces: { normal: '' }, battle: '' };
      renderChars();
      return;
    }
    if (b.hasAttribute('data-ch-del')) {
      var id = b.getAttribute('data-ch-del');
      if (!window.confirm('「' + d.list[id].name + '」を消しますか？（会話でこのキャラを使っているステージは、名前だけの仮の絵になります。魔法の割り当ても外れます）')) return;
      delete d.list[id];
      renderChars();
      return;
    }
    if (b.hasAttribute('data-ch-pick')) {
      app.charsPick = { id: b.getAttribute('data-ch-pick'), slot: b.getAttribute('data-slot') };
      var f = el.home.querySelector('[data-ch-file]');
      f.value = '';
      f.click();
      return;
    }
    if (b.hasAttribute('data-ch-clear')) { charsSet(b.getAttribute('data-ch-clear'), b.getAttribute('data-slot'), ''); renderChars(); return; }
    if (b.hasAttribute('data-ch-addface')) {
      var c = d.list[b.getAttribute('data-ch-addface')], k = 2;
      while (c.faces['表情' + k] !== undefined) k++;
      c.faces['表情' + k] = '';
      renderChars();
      return;
    }
    if (b.hasAttribute('data-ch-delface')) { delete d.list[b.getAttribute('data-ch-delface')].faces[b.getAttribute('data-face')]; renderChars(); return; }
    if (b.hasAttribute('data-ch-save')) {
      var body = CC.clean(d);
      delete body.at;
      b.disabled = true;
      api('PUT', 'chars', body).then(function (res) {
        if (!res.ok) { window.alert('保存できませんでした: ' + netWhy(res)); charsButtons(); return; }
        body.at = res.data && res.data.at;
        app.shared.chars = body;
        applyChars();
        app.charsNote = '保存しました。会話と駒の絵が、このキャラで出ます（ほかのパソコンには1分ほどで届きます）';
        if (app.home && app.homeView === 'chars') renderChars();
      });
    }
  }
  // 名前・色は打つたびに下書きへ（画面は作り直さない）。表情の名前・魔法の割り当て・絵のファイルは、決まったとき
  el.home.addEventListener('input', function (e) {
    if (EXHIBIT || !app.home || app.homeView !== 'chars' || !CC) return;
    var t = e.target, d = app.charsDraft;
    if (t.hasAttribute('data-ch-name')) d.list[t.getAttribute('data-ch-name')].name = t.value.trim() || t.getAttribute('data-ch-name');
    else if (t.hasAttribute('data-ch-color')) d.list[t.getAttribute('data-ch-color')].color = t.value.toLowerCase();
    else return;
    app.charsNote = '';
    charsButtons();
  });
  el.home.addEventListener('change', function (e) {
    if (EXHIBIT || !app.home || app.homeView !== 'chars' || !CC) return;
    var t = e.target, d = app.charsDraft;
    if (t.hasAttribute('data-ch-file')) { charsUpload(t.files && t.files[0]); return; }
    if (t.hasAttribute('data-cast')) {
      var side = t.getAttribute('data-cast'), m = t.getAttribute('data-m');
      if (side === 'def') d.cast.enemyDefault = t.value;
      else if (t.value) d.cast[side][m] = t.value;
      else delete d.cast[side][m];
      charsButtons();
      return;
    }
    if (t.hasAttribute('data-ch-face')) {
      var c = d.list[t.getAttribute('data-ch-face')], old = t.getAttribute('data-old'), nw = t.value.trim();
      if (nw === old) return;
      if (!CC.okFace(nw) || c.faces[nw] !== undefined) { window.alert('表情の名前は、1〜' + CC.MAX_FACE + '字で、空白と「」: を使わず、ほかの表情と重ならない名前にしてください'); t.value = old; return; }
      var faces = {};
      Object.keys(c.faces).forEach(function (f) { faces[f === old ? nw : f] = c.faces[f]; });   // 並びはそのまま
      c.faces = faces;
      renderChars();
    }
  });

  function lineupAction(b) {
    if (b.hasAttribute('data-open')) { app.homeView = 'list'; openStage(b.getAttribute('data-open')); return true; }   // 行のタイトル: そのステージを開く（一覧と同じ）
    if (b.hasAttribute('data-lu-back')) { app.homeView = 'list'; renderHome(); return true; }
    return false;
  }
  // ドラッグで並び替え（≡ をつかむ。オーナー 11/13）: 開発の一覧（チュートリアル・みんなのステージ）と、展示の並びで、同じこの部品を使う。
  //   枠（.home-rows[data-list]）の中で動かすと並び替え（MOVERS の set。▲▼ と同じ置き先）。
  //   チュートリアル・メインステージ・非公開ステージは、枠は別のまま、ドラッグで行き来できる（落とすと、そのステージが移る。moveBetween）
  (function () {
    var drag = null, GROUP = ['tut', 'main', 'all'];
    var rowsOf = function (box) { return Array.prototype.filter.call(box.children, function (x) { return x.classList.contains('home-row'); }); };
    var boxesOf = function (list) {
      return (GROUP.indexOf(list) >= 0 ? GROUP : [list]).map(function (n) { return el.home.querySelector('.home-rows[data-list="' + n + '"]'); }).filter(Boolean);
    };
    el.home.addEventListener('pointerdown', function (e) {
      var g = e.target.closest && e.target.closest('[data-grip]');
      if (!g || e.button > 0 || EXHIBIT) return;
      e.preventDefault();
      if (g.hasAttribute('data-nodrag')) return;   // 並び替えられないとき（つながらない など。理由は title）
      var row = g.closest('.home-row');
      drag = { list: row.parentNode.getAttribute('data-list'), row: row };
      row.classList.add('dragging');
      try { g.setPointerCapture(e.pointerId); } catch (x) { /* つかめなくても、window で追う */ }
    });
    window.addEventListener('pointermove', function (e) {
      if (!drag) return;
      // 指のある枠（なければ今いる枠）の中で、指より下にある最初の行の前へ
      var boxes = boxesOf(drag.list);
      var box = boxes.filter(function (b) { var r = b.getBoundingClientRect(); return e.clientY >= r.top - 14 && e.clientY <= r.bottom + 14; })[0] || drag.row.parentNode;
      var before = rowsOf(box).filter(function (x) { if (x === drag.row) return false; var r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; })[0] || null;
      if (drag.row.parentNode !== box || before !== drag.row.nextElementSibling) {
        if (before) box.insertBefore(drag.row, before);
        else { var last = rowsOf(box).filter(function (x) { return x !== drag.row; }).pop(); box.insertBefore(drag.row, last ? last.nextSibling : box.firstChild); }
      }
      boxes.forEach(function (b) { b.classList.toggle('drop-on', b === box && b.getAttribute('data-list') !== drag.list); });
    });
    var end = function () {
      if (!drag) return;
      var d = drag, box = d.row.parentNode, to = box.getAttribute('data-list'), key = d.row.getAttribute('data-key');
      var rows = rowsOf(box), i = rows.indexOf(d.row);
      var before = i + 1 < rows.length ? rows[i + 1].getAttribute('data-key') : null, prev = i > 0 ? rows[i - 1].getAttribute('data-key') : null;
      drag = null;
      if (to !== d.list) { moveBetween(d.list, key, to, before, prev); return; }
      var m = MOVERS[to], now = m.get(), next = SIO.placeAt(now, key, before, prev);
      if (JSON.stringify(next) !== JSON.stringify(now)) m.set(next);
      else if (app.homeView === 'lineup') renderLineup(); else renderHome();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  })();
  // 枠の間を動かす（オーナー 11/16）: メインステージ ⇄ 非公開ステージは、メインステージの並び（展示の並びの pick）に入れる・外すだけ。
  //   チュートリアルとの間は、そのステージが移る（moveAcross）。チュートリアル → メインは、非公開ステージへ移してからメインに入れる
  function moveBetween(from, key, to, before, prev) {
    if (from !== 'tut' && to !== 'tut') {
      var why = orderWhy();
      if (why) { window.alert(why); renderHome(); return; }
      if (to === 'main') { saveMain(SIO.placeAt(mainList(), key, before, prev)); return; }
      var rest = mainList().filter(function (nm) { return nm !== key; });
      saveMain(rest);
      saveOrder('all', SIO.placeAt(hiddenList(), key, before, prev).concat(rest));
      return;
    }
    if (to === 'main') { moveAcross('tut', key, 'all', null, null, function (nk) { saveMain(SIO.placeAt(mainList(), nk, before, prev)); }); return; }
    moveAcross(from === 'main' ? 'all' : from, key, to, before, prev);
  }
  // 枠の間を動かす（チュートリアル ⇄ みんなのステージ。オーナー 11/13）: 写しではなく、そのステージが移る。
  //   置き場所が、動かした先へ置いてから元を消し、展示の並び・プレイ集の記録が指している先も付け替える。
  //   then: 動かせたら、動かした先での鍵（名前か id）で呼ぶ（チュートリアル → メインステージで使う）
  function moveAcross(from, key, to, before, prev, then) {
    var why = tutEditWhy() || orderWhy() || (from === 'tut' && tutIds().length <= 1 ? 'チュートリアルの最後の1つは動かせません' : '');
    if (why) { window.alert(why); renderHome(); return; }
    var full = to === 'all' ? sharedList() : MOVERS[to].get(), NEW = '\u0000new', placed = SIO.placeAt(full, NEW, before, prev);
    var where = then ? 'メインステージ' : to === 'tut' ? 'チュートリアル' : '非公開ステージ';
    var name = from === 'tut' ? stageName(R.findPreset(key)) : key;
    api('POST', 'move', { from: from, key: key, order: full, before: placed[placed.indexOf(NEW) + 1] || null }).then(function (res) {
      if (!res.ok) window.alert('動かせませんでした: ' + netWhy(res));
      fetchShared().then(function () {
        if (!app.home || app.homeView !== 'list') return;
        if (res.ok) { addLog('「' + name + '」を' + where + 'へ動かした', 'system'); homeNote('「' + name + '」を' + where + 'へ動かした'); }
        else renderHome();
        if (res.ok && then && res.data.key) then(res.data.key);
      });
    });
  }

  // ---------------------------------------------------------------
  // プレイ集（オーナー 11/10）: 遊んでクリアした攻略を記録して流す（見ているだけで楽しいかの確かめ・映像用）。開発モードだけ
  //   記録はターンごとの操作（plays.js）。流すときは、遊ぶときと同じルールの関数を順に呼ぶ（結果は毎回ルールで計算し直す）。
  //   記録はステージの背番号を指すので、ステージの名前を変えてもついていく。
  //   一覧を開いたら、どの記録も頭から最後まで打って確かめ、クリアにならないものは ⚠（まとめて流すときは外す）
  // ---------------------------------------------------------------
  function kindName(k) { return pt(k === 'tut' ? 'kindTut' : k === 'all' ? 'kindAll' : 'kindMine'); }
  // 今遊んでいるステージ（記録が指すもの）。{ kind, uid, name } か null
  function curStageRef() {
    var id = app.scenario, p = id ? R.findPreset(id) : null;
    if (!p) return null;
    if (testing() && app.draft.tut) return { kind: 'tut', uid: 'tut:' + app.draft.tut, name: app.draft.name };   // チュートリアルを直してテストプレイ中
    if (!p.custom) return { kind: 'tut', uid: 'tut:' + id, name: stageName(p) };
    if (p.shared) {
      var nm = refId(id), rec = app.shared.stages[nm];
      return rec ? { kind: 'all', uid: P.uidOf(rec, nm), name: nm } : null;
    }
    if (testing() && app.draft.uid) return { kind: 'mine', uid: app.draft.uid, name: app.draft.name };
    var own = stageStore() || {};
    return own[p.name] ? { kind: 'mine', uid: P.uidOf(own[p.name], p.name), name: p.name } : null;
  }
  // 記録のステージを背番号で探す。{ name, def, id か reg（遊ぶときと同じ道で読めるように足す） } か null
  function findStage(ref) {
    if (!ref) return null;
    if (ref.kind === 'tut') {
      var tid = ref.uid.slice(4), tp = R.findPreset(tid);
      return tp && !tp.custom ? { name: stageName(tp), def: tp, id: tid } : null;
    }
    if (ref.kind === 'all') {
      var hit = sharedList().filter(function (nm) { return P.uidOf(app.shared.stages[nm], nm) === ref.uid; })[0];
      return hit ? { name: hit, def: app.shared.stages[hit].def, reg: function () { return registerShared(hit); } } : null;
    }
    var own = stageStore() || {}, mine = ownList().filter(function (nm) { return P.uidOf(own[nm], nm) === ref.uid; })[0];
    if (!mine) return null;
    var rec = own[mine];
    return { name: mine, def: rec.def, reg: function () {
      var def = SIO.clone(rec.def);
      def.id = SIO.PREFIX + mine; def.name = mine; def.custom = true; def.tutorial = true;
      registerStage(def, fillTexts(rec.texts, mine));
      return def.id;
    } };
  }
  // 記録の頭（遊び始めの盤面。loadScenario と同じ R.loadPreset → R.startBattle）。{ id, name, state } か null
  function stageStart(ref) {
    var f = findStage(ref);
    if (!f) return null;
    try {
      var id = f.id || f.reg(), s = R.loadPreset(id);
      return s ? { id: id, name: f.name, state: R.startBattle(s).state } : null;
    } catch (e) { return null; }
  }

  // 記録の置き場所: 自分のステージの分はこのブラウザ、チュートリアル・みんなのステージの分は共有の置き場所
  function ownPlays() { try { var raw = window.localStorage.getItem(PLAYS_KEY); return raw ? JSON.parse(raw) : {}; } catch (e) { return null; } }
  function ownPlaysSet(o) { try { window.localStorage.setItem(PLAYS_KEY, JSON.stringify(o)); return true; } catch (e) { return false; } }
  function allPlays() {
    var out = [], own = ownPlays() || {}, cloud = app.shared.plays || {};
    Object.keys(cloud).forEach(function (k) { if (P.valid(cloud[k]) && cloud[k].stage.kind !== 'mine') out.push(cloud[k]); });
    Object.keys(own).forEach(function (k) { if (P.valid(own[k]) && own[k].stage.kind === 'mine') out.push(own[k]); });
    return out;
  }
  function findPlay(id) { return allPlays().filter(function (r) { return r.id === id; })[0] || null; }
  function playsWhy() {
    if (!app.shared.loaded) return pt('whyLoading');
    if (!app.shared.ok) return pt('whyOffline', app.shared.why);
    if (!app.shared.hasPlays) return pt('whyOld');
    return '';
  }
  // 記録を置く・消す。done(ok, なぜ)
  function putPlay(rec, done) {
    if (rec.stage.kind === 'mine') {
      var own = ownPlays();
      if (!own) { done(false, pt('cantKeep')); return; }
      own[rec.id] = rec;
      done(ownPlaysSet(own), pt('cantKeep'));
      return;
    }
    if (playsWhy()) { done(false, playsWhy()); return; }
    api('PUT', 'plays/' + encodeURIComponent(rec.id), rec).then(function (res) {
      if (!res.ok) { done(false, netWhy(res)); return; }
      app.shared.plays[rec.id] = rec;
      done(true);
    });
  }
  function dropPlay(rec, done) {
    if (rec.stage.kind === 'mine') {
      var own = ownPlays();
      if (!own) { done(false, pt('cantKeep')); return; }
      delete own[rec.id];
      done(ownPlaysSet(own), pt('cantKeep'));
      return;
    }
    api('DELETE', 'plays/' + encodeURIComponent(rec.id)).then(function (res) {
      if (!res.ok) { done(false, netWhy(res)); return; }
      delete app.shared.plays[rec.id];
      done(true);
    });
  }

  // クリアしたら、上のバーに「この攻略を保存する」（開発モード）
  function renderSavePlay() {
    var b = el.btnSavePlay;
    if (!b) return;
    var on = !EXHIBIT && !app.editMode && !app.home && !app.replay && app.state.result === 'win' && app.rec.length > 0 && !!curStageRef();
    b.hidden = !on;
    if (!on) return;
    b.disabled = !!app.recSaved || app.busy;
    b.textContent = app.recSaved ? pt('saved') : pt('save');
    b.title = app.recSaved ? pt('savedTitle', app.recSaved) : pt('saveTitle');
  }
  // 保存: 迷った手をまとめ、頭から打ち直してクリアになるのを確かめてから、名前を付けて置く
  function savePlay() {
    var ref = curStageRef();
    if (!ref || app.state.result !== 'win' || !app.rec.length || app.recSaved || app.replay) return;
    if (ref.kind !== 'mine' && playsWhy()) { window.alert(pt('cantSave', playsWhy())); return; }
    if (ref.kind === 'mine') keepDraft();   // 背番号をステージに書いておく
    var st = stageStart(ref);
    if (!st) { window.alert(pt('noStage')); return; }
    var ops = P.tidy(R, st.state, app.rec), chk = P.check(R, st.state, { turns: P.split(ops) });
    if (!chk.ok) { ops = app.rec.slice(); chk = P.check(R, st.state, { turns: P.split(ops) }); }
    if (!chk.ok) { window.alert(pt('notClear', chk.why)); return; }
    var same = allPlays().filter(function (r) { return r.stage.kind === ref.kind && r.stage.uid === ref.uid; }).length;
    var name = window.prompt(pt('askName'), pt('defaultName', SIO.plainTitle(ref.name), chk.turns) + (same ? '（' + (same + 1) + '）' : ''));
    if (name === null) return;
    name = String(name).trim().slice(0, 40) || pt('noName');
    var rec = { id: P.newId('p'), name: name, stage: ref, turns: P.split(ops), at: Date.now() };
    putPlay(rec, function (ok, why) {
      if (!ok) { window.alert(pt('saveFailed', why)); return; }
      app.recSaved = name;
      say(pt('savedSay', name));
      render();
    });
  }

  // 一覧を開いたときの確かめ（記録・ステージの中身が同じなら、前の答えを使う）
  var playChecks = {};
  function playStatus(rec) {
    var f = findStage(rec.stage);
    if (!f) return { ok: false, missing: true, why: pt('missing') };
    var sig = JSON.stringify([rec.turns, f.def, f.name]), c = playChecks[rec.id];
    if (c && c.sig === sig) return c.res;
    var st = stageStart(rec.stage);
    var res = st ? P.check(R, st.state, rec) : { ok: false, why: pt('cantBuild') };
    playChecks[rec.id] = { sig: sig, res: res };
    return res;
  }
  // 流し方（このブラウザに覚える）
  function playOptLoad() {
    var o = {};
    try { o = JSON.parse(window.localStorage.getItem(PLAYS_OPT_KEY) || '{}') || {}; } catch (e) { o = {}; }
    var sel = o.sel && typeof o.sel === 'object' ? o.sel : {};
    return { order: o.order === 'random' ? 'random' : 'seq', end: o.end === 'loop' ? 'loop' : 'stop',
      speed: B.plays.speeds.indexOf(o.speed) >= 0 ? o.speed : 1, sel: { stages: sel.stages || {}, recs: sel.recs || {} } };
  }
  function playOptSave() { try { window.localStorage.setItem(PLAYS_OPT_KEY, JSON.stringify(app.playOpt)); } catch (e) { /* 覚えられなくても流せる */ } }
  app.playOpt = playOptLoad();
  // ステージごとに分けた一覧: チュートリアル（①②③の順）→ みんなのステージ → 自分のステージ → 見つからないもの。記録は保存した順
  function playGroups() {
    var groups = {}, keys = [], rank = { tut: 0, all: 1, mine: 2 };
    allPlays().forEach(function (rec) {
      var k = rec.stage.kind + ':' + rec.stage.uid;
      if (!groups[k]) {
        var f = findStage(rec.stage);
        groups[k] = { key: k, kind: rec.stage.kind, name: f ? f.name : rec.stage.name || '？', found: !!f, recs: [],
          tut: rec.stage.kind === 'tut' ? tutList().indexOf(rec.stage.uid.slice(4)) : 0 };
        keys.push(k);
      }
      groups[k].recs.push({ rec: rec, st: playStatus(rec) });
    });
    return keys.map(function (k) { return groups[k]; }).sort(function (a, b) {
      return (a.found ? 0 : 1) - (b.found ? 0 : 1) || rank[a.kind] - rank[b.kind] || a.tut - b.tut || String(a.name).localeCompare(String(b.name), 'ja');
    }).map(function (g) { g.recs.sort(function (a, b) { return (a.rec.at || 0) - (b.rec.at || 0); }); return g; });
  }
  // 流すもの。scope: { group: ステージの鍵 } か { rec: 記録の id }。なければ、選んだもの（何も選んでいなければ全部）。
  //   クリアにならない記録は外す（記録を1つだけ流すときは、どこでずれるかを見られるように流す）
  function playItems(scope, groups) {
    var gs = groups || playGroups(), sel = app.playOpt.sel, picked = [];
    gs.forEach(function (g) {
      g.recs.forEach(function (x) {
        var on = scope ? (scope.group === g.key || scope.rec === x.rec.id) : (sel.stages[g.key] || sel.recs[x.rec.id]);
        if (on) picked.push({ g: g, x: x });
      });
    });
    if (!scope && !picked.length) gs.forEach(function (g) { g.recs.forEach(function (x) { picked.push({ g: g, x: x }); }); });
    return picked.filter(function (p) { return !p.x.st.missing && (p.x.st.ok || (scope && scope.rec)); })
      .map(function (p) { return { key: p.g.key, rec: p.x.rec }; });
  }
  function renderPlays() {
    var o = app.playOpt, gs = playGroups(), sel = o.sel, why = playsWhy();
    var anySel = gs.some(function (g) { return sel.stages[g.key] || g.recs.some(function (x) { return sel.recs[x.rec.id]; }); });
    var n = playItems(null, gs).length;
    var chip = function (attr, val, now, label) {
      return '<button type="button" class="chip' + (val === now ? ' on' : '') + '" ' + attr + '="' + esc(val) + '" aria-pressed="' + (val === now) + '">' + esc(label) + '</button>';
    };
    var row = function (label, chips) { return '<div class="home-filter"><span class="filter-label">' + esc(label) + '</span>' + chips + '</div>'; };
    var recRow = function (x) {
      var r = x.rec, st = x.st;
      return '<div class="home-row pl-row' + (st.ok ? '' : ' drift') + '">' +
        '<label class="pl-check" title="' + esc(pt('pick')) + '"><input type="checkbox" data-pl-sr="' + esc(r.id) + '"' + (sel.recs[r.id] ? ' checked' : '') + '></label>' +
        '<span class="home-title pl-name">' + esc(r.name) + '</span>' +
        '<span class="pl-info">' + esc(pt('turns', r.turns.length)) + '・' + esc(fmtTime(r.at)) + '</span>' +
        '<span class="pl-state' + (st.ok ? '' : ' danger') + '">' + esc(st.ok ? pt('ok') : pt('drifted', st.why)) + '</span>' +
        '<span class="row-btns"><button type="button" data-pl-play-r="' + esc(r.id) + '"' + (st.missing ? ' disabled' : '') + ' title="' + esc(st.ok ? pt('playOne') : pt('playDrift')) + '">▶</button>' +
        '<button type="button" data-pl-rename="' + esc(r.id) + '">' + esc(pt('rename')) + '</button>' +
        '<button type="button" class="home-del" data-pl-del="' + esc(r.id) + '">' + esc(pt('del')) + '</button></span></div>';
    };
    var group = function (g) {
      var okN = g.recs.filter(function (x) { return x.st.ok; }).length;
      return '<section class="home-sec pl-group' + (g.found ? '' : ' missing') + '"><h3 class="pl-head">' +
        '<label class="pl-check"><input type="checkbox" data-pl-sg="' + esc(g.key) + '"' + (sel.stages[g.key] ? ' checked' : '') + (g.found ? '' : ' disabled') + '> ' + esc(SIO.plainTitle(g.name)) + '</label>' +
        ' <small>' + esc(kindName(g.kind) + (g.found ? '' : pt('groupMissing'))) + '</small>' +
        (okN ? ' <button type="button" class="pl-play" data-pl-play-g="' + esc(g.key) + '">' + esc(pt('playGroup', okN)) + '</button>' : '') + '</h3>' +
        '<div class="home-rows">' + g.recs.map(recRow).join('') + '</div></section>';
    };
    el.home.innerHTML = '<h2>' + esc(pt('title')) + ' <small>' + esc(pt('lead')) + '</small></h2>' +
      '<section class="home-sec pl-opts">' +
      row(pt('order'), chip('data-pl-order', 'seq', o.order, pt('seq')) + chip('data-pl-order', 'random', o.order, pt('random'))) +
      row(pt('end'), chip('data-pl-end', 'stop', o.end, pt('stop')) + chip('data-pl-end', 'loop', o.end, pt('loop'))) +
      row(pt('speed'), B.plays.speeds.map(function (v) { return chip('data-pl-speed', String(v), String(o.speed), '×' + v); }).join('')) +
      '<div class="home-list pl-go"><button type="button" class="primary home-new" data-pl-play="1"' + (n ? '' : ' disabled') + '>' +
      esc(anySel ? pt('playSel', n) : pt('playAll', n)) + '</button>' +
      (anySel ? '<button type="button" class="home-new" data-pl-clear="1">' + esc(pt('clearSel')) + '</button>' : '') + '</div>' +
      '<p class="note">' + esc(pt('note')) + '</p>' +
      '</section>' +
      (why ? '<p class="note">' + esc(why) + '</p>' : '') +
      (gs.length ? gs.map(group).join('') : '<section class="home-sec"><p class="muted">' + esc(pt('empty')) + '</p></section>') +
      '<div class="home-list"><button type="button" class="home-new" data-pl-back="1">' + esc(pt('back')) + '</button></div>';
  }
  function playsAction(b) {
    var o = app.playOpt, id;
    if (b.hasAttribute('data-pl-back')) { app.homeView = 'list'; renderHome(); return; }
    if (b.hasAttribute('data-pl-order')) { o.order = b.getAttribute('data-pl-order'); playOptSave(); renderPlays(); return; }
    if (b.hasAttribute('data-pl-end')) { o.end = b.getAttribute('data-pl-end'); playOptSave(); renderPlays(); return; }
    if (b.hasAttribute('data-pl-speed')) { o.speed = Number(b.getAttribute('data-pl-speed')); playOptSave(); renderPlays(); return; }
    if (b.hasAttribute('data-pl-clear')) { o.sel = { stages: {}, recs: {} }; playOptSave(); renderPlays(); return; }
    if (b.hasAttribute('data-pl-play')) { startReplay(playItems(null)); return; }
    if (b.hasAttribute('data-pl-play-g')) { startReplay(playItems({ group: b.getAttribute('data-pl-play-g') })); return; }
    if (b.hasAttribute('data-pl-play-r')) { startReplay(playItems({ rec: b.getAttribute('data-pl-play-r') })); return; }
    if ((id = b.getAttribute('data-pl-rename'))) {
      var r = findPlay(id);
      if (!r) return;
      var name = window.prompt(pt('askRename'), r.name);
      if (name === null || !String(name).trim() || String(name).trim() === r.name) return;
      var nr = SIO.clone(r);
      nr.name = String(name).trim().slice(0, 40);
      putPlay(nr, function (ok, why) { if (!ok) window.alert(pt('renameFailed', why)); if (app.home && app.homeView === 'plays') renderPlays(); });
      return;
    }
    if ((id = b.getAttribute('data-pl-del'))) {
      var d = findPlay(id);
      if (!d || !window.confirm(pt('confirmDel', d.name) + (d.stage.kind === 'mine' ? '' : '\n' + pt('confirmDelAll')) + pt('confirmDelAsk'))) return;
      dropPlay(d, function (ok, why) {
        if (!ok) window.alert(pt('delFailed', why));
        delete o.sel.recs[id];
        playOptSave();
        if (app.home && app.homeView === 'plays') renderPlays();
      });
    }
  }
  el.home.addEventListener('change', function (e) {
    if (EXHIBIT || !app.home || app.homeView !== 'plays') return;
    var t = e.target, sel = app.playOpt.sel, k;
    if ((k = t.getAttribute('data-pl-sg'))) { if (t.checked) sel.stages[k] = true; else delete sel.stages[k]; }
    else if ((k = t.getAttribute('data-pl-sr'))) { if (t.checked) sel.recs[k] = true; else delete sel.recs[k]; }
    else return;
    playOptSave();
    renderPlays();
  });

  // ---------------------------------------------------------------
  // プレイ集を流す（映像用。オーナー 11/10「展示の待ち受けではなく、映像用として裏で流すもの」）
  //   ステージ名を短く出す → 人が押すのと同じ所を順に押す（選ぶ → 移動 → 向き → 構える → 発動）。演出は遊ぶ画面のまま、待ち時間だけ変える。
  //   上のバー・遊ぶ操作は隠す（展示の遊ぶ画面と同じ見た目）。マウスを動かすと「■ 止める」が出て、少しで消える。Esc でも止まる
  // ---------------------------------------------------------------
  function rpMs(k) { var rp = app.replay; return Math.round((B.plays[k] || 0) / ((rp && rp.speed) || 1)); }
  // 流しているときの、出来事ごとの間: 動きは速めに、シナジー・超常現象（決め手。③の火山も）はしっかり
  function rpStepWait(events) {
    var any = function (f) { return events.some(f); }, all = function (f) { return events.every(f); };
    if (any(function (e) { return e.type === 'finisher' || (e.type === 'kindle' && e.made === 'volcano'); })) return rpMs('synergyMs');
    if (any(function (e) { return e.type === 'cast' && e.order; })) return rpMs('castMs');
    if (all(function (e) { return e.type === 'stance'; })) return rpMs('gapMs');
    if (all(function (e) { return e.type === 'move' || e.type === 'mud' || e.type === 'treasure'; })) return rpMs('moveMs');
    return rpMs('stepMs');
  }
  // 決め手を起こす構えの発動（その出来事の前に「ため」を見せる）。{ 出来事の番号: 発動 }
  function rpCharges(steps) {
    var out = null;
    steps.forEach(function (st, i) {
      if (!st.events.some(function (e) { return e.type === 'finisher'; })) return;
      var cast = st.events.filter(function (e) { return e.type === 'cast' && e.order && e.side === 'ally'; })[0];
      if (cast) (out = out || {})[i] = cast;
    });
    return out;
  }
  // 盤面のマスに重ねる光（構えた場所・ため）。cls は style.css、長さは速さに合わせる
  function fxCells(cells, cls, ms) {
    var w = cellEls[0] && cellEls[0].el.getBoundingClientRect().width;
    (cells || []).forEach(function (c) {
      var p = cellCenter(c[0], c[1]);
      if (!p) return;
      var d = document.createElement('div');
      d.className = cls;
      d.style.left = p.x + 'px';
      d.style.top = p.y + 'px';
      if (w) { d.style.width = w + 'px'; d.style.height = w + 'px'; }
      d.style.animationDuration = ms + 'ms';
      el.fx.appendChild(d);
      setTimeout(function () { d.remove(); }, ms + 80);
    });
  }
  function fxCharge(e) {
    var ms = rpMs('chargeMs');
    fxCells(e.cells, 'rp-charge-cell', ms);
    if (e.from) fxCells([e.from], 'rp-charge', ms);
  }
  function rpLater(fn, ms) {
    var rp = app.replay;
    if (!rp) return;
    clearTimeout(rp.timer);
    rp.timer = setTimeout(function () { if (app.replay === rp) fn(); }, ms);
  }
  // ステージ名の札（title が null ならしまう）
  function rpCard(title, sub, warn) {
    if (!el.rpCard) return;
    el.rpCard.hidden = title === null;
    if (title === null) return;
    el.rpCard.classList.toggle('warn', !!warn);
    el.rpCard.innerHTML = '<span class="rp-title">' + esc(title) + '</span>' + (sub ? '<span class="rp-sub">' + esc(sub) + '</span>' : '');
  }
  // 止めるボタンの欄: マウスを動かしたら出し、しばらく動かさなければしまう（映像に映らないように。マウスの矢印も消す）
  function rpBar(show) {
    var rp = app.replay, html = document.documentElement;
    if (!el.rpBar) return;
    clearTimeout(rpBar.timer);
    el.rpBar.hidden = !rp;
    if (!rp) { html.classList.remove('rp-idle'); return; }
    el.rpBar.classList.toggle('show', !!show);
    html.classList.toggle('rp-idle', !show);
    if (show && !rp.ended) rpBar.timer = setTimeout(function () { rpBar(false); }, B.plays.barHideMs);
  }
  function rpBarText() {
    var rp = app.replay;
    if (!rp || !el.rpNow) return;
    el.rpNow.textContent = rp.ended ? pt('ended') : rp.cur ? pt('nowPlaying', SIO.plainTitle(rp.cur.stage), rp.cur.rec.name) : '';
    el.rpSpeed.innerHTML = B.plays.speeds.map(function (v) {
      return '<button type="button" class="chip' + (v === rp.speed ? ' on' : '') + '" data-rpspeed="' + v + '">×' + v + '</button>';
    }).join('');
  }
  function startReplay(items) {
    if (!items.length) { window.alert(pt('nothing')); return; }
    if (app.draft) keepDraft();
    var o = app.playOpt;
    app.replay = { list: P.playlist(items, { order: o.order, end: o.end }), size: items.length, speed: o.speed, cur: null, timer: null, ended: false };
    document.documentElement.classList.add('replaying');
    showHome(false);
    app.sel = null; clearPlans(); app.editPick = null; app.info = null;
    app.aboveH = null;
    rpBar(true);
    rpNext(0);
  }
  // 次の記録へ（ステージを読み、ステージ名を出してから始める）
  function rpNext(skips) {
    var rp = app.replay;
    if (!rp) return;
    var it = rp.list.next();
    if (!it) { rpFinish(); return; }
    var st = stageStart(it.rec.stage);
    if (!st) { if (skips > rp.size) rpFinish(); else rpNext(skips + 1); return; }   // 流している間に消えたステージは飛ばす
    rp.cur = { rec: it.rec, ops: P.flat(it.rec.turns), i: 0, stage: st.name };
    loadScenario(st.id);
    app.history = [];
    rpCard(SIO.plainTitle(st.name), it.rec.name);
    rpBarText();
    rpLater(function () { rpCard(null); rpLater(rpStep, rpMs('gapMs') + 250); }, rpMs('titleMs'));
  }
  // 手を1つ打つ。打てない手があれば、ずれたことを出して次の記録へ
  function rpStep() {
    var rp = app.replay, c = rp && rp.cur;
    if (!c) return;
    if (app.state.result || c.i >= c.ops.length) { rpEnd(app.state.result === 'win' ? '' : pt('driftNoClear')); return; }
    var op = c.ops[c.i++], turn = 1;
    for (var k = 0; k < c.i - 1; k++) if (c.ops[k][0] === 'fire') turn++;
    var fail = function (why) { rpEnd(pt('driftOp', turn, why)); };
    var next = function () { rpLater(rpStep, rpMs('gapMs')); };
    if (op[0] === 'move' || op[0] === 'act') {
      var u = R.findUnit(app.state, op[1]);
      if (!u) { fail(pt('noAlly')); return; }
      app.sel = u.id; app.plan = { dir: u.facing };   // 選ぶ（動ける所が緑に光る）
      render();
      rpLater(function () {
        if (op[0] === 'move') {
          var mv = R.move(app.state, u.id, [op[2], op[3]]);
          if (!mv.ok) { fail(mv.error); return; }
          play(mv.steps, mv.state, function () {
            // 構えたまま動いたら、動いた先の構えの形を光らせる（次の手で向きを変えるなら、そちらで光らせる）
            var nx = c.ops[c.i], aims = nx && nx[0] === 'act' && nx[1] === u.id;
            var mu = R.findUnit(app.state, u.id), fa = mu && mu.stance && !aims ? R.forecast(app.state).allies.filter(function (p) { return p.id === u.id; })[0] : null;
            if (!fa) { next(); return; }
            fxCells(fa.cells, 'rp-mark', rpMs('markMs'));
            rpLater(function () { app.sel = null; app.plan = null; render(); next(); }, rpMs('markMs'));
          });
          return;
        }
        var turned = (app.plan && app.plan.dir) !== op[2];
        app.sel = u.id; app.plan = { dir: op[2] };   // 向く（魔法が届く形が向きに合わせて変わる）
        render();
        rpLater(function () {
          var r = R.act(app.state, u.id, { dir: op[2], shoot: op[3] === 1 });
          if (!r.ok) { fail(r.error); return; }
          play(r.steps, r.state, function () {
            var ev = r.events.filter(function (e) { return e.type === 'stance'; })[0];
            if (ev) fxCells(ev.cells, 'rp-mark', rpMs('markMs'));   // 構えた場所を光らせる（あとで効いてくる一手を追えるように）
            rpLater(function () { app.sel = null; app.plan = null; render(); next(); }, rpMs('markMs'));
          });
        }, turned ? rpMs('aimMs') : rpMs('gapMs'));
      }, rpMs('selectMs'));
      return;
    }
    if (op[0] === 'order') {
      var ro = R.reorderStance(app.state, op[1], op[2]);
      if (!ro.ok) { fail(ro.error); return; }
      app.state = ro.state;
      render();
      rpLater(rpStep, rpMs('orderMs'));
      return;
    }
    app.sel = null; app.plan = null;   // 発動・クリアする
    render();
    rpLater(function () {
      var t = op[0] === 'fire' ? R.endTurn(app.state) : R.claimSeal(app.state);
      if (!t.ok) { fail(t.error); return; }
      if (op[0] === 'fire') { app.chain = []; app.chainCombo = null; }
      play(t.steps, t.state, next, rpCharges(t.steps));
    }, rpMs('beforeFireMs'));
  }
  // 記録の終わり（クリア・ずれ）。少し見せてから次へ
  function rpEnd(drift) {
    var rp = app.replay;
    if (!rp) return;
    app.sel = null; app.plan = null;
    render();
    if (drift) rpCard(pt('drift'), drift, true);
    rpLater(function () { rpCard(null); rpNext(0); }, rpMs('endMs') + (drift ? 1500 : 0));
  }
  // 最後まで流した（止まる）: 最後の盤面のまま、止めるボタンの欄を出しておく
  function rpFinish() {
    var rp = app.replay;
    if (!rp) return;
    rp.ended = true;
    rp.cur = null;
    rpBarText();
    rpBar(true);
  }
  function stopReplay() {
    var rp = app.replay;
    if (!rp) return;
    clearTimeout(rp.timer);
    app.replay = null;
    if (app.playback) { clearTimeout(app.playback.timer); app.playback = null; }
    midStop();
    app.busy = false;
    app.sel = null; clearPlans(); app.hl = {}; app.flash = {}; app.chain = null; app.chainCombo = null;
    app.history = [];
    recClear();
    rpCard(null);
    rpBar(false);
    el.fx.innerHTML = '';
    el.banner.classList.remove('show');
    document.documentElement.classList.remove('replaying');
    app.aboveH = null;
    showHome(true, 'plays');
    render();
  }
  if (el.rpStop) { el.rpStop.innerHTML = esc(pt('stopBtn')) + ' <kbd>Esc</kbd>'; el.rpStop.addEventListener('click', stopReplay); }
  if (el.rpSpeed) el.rpSpeed.setAttribute('aria-label', pt('speedLabel'));
  if (el.rpSpeed) el.rpSpeed.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-rpspeed]'), rp = app.replay;
    if (!b || !rp) return;
    rp.speed = app.playOpt.speed = Number(b.getAttribute('data-rpspeed'));
    playOptSave();
    rpBarText();
    rpBar(true);
  });
  document.addEventListener('pointermove', function () { if (app.replay) rpBar(true); });

  // ---------------------------------------------------------------
  // 開発モードの最初の画面（IMPROVE_v3 段2）: チュートリアルと自分のステージの一覧
  //   ステージを押すと遊ぶ側で開く（E で作る側へ。チュートリアルは「〜のコピー」が自分のステージにできる）。
  //   「＋ 新しく作る」は作る側で開く。自分のステージは確かめてから消せる。⌂ で、いつでもここへ戻る（作っていた盤面は残る）
  // ---------------------------------------------------------------
  function ownList() {
    var stages = stageStore() || {};
    return Object.keys(stages).sort(function (a, b) { return (stages[b].at || 0) - (stages[a].at || 0); });   // 新しく直した順
  }
  // みんなのステージの並び: 手で決めた順番（共有の置き場所の order.all）。順番に入っていない新しいステージは、共有した順に末尾へ（オーナー 11/12）
  function sharedList() {
    var st = app.shared.stages;
    return SIO.applyOrder(Object.keys(st).sort(function (a, b) { return (st[a].at || 0) - (st[b].at || 0); }), (app.shared.order || {}).all);
  }
  // チュートリアルの並び: 手で決めた順番（order.tut）。なければ①②③の順
  function tutList() { return SIO.applyOrder(tutIds(), (app.shared.order || {}).tut); }
  // メインステージ（オーナー 11/16）: みんなのステージのうち、展示の「ステージを選んで遊ぶ」に出すもの。
  //   並びは展示の並びの pick（'all:名前'。前の 'tut:' は読まない）。残りは非公開ステージ（展示に出ない）
  function mainList() {
    var st = app.shared.stages, seen = {};
    return lineupGet().pick.filter(function (r) { return refKind(r) === 'all'; }).map(refId)
      .filter(function (nm) { if (!st[nm] || seen[nm]) return false; seen[nm] = true; return true; });
  }
  function hiddenList() { var m = mainList(); return sharedList().filter(function (nm) { return m.indexOf(nm) < 0; }); }
  // メインステージの並びを置く（先に画面を変えてから。保存できなかったら、読み直して元に戻す）
  function saveMain(names) {
    var lu = { start: lineupGet().start, pick: names.map(function (nm) { return 'all:' + nm; }) };
    var put = function (at) { app.shared.lineup = { start: lu.start, pick: lu.pick, at: at || Date.now() }; if (app.home && app.homeView === 'list') renderHome(); };
    put();
    api('PUT', 'lineup', lu).then(function (res) {
      if (res.ok) { put(res.data.at); return; }
      window.alert('メインステージを保存できませんでした: ' + netWhy(res));
      fetchShared().then(function () { if (app.home && app.homeView === 'list') renderHome(); });
    });
  }
  // ---------------------------------------------------------------
  // 並び替えの部品（オーナー 11/12）: ▲▼ のボタンと、押したときの動きは、どの一覧でもここの1つ。
  //   一覧ごとに違うのは「今の並び（get）」と「新しい並びの置き先（set）」だけ（MOVERS）。並べ方そのものは SIO.moveTo。
  //   tut・main・all は共有の置き場所へすぐ保存する（次に開いても、どのパソコンでも同じ順番）
  // ---------------------------------------------------------------
  var MOVERS = {
    tut: { get: tutList, set: function (l) { saveOrder('tut', l); } },
    main: { get: mainList, set: function (l) { saveMain(l); } },
    all: { get: hiddenList, set: function (l) { saveOrder('all', l.concat(mainList())); } }   // 非公開ステージ（メインの分は後ろに足して、みんなのステージの並びに置く）
  };
  function orderWhy() {
    return !app.shared.loaded ? '読み込み中…' : !app.shared.ok ? app.shared.why + '（つながると並び替えられます）' :
      !app.shared.hasOrder ? '共有の置き場所がまだ古いので、並び替えられません（公開すると使えます）' : '';
  }
  // ▲▼。from: 並びの中の今の位置。prev・next: 1つ上・1つ下に見えている行の位置（なければ -1）。why があれば押せない（理由を出す）
  function moveBtns(list, from, prev, next, why) {
    var one = function (to, label, name) {
      return '<button type="button" class="mv" data-mv="' + list + '" data-from="' + from + '" data-to="' + to + '" title="' + esc(why || name) + '" aria-label="' + name + '"' +
        (why || to < 0 ? ' disabled' : '') + '>' + label + '</button>';
    };
    return one(prev, '▲', '上へ') + one(next, '▼', '下へ');
  }
  function moveAction(b) {
    var m = MOVERS[b.getAttribute('data-mv')];
    if (!m) return;
    var now = m.get(), next = SIO.moveTo(now, Number(b.getAttribute('data-from')), Number(b.getAttribute('data-to')));
    if (JSON.stringify(next) !== JSON.stringify(now)) m.set(next);
  }
  // 一覧の順番を共有の置き場所へ。先に画面を並べ替えてから保存する（保存できなかったら、読み直して元に戻す）
  function saveOrder(list, l) {
    var put = function () { app.shared.order = app.shared.order || {}; app.shared.order[list] = l; if (app.home && app.homeView === 'list') renderHome(); };
    put();
    api('PUT', 'order/' + list, { order: l }).then(function (res) {
      if (res.ok) { put(); return; }
      window.alert('順番を保存できませんでした: ' + netWhy(res));
      fetchShared().then(function () { if (app.home && app.homeView === 'list') renderHome(); });
    });
  }
  function renderHome() {
    if (EXHIBIT) { renderExhibitHome(app.homeView); return; }
    if (app.homeView === 'lineup') { renderLineup(); return; }
    if (app.homeView === 'adventure') { renderAdvCourse(); return; }
    if (app.homeView === 'settings') { renderSettings(); return; }
    if (app.homeView === 'chars') { renderChars(); return; }
    if (app.homeView === 'plays') { renderPlays(); return; }
    var stages = stageStore(), mine = ownList(), mig = migrateInfo();
    var del = function (attr, nm, title) { return '<button type="button" class="home-del" ' + attr + '="' + esc(nm) + '" title="' + esc(title) + '">消す</button>'; };
    el.home.innerHTML = '<h2>開発 <small>ステージを押すと遊べる。E（✎ エディット）で作る側へ</small></h2>' +
      (app.homeNote ? '<p class="home-note">' + esc(app.homeNote.text) + (app.homeNote.ref ? ' <button type="button" data-tr-restore="' + esc(app.homeNote.ref) + '">戻す</button>' : '') + '</p>' : '') +
      filterChips() +
      '<section class="home-sec"><h3>チュートリアル ' + tutSourceTag() + ' <small>作る側（E）にすると、元を直して保存するか、写しを自分のステージに作るかを選べる。≡ のドラッグか ▲▼ で並び替え。下のメインステージ・非公開ステージを、ここへドラッグで持ってこられる</small></h3>' +
      homeRows(tutList().map(function (id, i, all) {
        var p = R.findPreset(id), why = tutEditWhy() || (all.length <= 1 ? '最後の1つは消せません' : '');
        return { key: id, open: 'tut:' + id, title: stageName(p), def: p, diff: 'tutorial',
          btns: '<button type="button" class="home-del" data-tdel="' + esc(id) + '" title="' + esc(why || 'チュートリアル「' + stageName(p) + '」を消す（確かめてから。元に戻せない）') + '"' + (why ? ' disabled' : '') + '>消す</button>' };
      }), '', 'tut') +
      '</section>' +
      // みんなのステージは、メインステージ（展示に出る）と非公開ステージ（展示に出ない）の2つに分ける（オーナー 11/16）
      '<section class="home-sec"><h3>メインステージ <small>展示の「ステージを選んで遊ぶ」に、チュートリアルと一緒に出る。≡ のドラッグか ▲▼ で並び替え。チュートリアル・非公開ステージとの間も、ドラッグで行き来できる</small></h3>' +
      (!app.shared.loaded ? '<p class="muted">読み込み中…</p>' : !app.shared.ok ? '<p class="note">' + esc(app.shared.why) + '</p>' :
        homeRows(mainList().map(function (nm) {
          var rec = app.shared.stages[nm];
          return { key: nm, open: 'all:' + nm, title: nm, def: rec.def, diff: SIO.diffOf(rec.def),
            btns: '<button type="button" class="home-del" disabled title="メインステージは消せません。非公開ステージへ動かすと消せます">消す</button>' };
        }), 'まだありません（下の非公開ステージから、ここへドラッグで持ってくる）', 'main')) +
      '</section>' +
      '<section class="home-sec"><h3>非公開ステージ <small>共有したもの。どのパソコンからも遊べるが、展示には出ない。作る側にすると、自分のステージに写しができる。≡ のドラッグか ▲▼ で並び替え（新しいものは末尾）</small></h3>' +
      (!app.shared.loaded ? '<p class="muted">読み込み中…</p>' : !app.shared.ok ? '<p class="note">' + esc(app.shared.why) + '</p>' :
        homeRows(hiddenList().map(function (nm) {
          var rec = app.shared.stages[nm];
          return { key: nm, open: 'all:' + nm, title: nm, def: rec.def, diff: SIO.diffOf(rec.def), btns: del('data-sdel', nm, '非公開ステージ「' + nm + '」を' + (app.shared.trash ? 'ゴミ箱に入れる' : '消す')) };
        }), 'まだありません（エディットの「共有する」で増える）', 'all')) +
      '</section>' +
      '<section class="home-sec"><h3>自分のステージ <small>このブラウザに自動で残る。新しく直した順</small></h3>' +
      homeRows(mine.map(function (nm) {
        var rec = stages[nm] || {};
        return { open: 'my:' + nm, title: nm, def: rec.def, diff: SIO.diffOf(rec.def), btns: del('data-del', nm, '「' + nm + '」をゴミ箱に入れる') };
      }), 'まだありません') +
      (stages === null ? '<p class="note">この環境ではブラウザに残せません。作ったら「共有する」で、みんなのステージに置いてください。</p>' : '') +
      (mig && mig.failed ? '<p class="note">前の作りかけ・前の保存のうち ' + mig.failed + 'つは今の形に直せず、移していません（消さずに残しています）。</p>' : '') +
      '</section>' +
      '<div class="home-list"><button type="button" class="primary home-new" data-new="1">＋ 新しく作る</button>' +
      '<button type="button" class="home-new" data-import="1" title="ステージのファイル（.json）を選ぶと、自分のステージに入る（ネットには出ない）">ファイルから読む</button>' +
      '<input type="file" accept=".json,application/json" hidden data-import-file="1">' +
      '<button type="button" class="home-new" data-lineup="1"' + (app.shared.ok ? '' : ' disabled title="' + esc(app.shared.why || '読み込み中…') + '"') + '>展示の並び</button>' +
      (window.ADV_MAP ? '<button type="button" class="home-new" data-advc="1" title="外の地図と区画のステージを進む順番">アドベンチャーモード</button>' : '') +
      '<button type="button" class="home-new" data-settings="1">設定</button>' +
      '<button type="button" class="home-new" data-chars="1" title="会話に出す人と、盤面に立てる絵">キャラ</button>' +
      '<button type="button" class="home-new" data-plays="1" title="' + esc(pt('homeBtnTitle')) + '">' + esc(pt('homeBtn')) + '</button></div>' +
      trashSection();
  }
  // 一覧（オーナー 11/03。IMPROVE_ステージ一覧 段2）: 1行に1つ。難易度の札・タイトル・使う魔法・クリア方法。上の札で難易度ごとに絞れる
  //   items: [{ open, title, def, diff, btns }]。並びは items の順のまま（手で決めた順番。難易度の順に並べ直すのはやめた。オーナー 11/12）。
  //   mover: 並び替えられる一覧の名前（MOVERS の鍵。tut・all）。あれば行に ▲▼ を出す。札で絞っているときは、見えている隣の行と入れ替わる
  var DIFF_ORDER = {};
  SIO.DIFFICULTIES.forEach(function (d, i) { DIFF_ORDER[d.id] = i; });
  function diffName(id) { var d = SIO.DIFFICULTIES.filter(function (x) { return x.id === id; })[0]; return d ? d.name : ''; }
  function homeRows(items, empty, mover) {
    var f = app.homeFilter, wf = app.homeWin;
    var list = items.map(function (it, i) { return { it: it, i: i }; })
      .filter(function (x) { return (!f || x.it.diff === f) && (!wf || SIO.winKind(x.it.def) === wf); });
    var narrowed = (f || wf) && items.length;
    var none = !list.length && (empty || narrowed) ? '<p class="muted">' + esc(narrowed ? 'この条件のステージはありません' : empty) + '</p>' : '';
    if (!list.length && !mover) return none;
    var why = mover ? orderWhy() : '';
    // 並び替えられる一覧は、空でも枠を出す（ほかの枠からドラッグで落とせるように）
    return '<div class="home-rows"' + (mover ? ' data-list="' + mover + '"' : '') + '>' + none + list.map(function (x, n) {
      var it = x.it, mv = mover ? moveBtns(mover, x.i, n > 0 ? list[n - 1].i : -1, n + 1 < list.length ? list[n + 1].i : -1, why) : '';
      return stageRow({ open: it.open, title: it.title, def: it.def, diff: it.diff, btns: mv + (it.btns || ''),
        lead: mover ? gripHtml(why) : '', attrs: mover ? ' data-key="' + esc(it.key) + '"' : '' });
    }).join('') + '</div>';
  }
  // つかむ所（≡）。why があれば動かせない（理由を出す）
  function gripHtml(why) {
    return '<span class="lu-grip' + (why ? ' off' : '') + '" data-grip="1"' + (why ? ' data-nodrag="1"' : '') + ' title="' + esc(why || 'ドラッグで並び替え') + '">≡</span>';
  }
  // ステージの1行（開発の一覧と、展示の並びで同じ描画。オーナー 11/12）: 難易度の札・タイトル（押すと開く）・使う魔法・クリア方法・右のボタン。
  //   it: { open（'tut:id'・'all:名前'・'my:名前'。なければ押せない）, title, def, diff, btns（右のボタン）, lead（頭の欄: つかむ所 ≡ など）, note（魔法の欄の代わりに出す文）, cls, attrs }
  //   つかむ所・ボタンがない行も、列をそろえるために頭と右の欄は空けておく
  function stageRow(it) {
    return '<div class="home-row' + (it.cls ? ' ' + it.cls : '') + '"' + (it.attrs || '') + '><span class="row-lead">' + (it.lead || '') + '</span>' +
      '<span class="diff-tag' + (it.diff ? ' diff-' + it.diff : ' diff-none') + '">' + esc(diffName(it.diff)) + '</span>' +
      (it.open ? '<button type="button" class="home-stage home-title" data-open="' + esc(it.open) + '">' + esc(SIO.plainTitle(it.title)) + '</button>'
        : '<span class="home-title trash-name">' + esc(SIO.plainTitle(it.title)) + '</span>') +
      '<span class="home-magic" title="使う魔法">' + (it.note || esc(SIO.magicsOf(R, it.def))) + '</span>' +
      '<span class="home-win" title="クリア方法">' + esc(SIO.winLabel(R, it.def)) + '</span>' +
      '<span class="row-btns">' + (it.btns || '') + '</span></div>';
  }
  // 行のタイトルを押したとき: ステージを開く（遊ぶ側で）
  function openStage(open) {
    var kind = open.slice(0, open.indexOf(':')), name = open.slice(open.indexOf(':') + 1);
    if (kind === 'tut') { showHome(false); loadScenario(name); }
    else if (kind === 'my') playOwn(name);
    else if (kind === 'all') playShared(name);
  }
  function savedPick(k) { try { return window.localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  app.homeFilter = DIFF_ORDER[savedPick(FILTER_KEY)] !== undefined ? savedPick(FILTER_KEY) : '';
  app.homeWin = SIO.WIN_KINDS.some(function (w) { return w.id === savedPick(WIN_FILTER_KEY); }) ? savedPick(WIN_FILTER_KEY) : '';
  // 絞る札: 1段目は難易度、2段目はクリア方法（戦闘・ボス・防衛・護衛・奪取。オーナー 11/03）。両方で絞れる
  function filterChips() {
    var row = function (label, attr, now, opts) {
      return '<div class="home-filter" role="group" aria-label="' + label + 'で分ける"><span class="filter-label">' + label + '</span>' +
        [['', 'すべて']].concat(opts.map(function (d) { return [d.id, d.name]; })).map(function (c) {
          return '<button type="button" class="chip' + (c[0] === now ? ' on' : '') + '" ' + attr + '="' + c[0] + '" aria-pressed="' + (c[0] === now) + '">' + esc(c[1]) + '</button>';
        }).join('') + '</div>';
    };
    return row('難易度', 'data-filter', app.homeFilter, SIO.DIFFICULTIES) + row('クリア方法', 'data-wfilter', app.homeWin, SIO.WIN_KINDS);
  }
  // ゴミ箱（オーナー 11/03。IMPROVE_ステージ一覧 段3）: 自分のステージはこのブラウザ（TRASH_KEY）、みんなのステージは共有の置き場所
  function trashStore() { try { var raw = window.localStorage.getItem(TRASH_KEY); return raw ? JSON.parse(raw) : {}; } catch (e) { return null; } }
  function trashStoreSet(obj) { try { window.localStorage.setItem(TRASH_KEY, JSON.stringify(obj)); return true; } catch (e) { return false; } }
  function trashItems() {
    var own = trashStore() || {}, cloud = app.shared.trash || {};
    return Object.keys(own).map(function (k) { return { ref: 'my:' + k, name: own[k].name || k, where: '自分', at: own[k].deletedAt || 0 }; })
      .concat(Object.keys(cloud).map(function (k) { return { ref: 'all:' + k, name: cloud[k].name || k, where: 'みんな', at: cloud[k].deletedAt || 0 }; }))
      .sort(function (a, b) { return b.at - a.at; });
  }
  function fmtTime(t) {
    if (!t) return '';
    var d = new Date(t), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function trashSection() {
    var items = trashItems();
    return '<section class="home-sec home-trash"><h3><button type="button" class="trash-toggle" data-trash-toggle="1" aria-expanded="' + !!app.trashOpen + '">' +
      (app.trashOpen ? '▾' : '▸') + ' ゴミ箱（' + items.length + '）</button> <small>消したステージ。戻せる</small></h3>' +
      (!app.trashOpen ? '' : items.length ? '<div class="home-rows">' + items.map(function (it) {
        return '<div class="home-row trash-row"><span class="diff-tag diff-none">' + esc(it.where) + '</span><span class="home-title trash-name">' + esc(it.name) + '</span>' +
          '<span class="trash-at">' + esc(fmtTime(it.at)) + ' に消した</span>' +
          '<span class="row-btns"><button type="button" data-tr-restore="' + esc(it.ref) + '">戻す</button>' +
          '<button type="button" class="home-del" data-tr-purge="' + esc(it.ref) + '">完全に消す</button></span></div>';
      }).join('') + '</div>' : '<p class="muted">空です</p>') + '</section>';
  }
  // 「ゴミ箱に入れた [戻す]」を少しのあいだ出す
  function homeNote(text, ref) {
    app.homeNote = { text: text, ref: ref || '' };
    clearTimeout(homeNote.timer);
    homeNote.timer = setTimeout(function () { app.homeNote = null; if (app.home && !EXHIBIT && app.homeView === 'list') renderHome(); }, 8000);
    renderHome();
  }
  function refSplit(ref) { var i = ref.indexOf(':'); return { kind: ref.slice(0, i), key: ref.slice(i + 1) }; }
  function restoreTrash(ref) {
    var r0 = refSplit(ref);
    if (r0.kind === 'my') {
      var stages = stageStore(), trash = trashStore();
      if (!stages || !trash) return;
      var r = SIO.trashRestore(stages, trash, r0.key);
      if (!r.name) { renderHome(); return; }
      if (!stageStoreSet(r.stages) || !trashStoreSet(r.trash)) { window.alert('戻せませんでした'); return; }   // 先にステージへ戻す（消えてなくなることはない）
      homeNote('「' + r.name + '」を自分のステージに戻した');
      return;
    }
    api('POST', 'trash/' + encodeURIComponent(r0.key) + '/restore').then(function (res) {
      if (!res.ok) window.alert('戻せませんでした: ' + netWhy(res));
      fetchShared().then(function () {
        if (!app.home) return;
        if (res.ok && res.data && res.data.name) homeNote('「' + res.data.name + '」をみんなのステージに戻した');
        else renderHome();
      });
    });
  }
  function purgeTrash(ref) {
    var r0 = refSplit(ref);
    if (r0.kind === 'my') {
      var trash = trashStore();
      if (!trash || !trash[r0.key]) return;
      if (!window.confirm('ゴミ箱の「' + (trash[r0.key].name || r0.key) + '」を完全に消します。元に戻せません。消しますか？')) return;
      delete trash[r0.key];
      if (!trashStoreSet(trash)) window.alert('消せませんでした');
      renderHome();
      return;
    }
    var it = (app.shared.trash || {})[r0.key];
    if (!window.confirm('ゴミ箱の「' + ((it && it.name) || r0.key) + '」（みんなのステージ）を完全に消します。\n⚠ どのパソコンからも消えます。元に戻せません。消しますか？')) return;
    api('DELETE', 'trash/' + encodeURIComponent(r0.key)).then(function (res) {
      if (!res.ok) window.alert('消せませんでした: ' + netWhy(res));
      fetchShared().then(function () { if (app.home) renderHome(); });
    });
  }
  // 最初の画面を出す・しまう。view: 開発は 'list'（一覧）・'lineup'（展示の並び）、展示は 'title'・'pick'・'thanks'・'clear'
  function showHome(on, view) {
    app.home = on;
    if (on) app.homeView = view || (EXHIBIT ? 'title' : 'list');
    el.home.hidden = !on;
    document.body.classList.toggle('at-home', on);
    // 前のシナジーの文（banner）をしまう。残っていると、盤面がまた見えた瞬間にアニメーションが最初から流れ直す
    el.banner.classList.remove('show');
    if (on) {
      renderHome();
      var keep = function () { return app.homeView === 'lineup' || app.homeView === 'settings' || app.homeView === 'chars'; };   // 下書きのある画面は読み直さない
      if (!keep()) fetchShared().then(function () { if (app.home && !keep()) renderHome(); });   // みんなのステージ・展示の並びを読み直す
    }
  }
  // みんなのステージを遊ぶ（E で作る側へ。自分のステージに写しができる）
  function playShared(name) {
    if (!app.shared.stages[name]) { window.alert('みんなのステージに「' + name + '」が見つかりません'); return; }
    showHome(false);
    loadScenario(registerShared(name));
  }
  // みんなのステージを消す: メインステージ（展示の並び）に入っていたら消せない。ゴミ箱のある置き場所ならゴミ箱へ（戻せる。オーナー 11/03）。
  //   ゴミ箱のない古い置き場所（まだ公開していない）なら、今までどおり ⚠ で確かめてから完全に消す
  function deleteShared(name) {
    if (inLineup('all:' + name)) { window.alert('「' + name + '」はメインステージに入っているので消せません。非公開ステージへ動かすと消せます'); return; }
    var toTrash = !!app.shared.trash;
    if (!toTrash && !window.confirm('みんなのステージ「' + name + '」を消します。\n⚠ どのパソコンからも消えます。元に戻せません。消しますか？')) return;
    api('DELETE', 'stages/' + encodeURIComponent(name)).then(function (res) {
      if (!res.ok) window.alert((toTrash ? 'ゴミ箱に入れられませんでした: ' : '消せませんでした: ') + netWhy(res));
      fetchShared().then(function () {
        if (!app.home) return;
        if (res.ok && toTrash && res.data && res.data.trashed) homeNote('みんなのステージ「' + name + '」をゴミ箱に入れた', 'all:' + res.data.trashed);
        else renderHome();
      });
    });
  }
  // 最初の画面に戻る。エディット中なら、その盤面を自分のステージに残してから
  function goHome() {
    if (app.busy) skipPlayback();
    // チュートリアルを直していたとき: 保存していない所は、確かめてから捨てる（自分のステージには残さない）
    var tutDraft = !!(app.draft && app.draft.tut);
    if (tutDraft && tutDirty() && !window.confirm('チュートリアル「' + app.draft.name + '」に、保存していない所があります。\n捨てて、最初の画面に戻りますか？')) return;
    if (app.editMode) {
      app.draft.state = R.clone(app.state);
      app.editHist = app.history;
      app.editMode = false;
    }
    keepDraft();
    if (tutDraft) app.draft = null;
    if (app.closeDialog) app.closeDialog();
    app.sel = null; clearPlans(); app.editPick = null;
    app.history = [];
    showHome(true);
    render();
  }
  // 開発モード: ブラウザ（スマホ）の「戻る」で、展示モードに戻らず1つ上の画面へ（オーナー 11/03。IMPROVE_小さい直し 1-1）
  //   テストプレイ（作っているステージ）→ エディット → 開発の最初の画面。ほかのステージのテストプレイ・エディット → 最初の画面。
  //   最初の画面ではその場に残る（開発モードから出るのは、今までどおり右下の点の長押しだけ）。開いている窓があれば、まず窓を閉じる。
  //   「1手戻す」（app.history）とは別のもの。展示モードの「戻る」は今のまま。
  function navBack() {
    if (app.replay) { stopReplay(); return; }   // プレイ集を流している間は、止めて一覧へ
    if (!el.howto.hidden) { setHowto(false); return; }
    if (!el.choice.hidden) { chooseCancel(); return; }
    if (app.closeDialog) { app.closeDialog(); return; }
    if (app.busy) skipPlayback();
    if (app.home) {
      if (app.homeView === 'lineup') { app.homeView = 'list'; renderHome(); }
      if (app.homeView === 'settings') settingsBack();
      if (app.homeView === 'chars') charsBack();
      return;
    }
    if (testing()) setEditMode(true);
    else goHome();
  }
  // メインBGM（オーナー 11/15: 1曲だけ、どの画面でもずっとループ）。ブラウザは触るまで音を出せないので、
  //   最初に触ったときに鳴らし始める。鳴らせなかったら（まだ読めていない など）次に触ったときにもう一度
  (function () {
    var a = document.getElementById('bgm');
    if (!a || !a.play) return;
    a.loop = true;
    a.volume = B.bgmVolume != null ? B.bgmVolume : 0.5;
    function start() {
      if (!a.paused) return;
      var p = a.play();
      if (p && p.catch) p.catch(function () { /* 次に触ったとき */ });
    }
    ['pointerdown', 'keydown'].forEach(function (n) { window.addEventListener(n, start, true); });
  })();
  //   履歴は2つだけ使う: 下（base）と上（top）。いつも top にいて、「戻る」で base に来たら、アプリの中で1つ上の画面へ戻し、
  //   history.forward() で top に戻る（積み直さない）。URL は変えない（#dev のまま。hashchange は起きない）。
  //   top はページを触ったとき（ユーザーの操作の中）に積む。操作なしで積んだ履歴は、Chrome の「戻る」が飛ばしてしまうため。
  if (!EXHIBIT && window.history && window.history.replaceState) (function () {
    var H = window.history;
    try { H.replaceState({ cafNav: 'base' }, ''); } catch (e) { return; }
    function arm() {
      var st = H.state;
      if (!(st && st.cafNav === 'top')) { try { H.pushState({ cafNav: 'top' }, ''); } catch (e) { /* 積めなくても遊べる（戻るは今までどおり） */ } }
    }
    ['pointerdown', 'keydown'].forEach(function (n) { window.addEventListener(n, arm, true); });
    window.addEventListener('popstate', function (e) {
      if (!(e.state && e.state.cafNav === 'base')) return;
      navBack();
      H.forward();
    });
  })();
  // 自分のステージを遊ぶ（テストプレイ。E で、そのステージを作る側へ）
  function playOwn(name) {
    var d = draftFromRecord(name, (stageStore() || {})[name]);
    if (!d) { window.alert('読めません: 「' + name + '」'); return; }
    showHome(false);
    if (!(app.draft && app.draft.key === name)) startDraft(d);   // 開いていたステージなら、作っていた盤面（1手戻すの履歴も）のまま
    testPlay();
  }
  // 新しく作る: 作る側で開く（自分のステージが1つ増える）
  function newFromHome() {
    showHome(false);
    startDraft(newStage(B.boardSize));   // エディットの外で替える（前のステージは、その盤面のまま残る）
    app.editMode = true;
    app.history = app.editHist;
    app.state = R.clone(app.draft.state);
    app.editPick = null;
    keepDraft();
    var label = '新しいステージ「' + app.draft.name + '」を作った（味方3人・敵1体）';
    addLog(label, 'system');
    say(label);
    render();
    refreshShare();
  }
  // ファイルから読む（オーナー 11/10「自分の使うブラウザがいい」）: 選んだファイルのステージを、このブラウザの自分のステージに足す。
  //   ネットには出ない（みんなのステージへは、エディットの「共有する」で）。同じ名前があれば「名前（2）」にする（上書きしない）
  function importStages(text, fileName) {
    var stages = stageStore();
    if (!stages) { window.alert('この環境ではブラウザに残せないので、読みこめません'); return; }
    var r = SIO.fromFiles(R, text);
    var why = r.errors.map(function (e) { return e.name + ': ' + e.error; }).join('／');
    if (!r.items.length) { homeNote('「' + fileName + '」から読めるステージがありませんでした（' + why + '）'); return; }
    var a = SIO.addOwn(stages, r.items, null, function () { return P.newId('s'); });   // 読んだものは写しなので、新しい背番号
    if (!stageStoreSet(a.stages)) { window.alert('自分のステージに残せませんでした'); return; }
    addLog('「' + fileName + '」から自分のステージに入れた: ' + a.names.join('・'), 'system');
    homeNote('「' + fileName + '」から ' + a.names.length + 'ステージを、自分のステージに入れた' + (r.errors.length ? '（読めなかったもの ' + r.errors.length + '件: ' + why + '）' : ''));
  }
  el.home.addEventListener('change', function (e) {
    var pick = e.target;
    if (EXHIBIT || !pick || !pick.hasAttribute || !pick.hasAttribute('data-import-file') || !pick.files || !pick.files[0]) return;
    var file = pick.files[0], reader = new FileReader();
    reader.onload = function () { importStages(String(reader.result || ''), file.name); };
    reader.onerror = function () { homeNote('「' + file.name + '」を読めませんでした'); };
    reader.readAsText(file);
  });
  // 自分のステージを消す: ゴミ箱へ（戻せる。オーナー 11/03。前は確かめてから完全に消した）
  function deleteOwn(name) {
    var stages = stageStore(), trash = trashStore();
    if (!stages || !stages[name]) return;
    if (!trash) { window.alert('ゴミ箱に入れられませんでした'); return; }
    var r = SIO.trashPut(stages, trash, name);
    if (!trashStoreSet(r.trash) || !stageStoreSet(r.stages)) { window.alert('ゴミ箱に入れられませんでした'); return; }   // 先にゴミ箱へ書く（消えてなくなることはない）
    if (app.draft && app.draft.key === name) app.draft = null;   // 前に開いていたステージなら、作っていた盤面も手放す
    homeNote('「' + name + '」をゴミ箱に入れた', 'my:' + r.key);
  }
  el.home.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button');
    if (!b) return;
    if (EXHIBIT) {   // 展示モードの最初の画面・ありがとう！・選んで遊ぶ
      var ex = b.getAttribute('data-ex'), play = b.getAttribute('data-open');   // 選んで遊ぶ: 行のタイトル（開発の一覧と同じ data-open）
      if (ex === 'start') exhibitPlay('start', exhibitLists().start, 0);
      else if (ex === 'adventure') window.location.href = 'adventure.html';   // アドベンチャーモード（外の地図と区画を順番に。オーナー 12/04）
      else if (ex) exhibitScreen(ex);
      else if (play) exhibitPlay('pick', [play], 0);
      return;
    }
    if (b.hasAttribute('data-mv')) { moveAction(b); return; }   // ▲▼（一覧でも、展示の並びでも同じ部品）
    if (app.homeView === 'lineup') { lineupAction(b); return; }
    if (app.homeView === 'adventure') { advCourseAction(b); return; }
    if (app.homeView === 'settings') { settingsAction(b); return; }
    if (app.homeView === 'chars') { charsAction(b); return; }
    if (app.homeView === 'plays') { playsAction(b); return; }
    if (b.hasAttribute('data-settings')) { openSettings(); return; }
    if (b.hasAttribute('data-chars')) { openChars(); return; }
    if (b.hasAttribute('data-plays')) { app.homeView = 'plays'; renderPlays(); fetchShared().then(function () { if (app.home && app.homeView === 'plays') renderPlays(); }); return; }
    if (b.hasAttribute('data-lineup')) { app.homeView = 'lineup'; renderLineup(); return; }
    if (b.hasAttribute('data-advc')) { app.homeView = 'adventure'; renderAdvCourse(); return; }
    if (b.hasAttribute('data-filter')) {
      app.homeFilter = b.getAttribute('data-filter');
      try { window.localStorage.setItem(FILTER_KEY, app.homeFilter); } catch (er) { /* 覚えられなくても絞れる */ }
      renderHome();
      return;
    }
    if (b.hasAttribute('data-wfilter')) {
      app.homeWin = b.getAttribute('data-wfilter');
      try { window.localStorage.setItem(WIN_FILTER_KEY, app.homeWin); } catch (er) { /* 覚えられなくても絞れる */ }
      renderHome();
      return;
    }
    if (b.hasAttribute('data-trash-toggle')) { app.trashOpen = !app.trashOpen; renderHome(); return; }
    if (b.hasAttribute('data-tr-restore')) { restoreTrash(b.getAttribute('data-tr-restore')); return; }
    if (b.hasAttribute('data-tr-purge')) { purgeTrash(b.getAttribute('data-tr-purge')); return; }
    if (b.hasAttribute('data-del')) { deleteOwn(b.getAttribute('data-del')); return; }
    if (b.hasAttribute('data-sdel')) { deleteShared(b.getAttribute('data-sdel')); return; }
    if (b.hasAttribute('data-tdel')) { tutDelete(b.getAttribute('data-tdel')); return; }
    if (b.hasAttribute('data-new')) { newFromHome(); return; }
    if (b.hasAttribute('data-import')) { var pick = el.home.querySelector('[data-import-file]'); if (pick) { pick.value = ''; pick.click(); } return; }
    if (b.hasAttribute('data-open')) openStage(b.getAttribute('data-open'));
  });
  el.btnHome.addEventListener('click', goHome);
  if (el.btnSavePlay) el.btnSavePlay.addEventListener('click', savePlay);
  // 展示モードの左上「⌂ タイトル」: 確かめてから最初の画面へ（遊んでいたステージは続きから戻れない。オーナー 10/31）
  if (ADV) el.btnTitle.textContent = '⌂ 外へ戻る';
  el.btnTitle.addEventListener('click', function () {
    el.btnTitle.blur();
    if (ADV) { choose('外へ戻りますか？（このステージはクリアになりません）', [['外へ戻る', function () { advReturn('leave'); }]]); return; }
    choose(ui('exTitleAsk', 'タイトルに戻りますか？'), [[ui('exTitleGo', 'タイトルに戻る'), function () { exhibitScreen('title'); }]]);
  });

  document.addEventListener('keydown', function (e) {
    if (app.replay) {   // プレイ集を流している間: Esc で止める。ほかのキーは効かない（オーナー 11/10「Escキーでも行けるように」）
      if (e.key === 'Escape') { e.preventDefault(); stopReplay(); }
      return;
    }
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (app.home) return;   // 最初の画面では、盤面のキーは使わない
    if (e.ctrlKey || e.metaKey || e.altKey) {
      if ((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) { e.preventDefault(); undo(); }
      return;
    }
    var k = e.key;
    // 外から突入したステージ: 外と同じキーのまま続けられるように、Space も魔法（Enter と同じ）
    if (ADV_IN && k === ' ') k = 'Enter';
    if (app.busy) {
      if (k !== 'Shift') { e.preventDefault(); skipPlayback(); }
      return;
    }
    // キーはおまけ（IMPROVE_controls 6章）。展示モード: 味方 1〜、向き 矢印・WASD、魔法 Enter、1手戻す Z、取り消し Esc（待機のキーはない。オーナー 10/31）。
    //   誰も選んでいないときの Enter は、右下のボタンと同じ（発動・クリアする・次へ・やり直す。advance）
    //   開発モードは、これに エディット ⇄ テストプレイ の E と、エディットで駒を消す Deleteを足す
    if (!(/^[1-9]$/.test(k) || KEY_DIR[k] || /^(Enter|z|Z|Escape)$/.test(k) || (!EXHIBIT && /^([eE]|[vV]|Delete|Backspace)$/.test(k)))) return;
    if (k === 'z' || k === 'Z') { undo(); return; }
    if (k === 'e' || k === 'E') { setEditMode(!app.editMode); return; }
    if (app.editMode) {
      if (k === 'Escape') { if (app.editPick) app.editPick = null; else app.editTool = 'pick'; render(); }   // 選んだ駒を外す → 道具を外す
      // 選んだ駒: 矢印キー・WASD で向き、Delete で消す
      if (app.editPick && KEY_DIR[k]) { e.preventDefault(); editUnitAct('facing', app.editPick, KEY_DIR[k]); }
      if (app.editPick && (k === 'Delete' || k === 'Backspace')) { e.preventDefault(); editUnitAct('remove', app.editPick); }
      return;
    }
    if (k >= '1' && k <= '9') {
      var a = R.controllableOf(app.state)[Number(k) - 1];
      if (a && canControl()) select(a.id);
      return;
    }
    if (KEY_DIR[k]) {
      e.preventDefault();
      // 外から突入したステージ: 動かせる味方が1人なら、向きのキーだけでその人を選ぶ
      if (ADV_IN && !selUnit() && canControl()) { var only = R.controllableOf(app.state); if (only.length === 1) select(only[0].id); }
      setDir(KEY_DIR[k]);
      return;
    }
    if (k === 'Enter') { e.preventDefault(); if (!advance()) doAct(true); return; }
    if (k === 'Escape') {
      var u = selUnit();
      if (u && u.moved && canControl() && reachOf(u)[key(u.moved.from[0], u.moved.from[1])] !== undefined) cancelMove();   // 動いていれば元の位置へ、そうでなければ選ぶのをやめる
      else deselect();
    }
  });

  // 確認用（コンソールから状態を見られる）
  window.CafiliaApp = app;
  app.render = render;
  app.say = say;
  app.addLog = function (t) { addLog(t, 'system'); };
  app.clearCache = function () { app.cache = {}; sideSig = ''; };

  // 展示モードとの切り替え（mode.js。オーナー 10/30）: 右下の点を2秒長押ししたときだけ効く。普通のクリックでは何も起きない。
  //   押している間は .holding（細い線が伸びる）。離す・外れると取りやめ。印のない URL で開いた展示モードでは何もしない（線も出さない）。
  //   切り替える前に、エディットの作りかけを残す（開発モードは、開くと最初の画面から。作っていた盤面は自分のステージに残っている）
  var MODE_HOLD_MS = 2000;
  (function () {
    var b = $('modeSwitch'), M = window.CafiliaMode, timer = null;
    if (!b || !M) return;
    if (!EXHIBIT) b.title = '2秒長押しで展示モードへ';
    function stop() { if (timer) clearTimeout(timer); timer = null; b.classList.remove('holding'); }
    b.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      stop();
      if (e.button > 0 || !M.canToggle()) return;
      b.classList.add('holding');
      timer = setTimeout(function () {
        timer = null;
        if (app.draft) keepDraft();
        if (!M.toggle()) b.classList.remove('holding');
      }, MODE_HOLD_MS);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (n) { b.addEventListener(n, stop); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  })();

  // 展示モードは最初の画面（はじめから遊ぶ・ステージを選んで遊ぶ）から。開発モードは最初の画面（ステージの一覧）から
  addLog('ようこそ。敵の予告（紫）を見てから、味方を選び、立ち位置と向きを決めて撃ってください', 'system');
  if (EXHIBIT) {
    app.state = begin(app.state);
    app.resetPoint = R.clone(app.state);
    showHome(true, 'title');
    render();
    // 外から来た: 共有の置き場所を読んでから（チュートリアルとみんなのステージの中身が決まってから）、そのステージを開く
    //   仕掛けのステージ（adv:）は手元にあるので、置き場所の答えを長くは待たない（色と名前の設定が間に合えば、それも当たる）
    if (ADV) (ADV_IN ? Promise.race([fetchShared(), new Promise(function (go) { setTimeout(go, 700); })]) : fetchShared()).then(function () {
      if (refOk(ADV.stage)) exhibitPlay('adventure', [ADV.stage], 0);
      else { if (ADV_EMBED) advTell('ready'); window.alert('このステージが見つかりません: ' + ADV.stage + '\n外へ戻ります。'); advReturn('leave'); return; }
      if (ADV_EMBED) setTimeout(function () { advTell('ready'); }, 120);   // 盤面が描けてから、外が幕を開ける。requestAnimationFrame は、見えていない窓では来ないことがある（file://）ので使わない
    });
  } else {
    migrateOldStages();   // 段0: 前の作りかけ・前の保存を、自分のステージに一度だけ移す
    stampOwnUids();       // 背番号のない前からの自分のステージに、背番号を付ける（プレイ集の記録が指す番号）
    app.state = begin(app.state);
    app.resetPoint = R.clone(app.state);
    showHome(true);
    render();
  }
  if (!(function () { try { return window.localStorage.getItem(HOWTO_KEY); } catch (e) { return null; } })()) {
    if (ADV_EMBED) window.addEventListener('message', function (e) {   // 外から突入: 幕が開いて、盤面を見せてから
      if (e.source === window.parent && e.data && e.data.caffilia === 'adventure' && e.data.what === 'opened') setTimeout(function () { setHowto(true); }, 900);
    });
    else setHowto(true);
  }
})();
