/*
 * adventure/settings.js — 外（アドベンチャー）だけの設定のはじめの値。
 *   今ある設定（game/balance.js・開発モードの「設定」）とは別。ここにあるものは外のページだけが使う。
 *   ページの中の設定パネル（右上の ⚙ か Esc）で遊びながら変えられる。変えた値はこのブラウザにだけ覚える（共有の置き場所には書かない）。
 *   パネルの「書き出す」で出る文を、下の DEFAULTS に写すと、はじめの値になる。
 *
 *   世界のルールの数（風の長さ・燃え広がりの長さ・炎のダメージ など）はここに置かない。
 *   外と区画（パズル）で法則が違ってはいけないので、今の game/balance.js のまま使う。
 *
 * ブラウザでは グローバル変数 ADV_SETTINGS、node では module.exports で読める。
 */
(function (root) {
  'use strict';

  // 項目の一覧（パネルはこの順に並べる）。sec の項目は 0 にすると「起きない」
  var ITEMS = [
    { group: '時間', path: 'time.mode', name: '時間の進め方', type: 'select',
      options: [
        { value: 'cell', name: 'マスごと（できてから◯秒で、そのマスだけ）' },
        { value: 'kind', name: '種類ごと（種類ごとに◯秒おきに、全部いっしょ）' },
        { value: 'together', name: 'まとめて（◯秒おきに、ターン終了と同じ順で全部）' }
      ] },
    { group: '時間', path: 'time.together', name: 'まとめて: 何秒おき', type: 'sec', min: 0, max: 20, step: 0.1, only: 'together' },
    { group: '時間', path: 'time.parts.breeze', name: '風がやむ', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },
    { group: '時間', path: 'time.parts.gale', name: '強風がやむ', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },
    { group: '時間', path: 'time.parts.smallfire', name: '小さな炎が消える', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },
    { group: '時間', path: 'time.parts.catch', name: '炎が隣の森へ燃え移る', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },
    { group: '時間', path: 'time.parts.burnOut', name: '炎の燃え尽きを1つ数える（ターン終了1回ぶん）', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts', note: '「マスごと」でも◯秒おき（燃え尽きは数えで決まるルールなので）' },
    { group: '時間', path: 'time.parts.fireDamage', name: '炎の上にいるとダメージ', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts', note: '「マスごと」は乗ってから◯秒ごと' },
    { group: '時間', path: 'time.parts.burn', name: '火傷のダメージ', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts', note: '「マスごと」は火傷してから◯秒ごと' },
    { group: '時間', path: 'time.parts.heat', name: '火山の隣で熱のダメージ', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },
    { group: '時間', path: 'time.parts.petals', name: '花びらが散る', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },
    { group: '時間', path: 'time.parts.firewhirl', name: '火の渦が解ける', type: 'sec', min: 0, max: 20, step: 0.1, only: 'parts' },

    { group: '風の魔法使い', path: 'player.hp', name: 'HP', type: 'num', min: 1, max: 99, step: 1 },
    { group: '風の魔法使い', path: 'player.stepSec', name: '1マス歩く秒数', type: 'num', min: 0.03, max: 2, step: 0.01 },
    { group: '風の魔法使い', path: 'player.shotSec', name: '次に撃てるまでの秒数', type: 'num', min: 0, max: 5, step: 0.05 },
    { group: '風の魔法使い', path: 'player.hurtSec', name: '当たったあと無敵の秒数', type: 'num', min: 0, max: 5, step: 0.1 },

    { group: 'スライム', path: 'slime.hp', name: 'HP', type: 'num', min: 1, max: 99, step: 1, note: '「最初から」で効く。風の直撃は 1、弱い炎（燃え広がり）は 5' },
    { group: 'スライム', path: 'slime.stepSec', name: '1マス歩く秒数', type: 'num', min: 0.05, max: 5, step: 0.05 },
    { group: 'スライム', path: 'slime.notice', name: '気づく距離（歩くスライム）', type: 'num', min: 0, max: 30, step: 1, note: '縦横の歩数。気づくと追ってくる' },
    { group: 'スライム', path: 'slime.guardNotice', name: '気づく距離（番をするスライム）', type: 'num', min: 0, max: 30, step: 1, note: '地図の s。ふだんは動かない' },
    { group: 'スライム', path: 'slime.alert', name: '仲間に知らせる距離', type: 'num', min: 0, max: 30, step: 1, note: '気づいたスライムからこの距離のスライムも気づく（0 は知らせない。番をするスライムには知らせない）' },
    { group: 'スライム', path: 'slime.forget', name: '見失う距離', type: 'num', min: 0, max: 60, step: 1, note: '気づいたあと、これより離れると追うのをやめる' },
    { group: 'スライム', path: 'slime.damage', name: '体当たりのダメージ', type: 'num', min: 0, max: 99, step: 1 },
    { group: 'スライム', path: 'slime.attackSec', name: '体当たりの間の秒数', type: 'num', min: 0.1, max: 10, step: 0.1 },
    { group: 'スライム', path: 'slime.avoidFire', name: '炎・小さな炎を避けて歩く', type: 'bool' },

    { group: '風', path: 'wind.leave', name: '吹いたあとのマスに風を残す', type: 'bool', note: '切ると、風は何も残さない（オーナー 12/04「一旦残さない」）。区画は今のまま残る' },

    { group: '押す区間の敵', path: 'foes.guardHp', name: '動かない敵の HP', type: 'num', min: 1, max: 99, step: 1, note: '「最初から」で効く。風の直撃は 1。押すしかない、と分かる強さに' },
    { group: '押す区間の敵', path: 'foes.hardHp', name: '硬い敵の HP', type: 'num', min: 1, max: 99, step: 1, note: '「最初から」で効く' },
    { group: '押す区間の敵', path: 'foes.bossHp', name: '強い敵の HP', type: 'num', min: 1, max: 99, step: 1, note: '「最初から」で効く' },
    { group: '押す区間の敵', path: 'foes.damage', name: '体当たりのダメージ（動かない敵・硬い敵）', type: 'num', min: 0, max: 99, step: 1, note: '隣にいると体当たり。この2つはその場から動かない' },
    { group: '押す区間の敵', path: 'foes.attackSec', name: '体当たりの間の秒数（動かない敵・硬い敵）', type: 'num', min: 0.1, max: 10, step: 0.1 },
    { group: '押す区間の敵', path: 'foes.bossNotice', name: '強い敵: 気づく距離', type: 'num', min: 0, max: 30, step: 1, note: '縦横の歩数。気づくと追ってくる（オーナー 12/04）' },
    { group: '押す区間の敵', path: 'foes.bossStepSec', name: '強い敵: 1マス歩く秒数', type: 'num', min: 0.05, max: 5, step: 0.05 },
    { group: '押す区間の敵', path: 'foes.bossWindup', name: '強い敵: 隣に来てから体当たりまでの秒数（構え）', type: 'num', min: 0.1, max: 5, step: 0.1, note: '構えている間に押せば助かる' },
    { group: '押す区間の敵', path: 'foes.bossDamage', name: '強い敵: 体当たりのダメージ', type: 'num', min: 0, max: 99, step: 1, note: '魔法使いの HP 以上なら1発でやられる（この区間の最初から）' },

    { group: '画面', path: 'view.cell', name: '1マスの大きさ（px）', type: 'num', min: 16, max: 128, step: 1 },
    { group: '画面', path: 'view.fx', name: '見せ方の速さ（1 がふつう。大きいほどゆっくり）', type: 'num', min: 0.1, max: 5, step: 0.1 },
    { group: '画面', path: 'view.pauseInPanel', name: 'このパネルを開いている間は止める', type: 'bool' },
    { group: '画面', path: 'view.log', name: '起きたことを文で出す（確かめ用）', type: 'bool' }
  ];

  var DEFAULTS = {
    time: {
      mode: 'cell',
      together: 3,
      parts: { breeze: 1.5, gale: 1.5, smallfire: 2.5, catch: 3, burnOut: 3, fireDamage: 1, burn: 2, heat: 2, petals: 3, firewhirl: 3 }
    },
    player: { hp: 6, stepSec: 0.15, shotSec: 0.45, hurtSec: 1 },
    slime: { hp: 1, stepSec: 0.6, notice: 5, guardNotice: 1, alert: 4, forget: 12, damage: 1, attackSec: 1, avoidFire: true },
    wind: { leave: false },
    foes: { guardHp: 30, hardHp: 30, bossHp: 60, damage: 1, attackSec: 1.2, bossNotice: 3, bossStepSec: 0.8, bossWindup: 0.8, bossDamage: 99 },
    view: { cell: 48, fx: 1, pauseInPanel: true, log: false }
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function get(o, path) { return path.split('.').reduce(function (a, k) { return a == null ? undefined : a[k]; }, o); }
  function set(o, path, v) {
    var ks = path.split('.'), last = ks.pop();
    ks.forEach(function (k) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; });
    o[last] = v;
  }
  // 覚えていた値を、今の形にそろえる（知らない項目は捨て、型の違うものははじめの値）
  function merge(saved) {
    var out = clone(DEFAULTS);
    if (!saved || typeof saved !== 'object') return out;
    ITEMS.forEach(function (it) {
      var v = get(saved, it.path), d = get(DEFAULTS, it.path);
      if (v === undefined || typeof v !== typeof d) return;
      if (it.type === 'select' && !it.options.some(function (o) { return o.value === v; })) return;
      if (typeof v === 'number') { if (!isFinite(v)) return; v = Math.max(it.min, Math.min(it.max, v)); }
      set(out, it.path, v);
    });
    return out;
  }
  // 覚えた値のうち、はじめの値と違うものだけ（書き出し用）
  function diff(S) {
    var out = {};
    ITEMS.forEach(function (it) { var v = get(S, it.path); if (v !== get(DEFAULTS, it.path)) set(out, it.path, v); });
    return out;
  }

  var api = { ITEMS: ITEMS, DEFAULTS: DEFAULTS, merge: merge, diff: diff, get: get, set: set, clone: clone, STORE_KEY: 'caffilia.adventure.settings.v1' };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ADV_SETTINGS = api;
})(this);
