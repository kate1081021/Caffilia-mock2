/*
 * settings.js — 設定: 画面の主な色と、名前（自然・マップの字・魔法・シナジー）を変える（オーナー 11/03。archive/仕様と調査/IMPROVE_設定.md）
 *   設定は共有の置き場所（Cloudflare の KV の settings。tools/stage_worker.mjs）に置き、展示モードもその設定で出す。
 *   このブラウザにも写し（CACHE_KEY）を覚えて、開いたらすぐ（つながる前に）その色で出す。つながらないときは写しか、元の色と名前。
 *   形: { colors: { '--bg': '#rrggbb', … }, tiles: { forest: { name, label } }, magics: { grass: '草' }, synergies: { 燃え広がり: '…' },
 *         pieces: { size: キャラの高さ, object: 置きものの高さ, boss: ボスの高さ, boards: { '5x5': キャラの高さ } }, at }
 *         talk: { size, lx, ly, rx, ry }（会話のキャラの大きさと位置。オーナー 11/14）
 *     talk: size は画面の高さの何%、lx・rx は左右のふちから内へ（画面の幅の%）、ly・ry は下のふちから上へ（画面の高さの%）。負なら外へ
 *     pieces（オーナー 11/13）: 盤面に立てる絵の高さ（マスの何%）。boards は盤面の大きさ（横x縦）ごとの、キャラの高さ（なければ size）。
 *       boss は大きい体の敵（③のボス）の絵の高さ（オーナー 11/15。盤面の大きさによらない）
 *     どれも元と違うものだけを持つ（空なら元のまま）。ルールが見分けに使う名前は変えない。画面に出す名前だけを変える。
 *   game/mode.js のすぐあとに読む（色を早く当てて、元の色が一瞬見えないように）。名前は ui.js が rules.js を読んでから当てる。
 */
