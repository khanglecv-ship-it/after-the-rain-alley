// Canvas-drawn textures owned by the props module: sign atlas (pole ads, plates, kei number plates),
// pole guard stripes, road-marking alpha atlas, vending machine front, foliage sprites (fallback only).
import * as THREE from 'three';
import { makeCanvas, canvasTex, makeRng, noise3 } from './util.js';

const JP = '"Yu Gothic", "YuGothic", "Meiryo", "Hiragino Sans", "Noto Sans JP", "MS Gothic", sans-serif';
const JPM = '"Yu Mincho", "YuMincho", "MS Mincho", "Hiragino Mincho ProN", serif';

// ---------------------------------------------------------------- sign atlas
// 2048 x 2048 canvas; regions in pixels -> UV rects. Plates are drawn so 1 px ~ 2 mm.
const AW = 2048, AH = 2048;
export const ATLAS_REGIONS = {};
function reg(name, x, y, w, h) { ATLAS_REGIONS[name] = { x, y, w, h, u0: x / AW, v0: 1 - (y + h) / AH, u1: (x + w) / AW, v1: 1 - y / AH }; }

function vtext(g, str, x, y, size, step, font = JP, color = '#111') {
  g.fillStyle = color; g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...str].forEach((ch, i) => g.fillText(ch, x, y + i * step));
}
function grime(g, x, y, w, h, rng, amount = 0.25) {
  // streaks + speckles so plates don't look brand new
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  for (let i = 0; i < 24 * amount * (w * h) / 20000 + 4; i++) {
    const sx = x + rng() * w, sy = y + rng() * h * 0.3, len = h * (0.2 + rng() * 0.8);
    const gr = g.createLinearGradient(sx, sy, sx, sy + len);
    gr.addColorStop(0, `rgba(60,50,35,${0.12 * amount + rng() * 0.12 * amount})`); gr.addColorStop(1, 'rgba(60,50,35,0)');
    g.fillStyle = gr; g.fillRect(sx, sy, 2 + rng() * 5, len);
  }
  for (let i = 0; i < (w * h) / 400 * amount; i++) {
    g.fillStyle = `rgba(40,35,25,${rng() * 0.25})`;
    g.fillRect(x + rng() * w, y + rng() * h, 1 + rng() * 2, 1 + rng() * 2);
  }
  const edge = g.createLinearGradient(x, y + h, x, y + h * 0.7);
  edge.addColorStop(0, `rgba(50,40,30,${0.35 * amount})`); edge.addColorStop(1, 'rgba(50,40,30,0)');
  g.fillStyle = edge; g.fillRect(x, y + h * 0.7, w, h * 0.3);
  g.restore();
}

