/*
 * adventure/stages.js — 外の仕掛けから突入する、区画（ターン制）のステージ。
 *   外で発見したことを、区画で使いこなす（発見 → 実践。オーナー 12/26）。
 *   地図の仕掛け（map.js の spots）から 'adv:<id>' で指す。形は、みんなのステージと同じ { def, texts }（docs/条件の書き方.md）。
 *   共有の置き場所には置かない。ネットがなくても、ダブルクリック（file://）でも遊べる。
 *   cut:  外の地図のどこを切り取ったか { map, x, y }（四角の左上）。rows はその場所の地形と同じ（ふさぎ・G は空き）。突入すると、その四角が盤面になる
 *         （オーナー 12/27「アドベンチャーステージの一部分を切り取ってストラテジーさせる感じのイメージで」）
 *   look: 敵の姿（動き方 → adventure/look.js の姿）。穴から出てくる敵も、この姿と数。
 *   from: 既存のチュートリアルの id。置き場所（か、このブラウザの控え）にあれば、その今の中身で遊ぶ。def は、つながらないときの写し
 *   play: クリアの手順の例（1ターンずつ、[移る先, 撃つ向き]。画面と同じ「一斉」。tests/adventure.js が、今のルールで勝てるかを確かめる）
 *
 * ブラウザでは グローバル変数 ADV_STAGES、node では module.exports で読める。
 */
(function (root) {
  'use strict';
  // 文字は最小限（外と同じく、見て分かる）。隠すものの名前は game/ui.js の QUIET
  var QUIET = ['goal', 'cellInfo', 'retryHint', 'tileLabel', 'unitText', 'stanceTag'];
  var LIST = {
    // 外「風で押す」で覚えたこと: 押す・奈落へ落とす。
    //   進んでくる敵は、正面から押しても戻るだけ（1マス押して1マス進む）。横に回って押すと落ちる。
    hashi: {
      cut: { map: 'oshi', x: 12, y: 1 },
      look: { march: 'hard', still: 'guard' },
      def: {
        name: '穴の上の橋',
        rows: [
          'AAAAAA',
          'AAA.AA',
          'A.....',
          '......',
          'A.....',
          'AAA.AA',
          'AAAAAA'
        ],
        allies: [['wind', 0, 3, { facing: 'right' }]],
        enemies: [
          ['fire', 5, 3, { stand: 'march', hp: 30 }, 'left'],
          ['fire', 3, 2, { stand: 'still', hp: 30 }, 'left']
        ],
        template: 'annihilate',
        quiet: QUIET
      },
      play: [['2,3', 'right'], ['3,4', 'up'], ['3,4', 'up'], ['2,4', 'up'], ['3,3', 'up']]
    },
    // 外「火山地帯」で気づいたことを、すぐ使う: 炎に風を当てると、離れた敵まで届く。
    //   既存の「風・ドライヤー」（オーナー 12/27「（火山地帯の穴の先を替えて）してください」）。色と姿だけ外に合わせる
    dryer: {
      from: 'tmwglv3ntkh8',
      cut: { map: 'kazan', x: 36, y: 1 },
      look: { still: 'slime-guard' },
      def: {
        name: '風・ドライヤー',
        rows: ['.', '.', 'X', '.', '.'],
        allies: [['wind', 0, 4, { facing: 'up' }]],
        enemies: [['fire', 0, 0, { aim: 'count', avoid: 'wall', cross: 'none', stand: 'still' }, 'down']],
        template: 'annihilate',
        quiet: QUIET
      },
      play: [['0,4', 'up']]
    },
    // その応用（火山地帯の区間3）: 炎に風を当てると、風下へ燃え広がる。押す、も使う。
    //   敵は真ん中が1歩先に出て、並んで進んでくる。真ん中を1マス押し戻すと横一列にそろい、炎の列に来たとき、風1発でまとめて焼ける。
    narabi: {
      cut: { map: 'kazan', x: 52, y: 8 },
      look: { march: 'slime-roam' },
      def: {
        name: '巣の番人たち',
        rows: [
          '......',
          '......',
          '......',
          '......',
          '.X....',
          '......',
          '......'
        ],
        allies: [['wind', 1, 6, { facing: 'up' }]],
        enemies: [
          ['fire', 2, 1, { stand: 'march', hp: 5 }, 'down'],
          ['fire', 3, 2, { stand: 'march', hp: 5 }, 'down'],
          ['fire', 4, 1, { stand: 'march', hp: 5 }, 'down']
        ],
        template: 'annihilate',
        quiet: QUIET
      },
      play: [['1,5', 'up'], ['3,5', 'up'], ['1,5', 'up'], ['0,4', 'right']]
    },
    // まとめ: この面で見つけたことを全部使う（オーナー 12/27「それをもとに最後のステージをクリアする」）。
    //   枯れ草の列は、下の炎からターンごとに燃え移っていく（自分で広がる自然）。番の2体は、歩いてきた側から1マス押すと列に乗る。
    //   進んでくる硬い敵は、横に回って押すと奈落へ。列がそろったら、炎に風を当ててまとめて倒す。
    matome: {
      cut: { map: 'kazan', x: 62, y: 4 },
      look: { march: 'hard', still: 'slime-guard' },
      def: {
        name: 'まとめ',
        rows: [
          'A.AAAAAA',
          'A......A',
          '....g..A',
          '....g..A',
          '....g..A',
          'A...X..A',
          'AAA....A'
        ],
        allies: [['wind', 0, 3, { facing: 'right' }]],
        enemies: [
          ['fire', 1, 0, { stand: 'march', hp: 30 }, 'down'],
          ['fire', 3, 2, { stand: 'still', hp: 20 }, 'left'],
          ['fire', 4, 3, { stand: 'still', hp: 20 }, 'left'],
          ['fire', 3, 4, { stand: 'still', hp: 20 }, 'left']
        ],
        template: 'annihilate',
        quiet: QUIET
      },
      play: [['1,4', 'right'], ['1,2', 'right'], ['2,1', 'left'], ['4,1', 'down'], ['4,1', 'down']]
    }
  };
  // ref は 'adv:<id>'。なければ null
  function find(ref) {
    var m = /^adv:([a-z0-9]+)$/.exec(String(ref));
    return m && Object.prototype.hasOwnProperty.call(LIST, m[1]) ? LIST[m[1]] : null;
  }
  var api = { LIST: LIST, find: find };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ADV_STAGES = api;
})(this);