(function (root) {
  'use strict';
  // 変えられる色（メインのところ。自然一つ一つの色は入れない。オーナー「一旦いい」11/03）。def は style.css の :root と同じ
  var COLORS = [
    { key: '--bg', name: '背景', note: '画面のいちばん後ろ', def: '#f4f1ea' },
    { key: '--panel', name: 'パネル', note: '枠の中・上のバー', def: '#fffdf8' },
    { key: '--line', name: '枠線', note: 'パネルやボタンのふち', def: '#ddd5c6' },
    { key: '--ink', name: '文字', note: 'ふつうの文字', def: '#2a2620' },
    { key: '--muted', name: 'うすい文字', note: '説明・補足の文字', def: '#7a7266' },
    { key: '--accent', name: '大事なボタン', note: '発動・新しく作る など', def: '#c2410c' },
    { key: '--button-bg', name: 'ボタンの地', note: 'ふつうのボタンの中', def: '#ffffff' },
    { key: '--board-frame', name: '盤面の枠', note: 'マスのすきまと外枠', def: '#cfc5b2' },
    { key: '--ally', name: '味方', note: '味方の駒・印', def: '#1d4ed8' },
    { key: '--enemy', name: '敵', note: '敵の駒', def: '#b91c1c' },
    { key: '--enemy-fc', name: '敵の予告', note: '紫の印', def: '#7c3aed' },
    { key: '--gold', name: '光る印', note: '選んでいる・今の状態', def: '#f5c518' }
  ];
  // 文字の形（フォント。オーナー 11/19「フォントを変更できるようにしたい」）。key がないのは元のまま（style.css の body の字）。
  //   足すときは tools/make_font.js で game/fonts/<key>.js を作り、ここに並べる。FONT_BASE は、そのフォントにない字のときの代わり（style.css と同じ）
  var FONTS = [
    { key: '', name: '元のまま', note: 'ヒラギノ角ゴ・游ゴシック など（そのパソコンの字）' },
    { key: 'rocknroll', name: 'ロックンロール', note: 'RocknRoll One。丸くて太い字', family: 'RocknRoll One' }
  ];
  var FONT_BASE = '"Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Yu Gothic", Meiryo, system-ui, sans-serif';
  function fontOf(key) { return typeof key === 'string' && key ? FONTS.filter(function (f) { return f.key === key; })[0] || null : null; }
  var CACHE_KEY = 'cafilia-mock-settings';
  var MAX_NAME = 12;   // 名前の長さ
  var MAX_LABEL = 3;   // マップに出る字の長さ
  // 盤面に立てる絵の高さ（マスの何%。オーナー 11/13）。元の値は style.css の .unit.has-img と同じ
  var PIECES = { size: 165, object: 110, boss: 330, min: 50, max: 400 };
  function okPct(v) { return typeof v === 'number' && Math.round(v) === v && v >= PIECES.min && v <= PIECES.max; }
  // 会話のキャラの大きさと位置（オーナー 11/14）。元の値と、打てる範囲
  var TALK = {
    size: { def: 78, min: 20, max: 150, name: '大きさ', note: '画面の高さの何%' },
    lx: { def: 0, min: -50, max: 100, name: '左のキャラ 横', note: '左のふちから内へ（画面の幅の%）' },
    ly: { def: 0, min: -50, max: 100, name: '左のキャラ 縦', note: '下のふちから上へ（画面の高さの%）' },
    rx: { def: 0, min: -50, max: 100, name: '右のキャラ 横', note: '右のふちから内へ（画面の幅の%）' },
    ry: { def: 0, min: -50, max: 100, name: '右のキャラ 縦', note: '下のふちから上へ（画面の高さの%）' }
  };
  function okTalk(k, v) { var t = TALK[k]; return !!t && typeof v === 'number' && Math.round(v) === v && v >= t.min && v <= t.max; }
  function okBoard(k) { return typeof k === 'string' && /^([1-9]|[1-3][0-9])x([1-9]|[1-3][0-9])$/.test(k); }

  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function isHex(v) { return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v); }
  function str(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
  function colorDef(key) { var c = COLORS.filter(function (x) { return x.key === key; })[0]; return c ? c.def : null; }

  // 設定の形を整える（知らない項目・正しくない値・元と同じ色・空の名前は捨てる）。いつも4つの入れ物を持つ形で返す
  function clean(s) {
    s = isObj(s) ? s : {};
    var out = { colors: {}, tiles: {}, magics: {}, synergies: {}, pieces: {}, talk: {} };
    if (isObj(s.talk)) Object.keys(TALK).forEach(function (k) { if (okTalk(k, s.talk[k]) && s.talk[k] !== TALK[k].def) out.talk[k] = s.talk[k]; });
    if (isObj(s.pieces)) {
      var p = s.pieces;
      if (okPct(p.size) && p.size !== PIECES.size) out.pieces.size = p.size;
      if (okPct(p.object) && p.object !== PIECES.object) out.pieces.object = p.object;
      if (okPct(p.boss) && p.boss !== PIECES.boss) out.pieces.boss = p.boss;
      if (isObj(p.boards)) Object.keys(p.boards).forEach(function (k) {
        if (okBoard(k) && okPct(p.boards[k])) { out.pieces.boards = out.pieces.boards || {}; out.pieces.boards[k] = p.boards[k]; }
      });
    }
    if (isObj(s.colors)) Object.keys(s.colors).forEach(function (k) {
      var v = s.colors[k], d = colorDef(k);
      if (d && isHex(v) && v.toLowerCase() !== d) out.colors[k] = v.toLowerCase();
    });
    if (isObj(s.tiles)) Object.keys(s.tiles).forEach(function (k) {
      var v = s.tiles[k];
      if (!/^[a-z]{1,20}$/.test(k) || !isObj(v)) return;
      var name = str(v.name, MAX_NAME), label = str(v.label, MAX_LABEL), o = {};
      if (name) o.name = name;
      if (label) o.label = label;
      if (name || label) out.tiles[k] = o;
    });
    if (isObj(s.magics)) Object.keys(s.magics).forEach(function (k) {
      var v = str(s.magics[k], MAX_NAME);
      if (/^[a-z]{1,20}$/.test(k) && v) out.magics[k] = v;
    });
    if (isObj(s.synergies)) Object.keys(s.synergies).forEach(function (k) {
      var v = str(s.synergies[k], MAX_NAME);
      if (k && k.length <= 20 && v) out.synergies[k] = v;
    });
    if (fontOf(s.font)) out.font = s.font;
    if (typeof s.at === 'number') out.at = s.at;
    return out;
  }
  function isEmpty(s) {
    s = clean(s);
    return !s.font && !Object.keys(s.colors).length && !Object.keys(s.tiles).length && !Object.keys(s.magics).length && !Object.keys(s.synergies).length && !Object.keys(s.pieces).length && !Object.keys(s.talk).length;
  }
  // 色 ⇄ RGB（0〜255 の3つの数）
  function rgbOf(hex) { return isHex(hex) ? [1, 3, 5].map(function (i) { return parseInt(hex.slice(i, i + 2), 16); }) : [0, 0, 0]; }
  function hexOf(rgb) {
    return '#' + rgb.map(function (n) { n = Math.max(0, Math.min(255, Math.round(Number(n) || 0))); return (n < 16 ? '0' : '') + n.toString(16); }).join('');
  }

  // 色を当てる（設定にない色は、style.css の元の色に戻す）
  function applyColors(doc, s) {
    if (!doc || !doc.documentElement) return;
    s = clean(s);
    var st = doc.documentElement.style;
    COLORS.forEach(function (c) {
      if (s.colors[c.key]) st.setProperty(c.key, s.colors[c.key]);
      else st.removeProperty(c.key);
    });
    // 会話のキャラの大きさと位置（style.css の #talk が読む）
    Object.keys(TALK).forEach(function (k) { if (s.talk[k] !== undefined) st.setProperty('--talk-' + k, s.talk[k]); else st.removeProperty('--talk-' + k); });   // ない値は style.css の元の値
    applyFont(doc, s.font);
  }
  // 文字の形（style.css の body が --font-main を読む）。選んだフォントのファイル（game/fonts/<key>.js）は、選んだときに1度だけ読む
  function applyFont(doc, key) {
    var f = fontOf(key), st = doc.documentElement.style;
    if (!f) { st.removeProperty('--font-main'); return; }
    if (!doc.getElementById('font-file-' + f.key) && doc.head) {
      var sc = doc.createElement('script');
      sc.id = 'font-file-' + f.key;
      sc.src = 'game/fonts/' + f.key + '.js';
      doc.head.appendChild(sc);
    }
    st.setProperty('--font-main', JSON.stringify(f.family) + ', ' + FONT_BASE);
  }

  // 名前を当てる。R: rules.js（TILE_INFO・MAGIC_INFO）、T: texts.js（finishers）。最初に元の名前を覚え、設定にないものは元に戻す
  var orig = null;
  function originals(R, T) {
    if (orig) return orig;
    orig = { tiles: {}, magics: {}, synergies: {} };
    Object.keys(R.TILE_INFO).forEach(function (k) { orig.tiles[k] = { name: R.TILE_INFO[k].name, label: R.TILE_INFO[k].label }; });
    Object.keys(R.MAGIC_INFO).forEach(function (k) { orig.magics[k] = R.MAGIC_INFO[k].name; });
    var f = (T && T.finishers) || {};
    Object.keys(f).forEach(function (k) { orig.synergies[k] = f[k]; });
    return orig;
  }
  function applyNames(R, T, s) {
    var o = originals(R, T);
    s = clean(s);
    Object.keys(o.tiles).forEach(function (k) {
      var v = s.tiles[k] || {};
      R.TILE_INFO[k].name = v.name || o.tiles[k].name;
      R.TILE_INFO[k].label = v.label || o.tiles[k].label;
    });
    Object.keys(o.magics).forEach(function (k) { R.MAGIC_INFO[k].name = s.magics[k] || o.magics[k]; });
    if (T) {
      T.finishers = T.finishers || {};
      Object.keys(o.synergies).forEach(function (k) { T.finishers[k] = s.synergies[k] || o.synergies[k]; });
    }
  }

  // 盤面に立てる絵の高さ（マスの何%）。w×h の盤面のキャラと、置きものと、ボス
  function pieceSize(s, w, h) {
    var p = clean(s).pieces, b = p.boards && p.boards[w + 'x' + h];
    return { size: b || p.size || PIECES.size, object: p.object || PIECES.object, boss: p.boss || PIECES.boss };
  }

  // このブラウザの写し（読めない・書けない環境では何もしない）
  function cacheGet() { try { var raw = root.localStorage.getItem(CACHE_KEY); return raw ? clean(JSON.parse(raw)) : null; } catch (e) { return null; } }
  function cacheSet(s) {
    try {
      if (!s || isEmpty(s)) root.localStorage.removeItem(CACHE_KEY);
      else root.localStorage.setItem(CACHE_KEY, JSON.stringify(clean(s)));
    } catch (e) { /* 覚えられなくても、このページの間は当たっている */ }
  }

  var api = {
    COLORS: COLORS, FONTS: FONTS, fontOf: fontOf, MAX_NAME: MAX_NAME, MAX_LABEL: MAX_LABEL, CACHE_KEY: CACHE_KEY, PIECES: PIECES, TALK: TALK, okTalk: okTalk, okBoard: okBoard, okPct: okPct, pieceSize: pieceSize,
    clean: clean, isEmpty: isEmpty, rgbOf: rgbOf, hexOf: hexOf, colorDef: colorDef,
    applyColors: applyColors, applyNames: applyNames, originals: function (R, T) { return originals(R, T); },
    cacheGet: cacheGet, cacheSet: cacheSet
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CafiliaSettings = api;
  // 開いたらすぐ、覚えている色を当てる（名前は ui.js が当てる）
  if (root.document) applyColors(root.document, cacheGet());
})(typeof window !== 'undefined' ? window : globalThis);
