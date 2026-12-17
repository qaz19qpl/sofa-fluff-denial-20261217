// "I Have Never Seen This Sofa Before" — a golden retriever's sworn statement.
// Pure Node: rasterises a cartoon at 2x, box-downsamples, encodes PNG by hand.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const S = 2;                 // supersampling factor
const W = 1024, H = 1024;
const BW = W * S, BH = H * S;
const buf = new Uint8Array(BW * BH * 3);

type Col = [number, number, number];
const C = {
  wall: [168, 216, 205] as Col, wallDark: [140, 196, 184] as Col,
  floor: [196, 141, 92] as Col, floorLine: [168, 116, 72] as Col,
  rug: [214, 92, 84] as Col, rugEdge: [240, 205, 150] as Col,
  sofa: [64, 110, 158] as Col, sofaDark: [46, 84, 126] as Col,
  sofaLight: [92, 138, 184] as Col, tear: [34, 58, 88] as Col,
  fluff: [250, 246, 236] as Col, fluffShade: [226, 216, 198] as Col,
  gold: [232, 168, 76] as Col, goldDark: [198, 128, 48] as Col,
  goldDeep: [166, 102, 34] as Col, cream: [252, 226, 176] as Col,
  nose: [52, 38, 34] as Col, ink: [44, 40, 48] as Col,
  white: [255, 255, 255] as Col, pink: [244, 150, 150] as Col,
  tongue: [238, 120, 138] as Col, halo: [250, 205, 64] as Col,
  frame: [120, 84, 52] as Col, paper: [252, 248, 232] as Col,
  red: [206, 64, 56] as Col,
};

function px(x: number, y: number, c: Col) {
  if (x < 0 || y < 0 || x >= BW || y >= BH) return;
  const i = (y * BW + x) * 3;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
}
function rect(x: number, y: number, w: number, h: number, c: Col) {
  const x0 = Math.round(x * S), y0 = Math.round(y * S);
  const x1 = Math.round((x + w) * S), y1 = Math.round((y + h) * S);
  for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) px(i, j, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: Col, rot = 0) {
  const r = Math.max(rx, ry);
  const cos = Math.cos(rot), sin = Math.sin(rot);
  for (let y = Math.floor((cy - r) * S); y <= (cy + r) * S; y++)
    for (let x = Math.floor((cx - r) * S); x <= (cx + r) * S; x++) {
      const dx = x / S - cx, dy = y / S - cy;
      const u = (dx * cos + dy * sin) / rx, v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) px(x, y, c);
    }
}
function poly(pts: [number, number][], c: Col) {
  let minY = 1e9, maxY = -1e9;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let y = Math.floor(minY * S); y <= maxY * S; y++) {
    const yy = y / S, xs: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 <= yy && y2 > yy) || (y2 <= yy && y1 > yy))
        xs.push(x1 + (yy - y1) / (y2 - y1) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.round(xs[k] * S); x <= xs[k + 1] * S; x++) px(x, y, c);
  }
}
function line(x1: number, y1: number, x2: number, y2: number, w: number, c: Col) {
  const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) * S * 2) + 1;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    ellipse(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, w / 2, w / 2, c);
  }
}
function curve(pts: [number, number][], w: number, c: Col) {
  // Catmull-Rom through pts
  const P = [pts[0], ...pts, pts[pts.length - 1]];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let t = 0; t < 1; t += 0.02) {
      const t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      ellipse(x, y, w / 2, w / 2, c);
    }
  }
}
function roundRect(x: number, y: number, w: number, h: number, r: number, c: Col) {
  rect(x + r, y, w - 2 * r, h, c); rect(x, y + r, w, h - 2 * r, c);
  ellipse(x + r, y + r, r, r, c); ellipse(x + w - r, y + r, r, r, c);
  ellipse(x + r, y + h - r, r, r, c); ellipse(x + w - r, y + h - r, r, r, c);
}
// deterministic pseudo-random
let seed = 48346;
function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

function fluffPuff(cx: number, cy: number, r: number) {
  ellipse(cx, cy + r * 0.18, r, r * 0.72, C.fluffShade);
  ellipse(cx - r * 0.45, cy + r * 0.1, r * 0.62, r * 0.55, C.fluff);
  ellipse(cx + r * 0.45, cy + r * 0.1, r * 0.62, r * 0.55, C.fluff);
  ellipse(cx, cy - r * 0.28, r * 0.7, r * 0.62, C.fluff);
  ellipse(cx - r * 0.18, cy - r * 0.42, r * 0.34, r * 0.3, C.white);
}