export function makeSignAtlas() {
  const [c, g] = makeCanvas(AW, AH);
  const rng = makeRng(99);
  g.fillStyle = '#ddd'; g.fillRect(0, 0, AW, AH);

  // --- vertical pole ad plates (330 x 1400 mm) -> 165 x 700 px
  const ads = [
    { bg: '#f4f1e8', band: '#c8222a', top: '内科・小児科', name: 'たなか医院', sub: 'この先 80m', subc: '#c8222a' },
    { bg: '#f3d23a', band: '#1b1b1b', top: '酒・米・たばこ', name: 'まつもと商店', sub: '角を右へ', subc: '#1b1b1b' },
    { bg: '#f4f1e8', band: '#1d5c9a', top: '賃貸・売買', name: 'ひかり不動産', sub: '駅前通り', subc: '#1d5c9a' },
    { bg: '#e9f0e6', band: '#2f7a3a', top: '歯科', name: 'もりした歯科', sub: '土曜診療', subc: '#2f7a3a' },
  ];
  ads.forEach((a, i) => {
    const x = 8 + i * 176, y = 8, w = 165, h = 700;
    g.fillStyle = a.bg; g.fillRect(x, y, w, h);
    g.fillStyle = a.band; g.fillRect(x, y, w, 120);
    g.fillStyle = '#fff'; g.font = `bold 24px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(a.top, x + w / 2, y + 60);
    const name = a.name, n = [...name].length;
    const step = Math.min(88, 430 / n);
    vtext(g, name, x + w / 2, y + 120 + step * 0.65, Math.min(80, step * 0.92), step, JP, '#151515');
    g.fillStyle = a.subc; g.fillRect(x + 10, y + h - 86, w - 20, 64);
    g.fillStyle = '#fff'; g.font = `bold 26px ${JP}`; g.fillText(a.sub, x + w / 2, y + h - 54);
    grime(g, x, y, w, h, rng, 0.45);
    reg('ad' + i, x, y, w, h);
  });

  // --- wrapped pole ads (horizontal, wraps half circumference ~ 0.55 m x 1.2 m) -> 300 x 640
  const wraps = [
    { bg: '#f6f3ea', addr: '緑町二丁目', num: '14', name: 'クリーニング', name2: 'さくら', col: '#b01e2a' },
    { bg: '#f6f3ea', addr: '緑町三丁目', num: '7', name: '学習塾', name2: '明光ゼミ', col: '#1f4c8f' },
    { bg: '#f6f3ea', addr: '緑町二丁目', num: '22', name: '整骨院', name2: 'いしだ', col: '#1d6a3a' },
    { bg: '#f6f3ea', addr: '緑町三丁目', num: '3', name: '理容', name2: 'ヤマモト', col: '#7a2a8a' },
  ];
  wraps.forEach((a, i) => {
    const x = 720 + i * 320, y = 8, w = 300, h = 640;
    g.fillStyle = a.bg; g.fillRect(x, y, w, h);
    // blue address band on top (住居表示)
    g.fillStyle = '#1f4f9a'; g.fillRect(x, y, w, 150);
    g.fillStyle = '#fff'; g.font = `bold 46px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(a.addr, x + w / 2, y + 55);
    g.font = `bold 56px ${JP}`; g.fillText(a.num, x + w / 2, y + 112);
    vtext(g, a.name2, x + w / 2, y + 240, 74, 82, JP, a.col);
    g.fillStyle = a.col; g.font = `bold 34px ${JP}`; g.fillText(a.name, x + w / 2, y + h - 60);
    grime(g, x, y, w, h, rng, 0.5);
    reg('wrap' + i, x, y, w, h);
  });

  // --- flag (sleeve) plates 450 x 1200 mm -> 225 x 600
  const flags = [
    { bg: '#ffffff', name: 'そば処', name2: '長寿庵', col: '#222', acc: '#8a1c1c' },
    { bg: '#1e4f8a', name: 'コインランドリー', name2: '', col: '#fff', acc: '#f2c230' },
  ];
  flags.forEach((a, i) => {
    const x = 8 + i * 240, y = 730, w = 225, h = 600;
    g.fillStyle = a.bg; g.fillRect(x, y, w, h);
    g.strokeStyle = a.acc; g.lineWidth = 10; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    if (a.name2) {
      g.fillStyle = a.acc; g.font = `bold 40px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(a.name, x + w / 2, y + 60);
      vtext(g, a.name2, x + w / 2, y + 170, 110, 125, JPM, a.col);
    } else {
      vtext(g, a.name, x + w / 2, y + 60, 62, 62, JP, a.col);
    }
    grime(g, x, y, w, h, rng, 0.4);
    reg('flag' + i, x, y, w, h);
  });

  // --- pole number plates (white with black text) 120 x 240 mm -> 120 x 240
  for (let i = 0; i < 5; i++) {
    const x = 500 + i * 130, y = 730, w = 120, h = 240;
    g.fillStyle = '#f0efe8'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(x + 4, y + 4, w - 8, h - 8);
    g.fillStyle = '#111'; g.font = `bold 30px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('緑町', x + w / 2, y + 40);
    g.font = `bold 44px ${JP}`; g.fillText(`${['幹', '支', '幹', '分', '支'][i]}`, x + w / 2, y + 95);
    g.font = `bold 48px sans-serif`; g.fillText(`${[27, 28, 29, 30, 4][i]}`, x + w / 2, y + 160);
    g.font = `bold 22px ${JP}`; g.fillText(['右3', '左1', '右5', '左2', '1'][i], x + w / 2, y + 210);
    grime(g, x, y, w, h, rng, 0.6);
    reg('num' + i, x, y, w, h);
  }

  // --- kei-car number plates (yellow, 330 x 165 mm) -> 330 x 165
  const plates = [['多摩 580', 'さ 47-12'], ['練馬 581', 'あ 12-38']];
  plates.forEach((p, i) => {
    const x = 1180 + i * 350, y = 730, w = 330, h = 165;
    g.fillStyle = '#e8c21a'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#2a2a1a'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, w - 10, h - 10);
    g.fillStyle = '#1a1a14'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold 40px ${JP}`; g.fillText(p[0], x + w / 2, y + 42);
    const [kana, num] = p[1].split(' ');
    g.font = `bold 40px ${JP}`; g.fillText(kana, x + 38, y + 110);
    g.font = `bold 84px "Arial Narrow", Arial, sans-serif`; g.fillText(num, x + w / 2 + 22, y + 110);
    grime(g, x, y, w, h, rng, 0.3);
    reg('plate' + i, x, y, w, h);
  });

  // --- monthly parking sign 900 x 600 mm -> 450 x 300
  {
    const x = 1180, y = 920, w = 450, h = 300;
    g.fillStyle = '#f5f5f0'; g.fillRect(x, y, w, h);
    g.fillStyle = '#1f4f9a'; g.fillRect(x, y, w, 110);
    g.fillStyle = '#fff'; g.font = `bold 78px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('月極駐車場', x + w / 2, y + 58);
    g.fillStyle = '#c21d24'; g.font = `bold 34px ${JP}`; g.fillText('契約車以外の駐車禁止', x + w / 2, y + 150);
    g.fillStyle = '#222'; g.font = `bold 30px ${JP}`; g.fillText('空車あり  お問い合わせは', x + w / 2, y + 205);
    g.fillText('ひかり不動産 まで', x + w / 2, y + 250);
    grime(g, x, y, w, h, rng, 0.5);
    reg('parking', x, y, w, h);
  }

  // --- recycle bin label (wraps front) 400 x 200 mm -> 400 x 200
  {
    const x = 1650, y = 920, w = 380, h = 190;
    g.fillStyle = '#f4f4f2'; g.fillRect(x, y, w, h);
    g.fillStyle = '#1f62b0'; g.fillRect(x, y, w, 70);
    g.fillStyle = '#fff'; g.font = `bold 40px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('リサイクル', x + w / 2, y + 36);
    g.fillStyle = '#1f62b0'; g.font = `bold 36px ${JP}`; g.fillText('あきかん・ペットボトル', x + w / 2, y + 115);
    g.fillStyle = '#555'; g.font = `24px ${JP}`; g.fillText('ここに入れてください', x + w / 2, y + 160);
    grime(g, x, y, w, h, rng, 0.4);
    reg('recycle', x, y, w, h);
  }

  // --- traffic-mirror plate 500 x 180 -> 400 x 144
  {
    const x = 1180, y = 1240, w = 400, h = 144;
    g.fillStyle = '#f5f5f0'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#1f4f9a'; g.lineWidth = 6; g.strokeRect(x + 6, y + 6, w - 12, h - 12);
    g.fillStyle = '#1f4f9a'; g.font = `bold 52px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('交通安全', x + w / 2, y + 52);
    g.fillStyle = '#333'; g.font = `bold 30px ${JP}`; g.fillText('緑町 町会', x + w / 2, y + 108);
    grime(g, x, y, w, h, rng, 0.5);
    reg('mirrorPlate', x, y, w, h);
  }

  // --- speed limit disc (red ring, blue "30") 600 mm -> 300 x 300
  {
    const x = 1600, y = 1240, w = 300, h = 300, cx = x + w / 2, cy = y + h / 2;
    g.fillStyle = '#9aa0a3'; g.fillRect(x, y, w, h);
    g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(cx, cy, 148, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#c81e24'; g.lineWidth = 34; g.beginPath(); g.arc(cx, cy, 128, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#1a4aa0'; g.font = `bold 150px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('30', cx, cy + 8);
    grime(g, x, y, w, h, rng, 0.25);
    reg('speed30', x, y, w, h);
  }
  // --- school route plate (white/blue) 600 x 200 -> 300 x 100
  {
    const x = 1180, y = 1400, w = 300, h = 110;
    g.fillStyle = '#f5f5f0'; g.fillRect(x, y, w, h);
    g.fillStyle = '#1a4aa0'; g.font = `bold 66px ${JP}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('通学路', x + w / 2, y + h / 2 + 2);
    grime(g, x, y, w, h, rng, 0.3);
    reg('school', x, y, w, h);
  }
  // --- fire extinguisher box label (red) -> 160 x 220
  {
    const x = 1500, y = 1400, w = 90, h = 220;
    g.fillStyle = '#c4201e'; g.fillRect(x, y, w, h);
    vtext(g, '消火器', x + w / 2, y + 45, 58, 66, JP, '#fff');
    grime(g, x, y, w, h, rng, 0.5);
    reg('extinguisher', x, y, w, h);
  }
  // --- vending brand side decal (generic) -> 360 x 700
  {
    const x = 8, y = 1350, w = 360, h = 690;
    const gr = g.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, '#1f5fb0'); gr.addColorStop(1, '#0d2f66');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(255,255,255,0.9)'; g.font = `italic bold 70px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.save(); g.translate(x + w / 2, y + h / 2); g.rotate(-Math.PI / 2); g.fillText('DRINK  TIME', 0, 0); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + 60 + rng() * 240, y + 80 + rng() * 520, 20 + rng() * 60, 0, Math.PI * 2); g.fill(); }
    reg('vendSide', x, y, w, h);
  }
  // plain colours for small bits (sample a flat area)
  const flat = (name, col, x, y) => { g.fillStyle = col; g.fillRect(x, y, 40, 40); reg(name, x + 10, y + 10, 20, 20); };
  flat('white', '#efeee8', 1950, 1400);
  flat('black', '#141414', 1950, 1450);
  flat('amber', '#d98a1a', 1950, 1500);
  flat('red', '#c4201e', 1950, 1550);
  flat('blueDark', '#123a78', 1950, 1600);

  const tex = canvasTex(c);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, metalness: 0.05 });
  mat.name = 'propSigns';
  return { mat, regions: ATLAS_REGIONS, tex };
}

