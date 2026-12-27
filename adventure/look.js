/*
 * adventure/look.js — 外の人と敵の見た目（区画でも同じ姿で出すため）。
 *   外の仕掛けから突入したステージ（adv:）では、外で歩いていた魔法使いと、穴から出てきた敵が、そのままの姿で盤面に立つ（オーナー 12/26「違和感なくステージに突入」）。
 *   外は canvas（adventure/game.js の drawMage・drawSlime・drawFoe）、区画は駒の絵（game/ui.js の unitImg）なので、同じ形をここで SVG にする。
 *   色はここの1か所。外の絵を変えたら、ここも合わせる。
 *
 * ブラウザでは グローバル変数 ADV_LOOK、node では module.exports で読める。
 */
(function (root) {
  'use strict';
  // 仲間の服の色（魔法ごと）: [服, 帽子]
  var ROBE = { wind: ['#2f8fd0', '#1e5f99'], fire: ['#d0452f', '#99301e'], water: ['#2f5fd0', '#1e3f99'], earth: ['#8a6a3a', '#5e4626'],
    grass: ['#3f9a3f', '#2a6a2a'], thunder: ['#c9a227', '#8a6d12'], ice: ['#7cc7e0', '#3f8aa3'], dark: ['#5b3f8a', '#3a275c'], other: ['#888', '#555'] };
  // 押す区間の敵: [体, 帯, 大きさ]
  var FOE = { guard: ['#8a8580', '#5d5955', 1], hard: ['#3e5370', '#26354a', 1.05], boss: ['#b33a3a', '#7a2020', 1.25] };
  var EYE = { guard: '#2a2725', hard: '#9fd3ff', boss: '#ffd23f' };
  var SLIME = { roam: '#59c25a', guard: '#3fa08a' };
  var DIR = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

  // 1マスを 100 とした絵（横 100・縦 120。足もとが下の端）
  function svg(inner) {
    return 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120">' + inner + '</svg>');
  }
  function mage(magic, facing) {
    var c = ROBE[magic] || ROBE.other, D = DIR[facing] || DIR.down;
    var face = facing === 'up' ? '' : '<circle cx="' + (50 + D[0] * 8 - 5) + '" cy="58" r="2.4" fill="#3a2a22"/><circle cx="' + (50 + D[0] * 8 + 5) + '" cy="58" r="2.4" fill="#3a2a22"/>';
    return svg('<path d="M18 114 L50 48 L82 114 Z" fill="' + c[0] + '"/><circle cx="50" cy="56" r="17" fill="#f2d2b6"/>' + face +
      '<path d="M22 48 L56 0 L78 48 Z" fill="' + c[1] + '"/>');
  }
  function slime(kind, facing) {
    var D = DIR[facing] || DIR.down, ex = D[0] * 9, ey = D[1] * 5;
    return svg('<path d="M8 112 Q8 42 50 40 Q92 42 92 112 Z" fill="' + (SLIME[kind] || SLIME.roam) + '"/>' +
      '<ellipse cx="32" cy="62" rx="8" ry="12" fill="#fff" opacity=".35" transform="rotate(-28 32 62)"/>' +
      (facing === 'up' ? '' : '<ellipse cx="' + (36 + ex) + '" cy="' + (80 + ey) + '" rx="4.6" ry="8" fill="#1b2a1b"/><ellipse cx="' + (64 + ex) + '" cy="' + (80 + ey) + '" rx="4.6" ry="8" fill="#1b2a1b"/>'));
  }
  function foe(role, facing) {
    var L = FOE[role] || FOE.guard, D = DIR[facing] || DIR.down, ex = D[0] * 8, ey = D[1] * 4;
    var h = '<path d="M12 114 L16 48 Q50 14 84 48 L88 114 Z" fill="' + L[0] + '"/><rect x="12" y="82" width="76" height="9" fill="' + L[1] + '"/>';
    if (role === 'hard') h += '<rect x="5" y="40" width="17" height="19" fill="' + L[1] + '"/><rect x="78" y="40" width="17" height="19" fill="' + L[1] + '"/>';
    if (role === 'boss') h += '<path d="M28 38 L18 6 L44 30 Z M72 38 L82 6 L56 30 Z" fill="' + L[1] + '"/>';
    if (facing !== 'up') h += '<ellipse cx="' + (36 + ex) + '" cy="' + (57 + ey) + '" rx="6" ry="4" fill="' + EYE[role] + '"/><ellipse cx="' + (64 + ex) + '" cy="' + (57 + ey) + '" rx="6" ry="4" fill="' + EYE[role] + '"/>';
    return svg(h);
  }
  // 区画のユニット → 絵。cast はステージの look（動き方 → 姿。adventure/stages.js）。決めていないものは null（区画のいつもの駒）
  function url(u, cast, facing) {
    facing = facing || u.facing;
    if (u.side === 'ally') return mage(u.magic, facing);
    var k = u.side === 'enemy' && cast && cast[u.stand];
    if (!k) return null;
    return SLIME[k.replace(/^slime-/, '')] && /^slime-/.test(k) ? slime(k.replace(/^slime-/, ''), facing) : foe(k, facing);
  }
  var api = { ROBE: ROBE, FOE: FOE, SLIME: SLIME, url: url };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ADV_LOOK = api;
})(this);