// ---- stroke font (grid 4 wide, 6 tall) ----
const GLYPH: Record<string, number[][]> = {
  A: [[0,6,2,0,4,6],[0.8,4,3.2,4]], B: [[0,0,0,6],[0,0,2.6,0,3.6,1.2,2.6,2.8,0,2.8],[2.6,2.8,3.8,4.2,2.8,6,0,6]],
  C: [[4,1,2.6,0,1,0.8,0,3,1,5.2,2.6,6,4,5]], D: [[0,0,0,6],[0,0,2.4,0,4,2,4,4,2.4,6,0,6]],
  E: [[4,0,0,0,0,6,4,6],[0,3,3,3]], F: [[4,0,0,0,0,6],[0,3,3,3]],
  G: [[4,1,2.6,0,1,0.8,0,3,1,5.2,2.6,6,4,5,4,3.4,2.4,3.4]],
  H: [[0,0,0,6],[4,0,4,6],[0,3,4,3]], I: [[2,0,2,6],[0.6,0,3.4,0],[0.6,6,3.4,6]],
  L: [[0,0,0,6,4,6]], M: [[0,6,0,0,2,3,4,0,4,6]],
  N: [[0,6,0,0,4,6,4,0]], O: [[1,0,3,0,4,1.4,4,4.6,3,6,1,6,0,4.6,0,1.4,1,0]],
  P: [[0,6,0,0,2.8,0,4,1.4,2.8,3,0,3]], R: [[0,6,0,0,2.8,0,4,1.4,2.8,3,0,3],[2.2,3,4,6]],
  S: [[4,1,2.8,0,1,0.6,0.2,2,1.4,3,3,3.6,3.9,4.8,3,6,1,6,0,5]],
  T: [[0,0,4,0],[2,0,2,6]], U: [[0,0,0,4.6,1,6,3,6,4,4.6,4,0]],
  V: [[0,0,2,6,4,0]], W: [[0,0,1,6,2,2.4,3,6,4,0]],
  Y: [[0,0,2,2.8,4,0],[2,2.8,2,6]],
  "?": [[0.6,1,1.6,0,3,0.4,3.6,1.8,2,3.2,2,4.2]],
  ".": [], "!": [[2,0,2,4]], "'": [[2,0,1.6,1.6]],
};
function textWidth(s: string, size: number) { return s.length * size * 0.82; }
function drawText(s: string, cx: number, y: number, size: number, c: Col, w = 5) {
  let x = cx - textWidth(s, size) / 2;
  for (const ch of s.toUpperCase()) {
    if (ch === ".") ellipse(x + size * 0.33, y + size * 0.94, w * 0.55, w * 0.55, c);
    else if (ch === "!") { line(x + size * 0.33, y, x + size * 0.33, y + size * 0.66, w, c); ellipse(x + size * 0.33, y + size * 0.94, w * 0.55, w * 0.55, c); }
    else if (ch === "?") {
      for (const seg of GLYPH["?"]) for (let i = 0; i + 3 < seg.length; i += 2)
        line(x + seg[i] / 6 * size, y + seg[i + 1] / 6 * size, x + seg[i + 2] / 6 * size, y + seg[i + 3] / 6 * size, w, c);
      ellipse(x + size * 0.33, y + size * 0.94, w * 0.55, w * 0.55, c);
    } else if (GLYPH[ch]) {
      for (const seg of GLYPH[ch]) for (let i = 0; i + 3 < seg.length; i += 2)
        line(x + seg[i] / 6 * size, y + seg[i + 1] / 6 * size, x + seg[i + 2] / 6 * size, y + seg[i + 3] / 6 * size, w, c);
    }
    x += size * 0.82;
  }
}

// ================= scene =================
// wall + floor
rect(0, 0, W, 700, C.wall);
for (let i = 0; i < 9; i++) rect(i * 128, 0, 3, 700, C.wallDark);
rect(0, 700, W, 324, C.floor);
for (let i = 0; i < 6; i++) rect(0, 716 + i * 54, W, 4, C.floorLine);
rect(0, 688, W, 14, C.white);