/** Remap a geometry's UVs (assumed 0..1 over the face) into an atlas region. */
export function atlasUV(geom, r, { flipU = false } = {}) {
  const uv = geom.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    let u = uv.getX(i), v = uv.getY(i);
    if (flipU) u = 1 - u;
    uv.setXY(i, r.u0 + (r.u1 - r.u0) * u, r.v0 + (r.v1 - r.v0) * v);
  }
  return geom;
}

// ---------------------------------------------------------------- pole guard stripes (yellow / black)
export function makeStripeMaterial() {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#e0b21c'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#161616';
  for (let k = -2; k < 4; k++) {
    g.beginPath();
    g.moveTo(k * 128, 256); g.lineTo(k * 128 + 64, 256); g.lineTo(k * 128 + 64 + 256, 0); g.lineTo(k * 128 + 256, 0); g.closePath(); g.fill();
  }
  // wear
  const rng = makeRng(5);
  for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(90,80,60,${rng() * 0.35})`; g.fillRect(rng() * 256, rng() * 256, 1 + rng() * 3, 1 + rng() * 3); }
  const t = canvasTex(c, { repeat: true });
  t.repeat.set(1 / 0.5, 1 / 0.5); // 0.5 m tile
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0 });
  m.name = 'poleGuard';
  return m;
}

// ---------------------------------------------------------------- road markings (alpha atlas)
// 1024 x 1024: [止まれ characters stacked, 1 column], [消火栓 text], [worn line strip]
export function makeRoadMarkAtlas() {
  const W = 1024, H = 1024;
  const [c, g] = makeCanvas(W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const regions = {};
  const R = (name, x, y, w, h) => { regions[name] = { u0: x / W, v0: 1 - (y + h) / H, u1: (x + w) / W, v1: 1 - y / H }; };
  // 止まれ: three characters, each drawn in a 300 x 300 cell and stretched along the road by geometry
  ['止', 'ま', 'れ'].forEach((ch, i) => {
    const x = 10 + i * 310, y = 10;
    g.font = `900 270px ${JP}`;
    g.fillText(ch, x + 150, y + 160);
    R('tomare' + i, x, y, 300, 300);
  });
  // 消火栓 (yellow material uses same alpha)
  g.font = `900 120px ${JP}`;
  g.fillText('消火栓', 512, 420);
  R('shoukasen', 312, 350, 400, 140);
  // solid strip region for lines (white)
  g.fillRect(10, 520, 60, 480);
  R('solid', 20, 530, 40, 460);
  // wear: knock out speckles and blotches everywhere (keeps it looking old)
  const rng = makeRng(77);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(0,0,0,${0.3 + rng() * 0.7})`;
    const r = rng() < 0.92 ? 1 + rng() * 2.5 : 4 + rng() * 9;
    g.beginPath(); g.arc(rng() * W, rng() * H, r, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
  // convert to grayscale alpha (white = paint)
  const tex = canvasTex(c, { srgb: false });
  return { tex, regions };
}

/** Worn edge-line alpha (tileable along v). */
export function makeLineWearTex() {
  const [c, g] = makeCanvas(64, 512);
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 512);
  const rng = makeRng(31);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 950; i++) {
    g.fillStyle = `rgba(0,0,0,${0.55 + rng() * 0.45})`;
    const r = rng() < 0.92 ? 0.8 + rng() * 1.8 : 3 + rng() * 8;
    g.beginPath(); g.arc(rng() * 64, rng() * 512, r, 0, Math.PI * 2); g.fill();
  }
  // ragged edges
  for (let y = 0; y < 512; y += 2) {
    g.fillStyle = 'rgba(0,0,0,1)';
    g.fillRect(0, y, 1 + rng() * 5, 2); g.fillRect(64 - 1 - rng() * 5, y, 6, 2);
  }
  // a few long gaps
  for (let i = 0; i < 2; i++) { const y = rng() * 512; g.fillStyle = 'rgba(0,0,0,0.9)'; g.fillRect(0, y, 64, 8 + rng() * 26); }
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 512);
  const alpha = canvasTex(c, { srgb: false, repeat: true });
  // brightness: dirty, tyre-polished, faded paint
  const [c2, g2] = makeCanvas(64, 512);
  const id = g2.createImageData(64, 512);
  for (let y = 0; y < 512; y++) for (let x = 0; x < 64; x++) {
    const n = 0.5 * fbmLocal(x * 0.06, y * 0.012) + 0.5 * fbmLocal(x * 0.3 + 9, y * 0.08);
    const v = Math.round(255 * Math.min(1, Math.max(0.35, 0.5 + n * 0.55)));
    const i = (y * 64 + x) * 4; id.data[i] = v; id.data[i + 1] = v * 0.98; id.data[i + 2] = v * 0.93; id.data[i + 3] = 255;
  }
  g2.putImageData(id, 0, 0);
  const color = canvasTex(c2, { srgb: true, repeat: true });
  return { alpha, color };
}
function fbmLocal(x, y) {
  let s = 0, a = 0.5;
  for (let o = 0; o < 4; o++) { s += a * (noise3(x, y, o * 7.1)); x *= 2.03; y *= 2.03; a *= 0.5; }
  return s;
}

