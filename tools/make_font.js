// フォントを、ゲームが読めるファイル（game/fonts/<key>.js）にする（オーナー 11/19「フォントを変更できるようにしたい」）。
//   node tools/make_font.js <フォントのファイル .ttf/.otf/.woff2> <key> "<フォントの名前>"
//   例: node tools/make_font.js "C:\...\RocknRollOne-Regular.ttf" rocknroll "RocknRoll One"
//
//   なぜ JS にするか: index.html をダブルクリック（file://）で開くと、ブラウザは別ファイルのフォント（@font-face の url）を読まない。
//   <script src> は読めるので、フォントを文字（base64）にして JS の中に入れ、@font-face を足す。設定でそのフォントを選んだときだけ読む（game/settings.js）。
//   作ったら game/settings.js の FONTS に { key, name, family } を足す。公開（tools/publish.js）は game/fonts/ の .js を全部出す。
var fs = require('fs');
var path = require('path');

var src = process.argv[2], key = process.argv[3], family = process.argv[4];
if (!src || !/^[a-z0-9]{1,24}$/.test(key || '') || !family) {
  console.error('使い方: node tools/make_font.js <フォントのファイル> <key（英小文字と数字）> "<フォントの名前>"');
  process.exit(1);
}
var ext = path.extname(src).toLowerCase();
var FORMAT = { '.ttf': ['font/ttf', 'truetype'], '.otf': ['font/otf', 'opentype'], '.woff2': ['font/woff2', 'woff2'], '.woff': ['font/woff', 'woff'] }[ext];
if (!FORMAT) { console.error('.ttf・.otf・.woff・.woff2 だけ'); process.exit(1); }
var b64 = fs.readFileSync(src).toString('base64');
var css = '@font-face{font-family:' + JSON.stringify(family) + ';src:url(data:' + FORMAT[0] + ';base64,' + b64 + ') format("' + FORMAT[1] + '");font-display:swap;}';
var out = '// ' + family + '（' + path.basename(src) + '）。tools/make_font.js で作った。手で直さない\n' +
  '(function () { var st = document.createElement(\'style\'); st.id = \'font-' + key + '\'; st.textContent = ' + JSON.stringify(css) + '; document.head.appendChild(st); })();\n';
var dir = path.join(__dirname, '..', 'game', 'fonts');
if (!fs.existsSync(dir)) fs.mkdirSync(dir);
fs.writeFileSync(path.join(dir, key + '.js'), out);
console.log('game/fonts/' + key + '.js を作りました（' + Math.round(out.length / 1024) + ' KB）');