// crooked picture frame: the sofa in happier times
poly([[96, 96], [300, 76], [312, 252], [108, 272]], C.frame);
poly([[114, 112], [284, 96], [294, 236], [124, 252]], C.paper);
roundRect(146, 150, 118, 52, 14, C.sofa);
roundRect(136, 132, 30, 72, 12, C.sofaDark); roundRect(244, 132, 30, 72, 12, C.sofaDark);
ellipse(205, 128, 20, 20, C.halo);
drawText("BEFORE", 206, 212, 24, C.ink, 4);

// rug
ellipse(512, 920, 470, 108, C.rug);
ellipse(512, 920, 420, 88, C.rugEdge);
ellipse(512, 920, 380, 72, C.rug);

// ---- the exploded sofa ----
roundRect(108, 330, 808, 300, 46, C.sofaDark);            // back
roundRect(132, 352, 360, 240, 36, C.sofa);                 // left back cushion
roundRect(532, 352, 360, 240, 36, C.sofaLight);            // right back cushion
// giant tear in right cushion, guts spilling
poly([[640,400],[760,372],[846,430],[820,540],[700,580],[622,500]], C.tear);
for (let i = 0; i < 16; i++) fluffPuff(650 + rnd() * 190, 400 + rnd() * 160, 26 + rnd() * 30);
curve([[700,470],[760,560],[730,660],[790,740]], 16, C.fluff);
curve([[790,450],[850,540],[820,650]], 13, C.fluff);
// seat cushions, one flipped onto the floor
roundRect(140, 580, 350, 96, 30, C.sofaLight);
roundRect(534, 580, 350, 96, 30, C.sofa);
poly([[560,600],[700,584],[724,640],[600,668],[548,640]], C.tear);
for (let i = 0; i < 10; i++) fluffPuff(580 + rnd() * 130, 600 + rnd() * 50, 22 + rnd() * 24);
// armrests
roundRect(72, 470, 110, 240, 42, C.sofaDark);
roundRect(842, 470, 110, 240, 42, C.sofaDark);
ellipse(127, 486, 52, 34, C.sofa); ellipse(897, 486, 52, 34, C.sofa);
// springs escaping
for (const sx of [250, 780]) {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 24; i++) pts.push([sx + Math.sin(i * 1.5) * 22, 640 - i * 5]);
  curve(pts, 7, C.ink);
}
// detached cushion on floor, left, deflated
ellipse(196, 838, 150, 56, C.sofaDark);
ellipse(196, 824, 140, 50, C.sofa);
poly([[120,806],[220,788],[286,820],[200,848],[116,836]], C.tear);
for (let i = 0; i < 8; i++) fluffPuff(130 + rnd() * 150, 792 + rnd() * 40, 24 + rnd() * 26);

// fluff drifts on floor + airborne snow
for (let i = 0; i < 26; i++) fluffPuff(60 + rnd() * 900, 760 + rnd() * 210, 20 + rnd() * 42);
for (let i = 0; i < 60; i++) {
  const x = rnd() * 1024, y = 60 + rnd() * 640, r = 4 + rnd() * 13;
  ellipse(x, y, r, r * 0.75, rnd() > 0.4 ? C.fluff : C.white);
}

// ================= the defendant =================
// tail, wagging innocently (motion arcs)
curve([[648, 820], [770, 800], [838, 716]], 52, C.goldDark);
curve([[648, 820], [770, 800], [838, 716]], 34, C.gold);
ellipse(842, 708, 40, 30, C.cream, -0.7);
// (tail wag implied by the raised, cream-tipped tail itself)

// haunches + body, sitting very upright and proper
ellipse(392, 838, 118, 92, C.goldDark, 0.35);
ellipse(632, 838, 118, 92, C.goldDark, -0.35);
ellipse(512, 720, 168, 196, C.gold);
ellipse(512, 760, 112, 150, C.cream);
// front legs, straight as a choirboy's
roundRect(440, 700, 52, 196, 24, C.gold);
roundRect(532, 700, 52, 196, 24, C.gold);
line(442, 716, 442, 884, 6, C.goldDeep); line(490, 716, 490, 884, 6, C.goldDeep);
line(534, 716, 534, 884, 6, C.goldDeep); line(582, 716, 582, 884, 6, C.goldDeep);
ellipse(466, 906, 52, 26, C.cream); ellipse(558, 906, 52, 26, C.cream);
for (const fx of [446, 466, 486, 538, 558, 578]) line(fx, 892, fx, 916, 5, C.goldDeep);
// back paws splayed
ellipse(348, 916, 66, 28, C.cream, 0.25); ellipse(676, 916, 66, 28, C.cream, -0.25);
// a shred of sofa fabric tucked under one paw (evidence)
poly([[520, 918], [600, 906], [626, 934], [548, 946]], C.sofa);
line(536, 928, 610, 920, 5, C.sofaLight);