// ---------------------------------------------------------------- vending machine front
// Face is 1.0 m wide x 1.83 m tall -> 512 x 936 canvas. Returns { map, emissiveMap }.
export function makeVendingTextures() {
  const W = 512, H = 936, px = W / 1.0; // px per meter
  const [c, g] = makeCanvas(W, H);
  const [ce, ge] = makeCanvas(W, H);
  const rng = makeRng(2024);
  const Y = (m) => H - m * px; // meters from bottom -> canvas y
  // base cabinet colour
  g.fillStyle = '#e9ecef'; g.fillRect(0, 0, W, H);
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  // header band
  g.fillStyle = '#1f5fb0'; g.fillRect(0, Y(1.83), W, 0.1 * px);
  g.fillStyle = '#fff'; g.font = `italic bold 34px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('DRINK  TIME', W / 2, Y(1.78));
  ge.fillStyle = '#2a4f8a'; ge.fillRect(0, Y(1.83), W, 0.1 * px);
  ge.fillStyle = '#ffffff'; ge.font = g.font; ge.textAlign = 'center'; ge.textBaseline = 'middle'; ge.fillText('DRINK  TIME', W / 2, Y(1.78));
  // display window
  const wx0 = 0.05 * px, wx1 = 0.95 * px, wy0 = Y(1.72), wy1 = Y(1.02);
  const bg = g.createLinearGradient(0, wy0, 0, wy1);
  bg.addColorStop(0, '#f6fbff'); bg.addColorStop(1, '#dfe9f2');
  g.fillStyle = bg; g.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
  ge.fillStyle = '#e8f1ff'; ge.fillRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
  const palette = ['#c8102e', '#1b4e9b', '#f2a900', '#2b8a3e', '#5a3a22', '#e8e8e8', '#111', '#7b2d8b', '#ff7f00', '#00a0c6', '#b5a46a', '#8b0000', '#3d6b2f'];
  const rows = 3, cols = 9;
  const rowH = (wy1 - wy0) / rows;
  for (let r = 0; r < rows; r++) {
    const shelfY = wy0 + rowH * (r + 1) - 34;
    for (let k = 0; k < cols; k++) {
      const cx = wx0 + 12 + (k + 0.5) * ((wx1 - wx0 - 24) / cols);
      const bottle = rng() < (r === 0 ? 0.25 : 0.55);
      const col = palette[Math.floor(rng() * palette.length)];
      const col2 = palette[Math.floor(rng() * palette.length)];
      const w = bottle ? 30 : 34, h = bottle ? 88 : 60;
      const x = cx - w / 2, y = shelfY - h;
      for (const gg of [g, ge]) {
        gg.fillStyle = col;
        if (bottle) {
          gg.fillRect(x, y + 22, w, h - 22);
          gg.beginPath(); gg.moveTo(x, y + 24); gg.lineTo(x + 9, y + 8); gg.lineTo(x + w - 9, y + 8); gg.lineTo(x + w, y + 24); gg.fill();
          gg.fillStyle = '#ddd'; gg.fillRect(x + 10, y, w - 20, 9);
          gg.fillStyle = col2; gg.fillRect(x, y + 40, w, 26);
        } else {
          gg.fillRect(x, y, w, h);
          gg.fillStyle = '#c9c9c9'; gg.fillRect(x, y, w, 5); gg.fillRect(x, y + h - 4, w, 4);
          gg.fillStyle = col2; gg.fillRect(x + 3, y + 18, w - 6, 18);
          gg.fillStyle = 'rgba(255,255,255,0.35)'; gg.fillRect(x + 4, y + 6, 4, h - 12);
        }
      }
      // price tag + button
      const hot = r === 2 && k > 5;
      for (const gg of [g, ge]) {
        gg.fillStyle = '#fff'; gg.fillRect(cx - 20, shelfY + 3, 40, 14);
        gg.fillStyle = '#111'; gg.font = 'bold 12px Arial'; gg.textAlign = 'center'; gg.textBaseline = 'middle';
        gg.fillText(['¥130', '¥140', '¥160', '¥110', '¥150'][Math.floor(rng() * 5)], cx, shelfY + 10);
        gg.fillStyle = hot ? '#e0301e' : '#1a6fd1'; gg.fillRect(cx - 14, shelfY + 19, 28, 9);
      }
    }
    // shelf strip
    g.fillStyle = '#9aa3ab'; g.fillRect(wx0, wy0 + rowH * (r + 1) - 3, wx1 - wx0, 3);
  }
  // つめた～い / あったか～い labels
  for (const gg of [g, ge]) {
    gg.font = `bold 14px ${JP}`;
    gg.fillStyle = '#1a6fd1'; gg.fillText('つめた〜い', wx0 + 80, wy1 - 6);
    gg.fillStyle = '#e0301e'; gg.fillText('あったか〜い', wx1 - 80, wy1 - 6);
  }
  // window frame
  g.strokeStyle = '#7d858c'; g.lineWidth = 6; g.strokeRect(wx0, wy0, wx1 - wx0, wy1 - wy0);
  // middle section: ad panel (left) + coin panel (right)
  const my0 = Y(1.0), my1 = Y(0.42);
  const ad = g.createLinearGradient(0, my0, 0, my1);
  ad.addColorStop(0, '#2a78d0'); ad.addColorStop(1, '#0f3c80');
  g.fillStyle = ad; g.fillRect(0.05 * px, my0, 0.6 * px, my1 - my0);
  ge.fillStyle = '#16345e'; ge.fillRect(0.05 * px, my0, 0.6 * px, my1 - my0);
  g.fillStyle = '#fff'; g.font = `bold 30px ${JP}`; g.textAlign = 'center';
  g.fillText('つめた〜い', 0.35 * px, my0 + 60);
  g.font = `bold 22px ${JP}`; g.fillText('おいしい水 ・ お茶 ・ コーヒー', 0.35 * px, my0 + 110);
  ge.fillStyle = '#8fb8ff'; ge.font = g.font; ge.textAlign = 'center'; ge.fillText('つめた〜い', 0.35 * px, my0 + 60);
  for (let k = 0; k < 7; k++) {
    g.fillStyle = `rgba(255,255,255,${0.15 + rng() * 0.2})`;
    g.beginPath(); g.arc(0.08 * px + rng() * 0.55 * px, my0 + 140 + rng() * 130, 8 + rng() * 26, 0, Math.PI * 2); g.fill();
  }
  // coin panel
  g.fillStyle = '#b9c0c6'; g.fillRect(0.68 * px, my0, 0.27 * px, my1 - my0);
  g.fillStyle = '#1a1a1a'; g.fillRect(0.72 * px, my0 + 30, 0.19 * px, 34); // display
  ge.fillStyle = '#ff3a2a'; ge.font = 'bold 26px monospace'; ge.textAlign = 'center'; ge.fillText('000', 0.815 * px, my0 + 48);
  g.fillStyle = '#ff5a40'; g.font = 'bold 26px monospace'; g.fillText('000', 0.815 * px, my0 + 48);
  g.fillStyle = '#333'; g.fillRect(0.74 * px, my0 + 90, 0.06 * px, 30); // coin slot plate
  g.fillStyle = '#000'; g.fillRect(0.765 * px, my0 + 95, 6, 20);
  g.fillStyle = '#333'; g.fillRect(0.72 * px, my0 + 140, 0.19 * px, 40); // bill slot
  g.fillStyle = '#000'; g.fillRect(0.735 * px, my0 + 158, 0.16 * px, 5);
  ge.fillStyle = '#3aff6a'; ge.fillRect(0.735 * px, my0 + 150, 8, 4);
  g.fillStyle = '#555'; g.fillRect(0.74 * px, my0 + 210, 0.14 * px, 50); // coin return
  g.fillStyle = '#111'; g.fillRect(0.76 * px, my0 + 228, 0.1 * px, 18);
  g.fillStyle = '#e8e8e8'; g.font = `12px ${JP}`; g.fillText('おつり', 0.81 * px, my0 + 272);
  // take-out door
  const dy0 = Y(0.38), dy1 = Y(0.1);
  g.fillStyle = '#4a5056'; g.fillRect(0.08 * px, dy0, 0.84 * px, dy1 - dy0);
  g.fillStyle = '#16191c'; g.fillRect(0.12 * px, dy0 + 18, 0.76 * px, dy1 - dy0 - 36);
  g.fillStyle = '#ddd'; g.font = `bold 16px ${JP}`; g.fillText('取出口', W / 2, dy0 + 10);
  // plinth
  g.fillStyle = '#2b2e31'; g.fillRect(0, Y(0.1), W, 0.1 * px);
  // grime
  for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(60,55,45,${rng() * 0.12})`; g.fillRect(rng() * W, H * 0.5 + rng() * H * 0.5, 1 + rng() * 3, 1 + rng() * 3); }
  return { map: canvasTex(c), emissiveMap: canvasTex(ce) };
}

