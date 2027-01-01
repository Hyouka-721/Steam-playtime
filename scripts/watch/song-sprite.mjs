/* 把年度歌单封面（docs/img/songs/t/*.webp）打包成单张雪碧图，
   将 90 个 <img> / 66 个独立请求压成 1 个请求。
   用法：node scripts/watch/song-sprite.mjs [--cell=256] [--quality=76]
   输出：docs/img/songs/sprite.webp + 供 watch.js 内嵌的映射 JSON。 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire('C:/Users/33329/.workbuddy/binaries/node/workspace/');
const sharp = require('sharp');

const ROOT = process.cwd();
const SONGS = path.join(ROOT, 'docs/data/songs.json');
const DIR = path.join(ROOT, 'docs/img/songs/t');
const OUT = path.join(ROOT, 'docs/img/songs/sprite.webp');
const MAP_OUT = path.join(ROOT, 'docs/data/songs-sprite.json');

const arg = (k, d) => {
  const m = process.argv.find((a) => a.startsWith('--' + k + '='));
  return m ? Number(m.split('=')[1]) : d;
};
/* 第 330 轮：单格 128²→256²（像素 ×4），画质恢复到 88px 显示 2.9× 采样、
   手机 173px 显示 1.48× 采样；仍 1 次请求、555KB（原 66 张 1.73MB 的 32%）。 */
const CELL = arg('cell', 256);
const QUALITY = arg('quality', 76);
const COLS = 8;
const WATCH_JS = path.join(ROOT, 'docs/watch.js');

const data = JSON.parse(fs.readFileSync(SONGS, 'utf8'));
const used = new Set();
for (const g of data.years || []) {
  for (const s of g.songs || []) {
    const u = String(s.cover || '');
    const m = u.match(/^img\/songs\/t\/([^/?#]+)(?:\?|$)/);
    if (m) used.add(m[1]);
  }
}
const files = [...used].filter((f) => fs.existsSync(path.join(DIR, f))).sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'));
const ROWS = Math.ceil(files.length / COLS);

const composites = [];
const map = [];
let rawKB = 0;
for (let i = 0; i < files.length; i++) {
  const f = files[i];
  const src = path.join(DIR, f);
  const buf = fs.readFileSync(src);
  rawKB += buf.length / 1024;
  const tile = await sharp(buf).resize(CELL, CELL, { fit: 'cover', position: 'centre' }).toBuffer();
  const col = i % COLS, row = Math.floor(i / COLS);
  composites.push({ input: tile, left: col * CELL, top: row * CELL });
  map.push({ k: f, c: col, r: row });
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const outBuf = await sharp({
  create: { width: COLS * CELL, height: ROWS * CELL, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
}).composite(composites).webp({ quality: QUALITY, effort: 6, alphaQuality: 80 }).toBuffer();
fs.writeFileSync(OUT, outBuf);

const hash = crypto.createHash('sha256').update(outBuf).digest('hex').slice(0, 8);
const url = `img/songs/sprite.webp?v=${hash}`;
const json = { url, cols: COLS, rows: ROWS, cell: CELL, files: map };
fs.writeFileSync(MAP_OUT, JSON.stringify(json, null, 2) + '\n', 'utf8');

const inline = JSON.stringify({ url, cols: COLS, rows: ROWS, files: map });
if (fs.existsSync(WATCH_JS)) {
  const js = fs.readFileSync(WATCH_JS, 'utf8');
  const re = /(\/\* SPRITE:BEGIN \*\/)[\s\S]*?(\/\* SPRITE:END \*\/)/;
  if (re.test(js)) {
    fs.writeFileSync(WATCH_JS, js.replace(re, `$1 ${inline} $2`), 'utf8');
  }
}

console.log(JSON.stringify({
  files: files.length, grid: `${COLS}x${ROWS}`, cell: CELL, url,
  srcKB: Math.round(rawKB), spriteKB: Math.round(outBuf.length / 1024),
  savedPct: Math.round((1 - outBuf.length / (rawKB * 1024)) * 100),
  out: path.relative(ROOT, OUT), map: path.relative(ROOT, MAP_OUT)
}));