// ears
ellipse(372, 420, 62, 128, C.goldDark, 0.28);
ellipse(652, 420, 62, 128, C.goldDark, -0.28);
ellipse(380, 436, 36, 92, C.goldDeep, 0.28);
ellipse(644, 436, 36, 92, C.goldDeep, -0.28);
// head held high
ellipse(512, 424, 168, 152, C.gold);
ellipse(512, 360, 140, 92, C.gold);
// muzzle
ellipse(512, 500, 96, 72, C.cream);
ellipse(512, 462, 40, 28, C.nose);
ellipse(498, 452, 13, 8, C.white);
curve([[512, 488], [512, 516], [478, 534]], 7, C.ink);
curve([[512, 516], [546, 534]], 7, C.ink);
// tiny guilty tongue tip
ellipse(548, 540, 17, 24, C.tongue, 0.3);
// eyes: huge, shining, looking pointedly AWAY from the sofa
for (const ex of [446, 578]) {
  ellipse(ex, 410, 34, 40, C.white);
  ellipse(ex - 13, 402, 17, 21, C.ink);       // pupils slid far left
  ellipse(ex - 19, 392, 6, 8, C.white);
  ellipse(ex - 6, 414, 3.5, 4.5, C.white);
}
// raised innocent brows
curve([[408, 352], [446, 334], [486, 350]], 11, C.goldDeep);
curve([[538, 350], [578, 334], [616, 352]], 11, C.goldDeep);
// blush
ellipse(404, 486, 30, 17, C.pink); ellipse(620, 486, 30, 17, C.pink);
// fluff stuck on head + nose (the smoking gun)
fluffPuff(512, 282, 46); fluffPuff(448, 300, 30); fluffPuff(578, 298, 32);
fluffPuff(556, 448, 20);
// halo of innocence, slightly crooked
ellipse(512, 216, 86, 24, C.halo, -0.08);
ellipse(512, 216, 62, 13, C.wall, -0.08);

// chest fluff + collar with tag
fluffPuff(512, 640, 34); fluffPuff(452, 676, 26); fluffPuff(574, 672, 26);
curve([[428, 566], [512, 606], [596, 566]], 20, C.red);
ellipse(512, 612, 24, 24, C.halo);
drawText("?", 512, 598, 30, C.ink, 5);

// paw prints in fluff leading away
for (const [x, y, a] of [[250, 940, 0.4], [330, 968, -0.2], [740, 952, 0.3], [824, 922, -0.4]] as [number, number, number][]) {
  ellipse(x, y, 20, 15, C.fluffShade, a);
  for (let t = -1; t <= 1; t++) ellipse(x + t * 18, y - 20, 7, 9, C.fluffShade, a);
}

// speech bubble
roundRect(548, 44, 448, 176, 44, C.white);
poly([[648, 208], [600, 272], [724, 216]], C.white);
roundRect(548, 44, 448, 176, 44, C.white);
drawText("I HAVE NEVER", 772, 66, 38, C.ink, 6);
drawText("SEEN THIS SOFA", 772, 116, 38, C.ink, 6);
drawText("BEFORE.", 772, 166, 38, C.red, 6);

// ================= PNG encode =================
const raw = Buffer.alloc(H * (1 + W * 3));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 3)] = 0;
  for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) {
      const i = ((y * S + dy) * BW + x * S + dx) * 3;
      r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
    }
    const o = y * (1 + W * 3) + 1 + x * 3, n = S * S;
    raw[o] = r / n; raw[o + 1] = g / n; raw[o + 2] = b / n;
  }
}
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c; }
function crc32(b: Buffer) { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; ihdr[9] = 2;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
mkdirSync("/output", { recursive: true });
writeFileSync("/output/entry.png", png);
console.log(`wrote /output/entry.png ${png.length} bytes`);