// ---------------------------------------------------------------- foliage sprites (fallback when the
// texture library has no map for 'leaves' / 'pineNeedles'). Light grey-green so material colour tints.
export function makeLeafSprite(kind = 'broad', seed = 1) {
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  const rng = makeRng(seed);
  g.clearRect(0, 0, S, S);
  if (kind === 'needle') {
    // tufts of needles radiating from a few twigs
    for (let t = 0; t < 9; t++) {
      const cx = S * (0.25 + rng() * 0.5), cy = S * (0.25 + rng() * 0.5);
      const n = 70 + Math.floor(rng() * 50);
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2, L = S * (0.08 + rng() * 0.16);
        const l = 150 + Math.floor(rng() * 105);
        g.strokeStyle = `rgb(${l * 0.82 | 0},${l | 0},${l * 0.78 | 0})`;
        g.lineWidth = 2 + rng() * 1.6;
        g.beginPath(); g.moveTo(cx, cy);
        g.quadraticCurveTo(cx + Math.cos(a) * L * 0.5 + (rng() - 0.5) * 10, cy + Math.sin(a) * L * 0.5 + (rng() - 0.5) * 10, cx + Math.cos(a) * L, cy + Math.sin(a) * L);
        g.stroke();
      }
      g.fillStyle = 'rgb(120,95,70)'; g.beginPath(); g.arc(cx, cy, 4, 0, Math.PI * 2); g.fill();
    }
  } else {
    // a cluster of ~45 leaves inside a circle
    const leaves = kind === 'small' ? 70 : 42;
    for (let i = 0; i < leaves; i++) {
      const r = Math.sqrt(rng()) * S * 0.33, a = rng() * Math.PI * 2;
      const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r;
      const L = S * (kind === 'small' ? 0.055 : 0.085) * (0.7 + rng() * 0.6), Wd = L * (0.38 + rng() * 0.12);
      const rot = a + (rng() - 0.5) * 1.2;
      const l = 165 + Math.floor(rng() * 90);
      g.save(); g.translate(x, y); g.rotate(rot);
      g.fillStyle = `rgb(${l * 0.86 | 0},${l | 0},${l * 0.74 | 0})`;
      g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, -Wd * 1.25, L, 0); g.quadraticCurveTo(0, Wd * 1.25, -L, 0); g.fill();
      g.strokeStyle = `rgba(90,100,70,0.5)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-L, 0); g.lineTo(L * 0.9, 0); g.stroke();
      // shading half
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.moveTo(-L, 0); g.quadraticCurveTo(0, Wd * 1.25, L, 0); g.fill();
      g.restore();
    }
  }
  return canvasTex(c);
}
