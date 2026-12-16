// Canvas-texture atlas for unique small signs: wooden / stone nameplates (表札, vertical kanji),
// blue address plates (住居表示), apartment name plates, a monthly-parking sign.
// One material for all of them -> one draw call.
import * as THREE from 'three';
import { makeRng, pick } from '../layout.js';

const NAMES = ['山本', '田中', '佐藤', '鈴木', '高橋', '渡辺', '伊藤', '中村', '小林', '加藤', '吉田', '山田', '松本', '井上', '木村', '林', '清水', '斎藤', '森', '池田', '橋本', '石川', '前田', '藤田', '岡田', '後藤', '村上', '近藤', '坂本', '遠藤', '青木', '西村', '福田', '太田', '三浦', '藤井', '岡本', '松田', '中川', '原田'];
const APTS = ['コーポ山田', 'さくら荘', '第二松風荘', 'メゾン中町', 'ハイツ青葉', '若葉荘', 'コーポ大島'];
const SERIF = '"Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "MS Mincho", "Noto Serif JP", serif';
const SANS = '"Yu Gothic", "YuGothic", "Meiryo", "Hiragino Sans", "Noto Sans JP", sans-serif';

export class SignAtlas {
  constructor(size = 2048) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.g = this.canvas.getContext('2d');
    this.g.fillStyle = '#777'; this.g.fillRect(0, 0, size, size);
    this.x = 0; this.y = 0; this.rowH = 0;
    this.rng = makeRng(31337);
    this.used = new Set();
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mat = new THREE.MeshStandardMaterial({ map: this.tex, roughness: 0.55, metalness: 0 });
    this.mat.name = 'archSigns';
  }
  alloc(w, h) {
    if (this.x + w > this.size) { this.x = 0; this.y += this.rowH + 2; this.rowH = 0; }
    if (this.y + h > this.size) return null;
    const r = { x: this.x, y: this.y, w, h };
    this.x += w + 2; this.rowH = Math.max(this.rowH, h);
    return r;
  }
  uv(r) { // u0 v0 u1 v1 (flipY default: v from bottom)
    const s = this.size;
    return [r.x / s, 1 - (r.y + r.h) / s, (r.x + r.w) / s, 1 - r.y / s];
  }
  name(seed) {
    const r = makeRng(seed);
    let n = pick(r, NAMES);
    for (let k = 0; k < 8 && this.used.has(n); k++) n = pick(r, NAMES);
    this.used.add(n);
    const R = this.alloc(96, 264); if (!R) return null;
    const g = this.g;
    const style = r() < 0.6 ? 'wood' : 'stone';
    if (style === 'wood') {
      const grd = g.createLinearGradient(R.x, 0, R.x + R.w, 0);
      grd.addColorStop(0, '#8a6a46'); grd.addColorStop(0.5, '#a5825a'); grd.addColorStop(1, '#7d5f3e');
      g.fillStyle = grd; g.fillRect(R.x, R.y, R.w, R.h);
      g.strokeStyle = 'rgba(60,40,20,0.35)';
      for (let i = 0; i < 9; i++) { g.beginPath(); const xx = R.x + 6 + i * 10 + r() * 4; g.moveTo(xx, R.y); g.lineTo(xx + r() * 6 - 3, R.y + R.h); g.stroke(); }
      g.fillStyle = '#1a120a';
    } else {
      g.fillStyle = '#d8d4cc'; g.fillRect(R.x, R.y, R.w, R.h);
      g.fillStyle = 'rgba(0,0,0,0.06)';
      for (let i = 0; i < 40; i++) g.fillRect(R.x + r() * R.w, R.y + r() * R.h, 2 + r() * 6, 1 + r() * 3);
      g.fillStyle = '#16161a';
    }
    g.font = `bold 72px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const chars = [...n];
    const step = Math.min(84, (R.h - 30) / chars.length);
    const y0 = R.y + R.h / 2 - (step * (chars.length - 1)) / 2;
    chars.forEach((c, i) => g.fillText(c, R.x + R.w / 2, y0 + i * step));
    // grime
    g.fillStyle = 'rgba(30,25,15,0.12)'; g.fillRect(R.x, R.y + R.h * 0.8, R.w, R.h * 0.2);
    this.tex.needsUpdate = true;
    return { uv: this.uv(R), style };
  }
  address(chome, ban) {
    const R = this.alloc(300, 100); if (!R) return null;
    const g = this.g;
    g.fillStyle = '#1d4c8c'; g.fillRect(R.x, R.y, R.w, R.h);
    g.strokeStyle = '#e8eef5'; g.lineWidth = 4; g.strokeRect(R.x + 5, R.y + 5, R.w - 10, R.h - 10);
    g.fillStyle = '#f4f6f8'; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.font = `bold 46px ${SANS}`;
    g.fillText(`中町 ${chome}-${ban}`, R.x + R.w / 2, R.y + 42);
    g.font = `18px ${SANS}`;
    g.fillText(`Naka-machi ${chome}-${ban}`, R.x + R.w / 2, R.y + 78);
    this.tex.needsUpdate = true;
    return { uv: this.uv(R) };
  }
  apartment(seed) {
    const r = makeRng(seed);
    const n = pick(r, APTS);
    const R = this.alloc(420, 120); if (!R) return null;
    const g = this.g;
    g.fillStyle = r() < 0.5 ? '#e9e4d6' : '#3a3530'; g.fillRect(R.x, R.y, R.w, R.h);
    const dark = g.fillStyle === '#3a3530';
    g.fillStyle = dark ? '#e8dcc0' : '#2a2a30';
    g.font = `bold 68px ${SERIF}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(n, R.x + R.w / 2, R.y + R.h / 2 + 4);
    g.fillStyle = 'rgba(40,30,20,0.18)'; g.fillRect(R.x, R.y + R.h - 18, R.w, 18);
    this.tex.needsUpdate = true;
    return { uv: this.uv(R) };
  }
  parking() {
    const R = this.alloc(360, 240); if (!R) return null;
    const g = this.g;
    g.fillStyle = '#eeeeea'; g.fillRect(R.x, R.y, R.w, R.h);
    g.fillStyle = '#1d4c8c'; g.fillRect(R.x, R.y, R.w, 92);
    g.fillStyle = '#ffffff'; g.font = `bold 62px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('月極駐車場', R.x + R.w / 2, R.y + 48);
    g.fillStyle = '#c0281e'; g.font = `bold 44px ${SANS}`;
    g.fillText('空車あり', R.x + R.w / 2, R.y + 130);
    g.fillStyle = '#222'; g.font = `24px ${SANS}`;
    g.fillText('中町不動産  ☎ 03-3712-4058', R.x + R.w / 2, R.y + 192);
    g.fillStyle = 'rgba(60,40,20,0.15)'; g.fillRect(R.x, R.y + R.h - 30, R.w, 30);
    this.tex.needsUpdate = true;
    return { uv: this.uv(R) };
  }
}

/** Adds a sign plate (front face textured from the atlas) in the current kit frame, facing +z. */
export function signPlate(kit, atlas, info, x, y, z, w, h, d, backMat) {
  if (!info) return;
  const [u0, v0, u1, v1] = info.uv;
  kit.box(backMat, x - w / 2, y - h / 2, z, x + w / 2, y + h / 2, z + d, 'fk');
  kit.quad(atlas.mat, [x - w / 2, y - h / 2, z + d], [x + w / 2, y - h / 2, z + d], [x + w / 2, y + h / 2, z + d], [x - w / 2, y + h / 2, z + d], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
}
