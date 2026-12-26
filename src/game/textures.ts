import * as THREE from 'three';
import { DEPTS, type Dept, type Icon, type Product } from './catalog';
import { quality } from './quality';

export const DISPLAY = '"Bricolage Grotesque Variable", "Trebuchet MS", system-ui, sans-serif';
export const MONO = '"IBM Plex Mono", ui-monospace, monospace';

type Ctx = CanvasRenderingContext2D;

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7) >>> 0;

export function canvasTex(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void, repeat = false): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = quality.tier === 'low' ? 2 : 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function fit(c: Ctx, text: string, maxW: number, size: number, weight = 800, family = DISPLAY) {
  let s = size;
  do {
    c.font = `${weight} ${s}px ${family}`;
    if (c.measureText(text).width <= maxW) break;
    s -= 2;
  } while (s > 10);
  return s;
}

export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
const ink = (bg: string) => (lum(bg) > 0.62 ? '#1d1a17' : '#ffffff');

function drawIcon(c: Ctx, icon: Icon, x: number, y: number, r: number, a: string, b: string) {
  c.save();
  c.translate(x, y);
  c.scale(r / 50, r / 50);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const circle = (px: number, py: number, pr: number, col: string) => {
    c.fillStyle = col;
    c.beginPath();
    c.arc(px, py, pr, 0, 7);
    c.fill();
  };
  const leaf = (px: number, py: number, s: number, rot: number, col: string) => {
    c.save();
    c.translate(px, py);
    c.rotate(rot);
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(0, -s);
    c.quadraticCurveTo(s * 0.8, 0, 0, s);
    c.quadraticCurveTo(-s * 0.8, 0, 0, -s);
    c.fill();
    c.restore();
  };
  switch (icon) {
    case 'fruit':
      circle(-14, 8, 27, a);
      circle(16, 12, 24, a);
      circle(-22, 0, 7, 'rgba(255,255,255,.6)');
      leaf(6, -28, 17, 0.9, '#3f9a35');
      break;
    case 'leaf':
      leaf(0, 6, 40, 0, a);
      leaf(-20, 12, 30, -0.7, a);
      leaf(20, 12, 30, 0.7, a);
      c.strokeStyle = b;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, -25);
      c.lineTo(0, 44);
      c.stroke();
      break;
    case 'wheat':
      c.strokeStyle = a;
      c.lineWidth = 5;
      c.beginPath();
      c.moveTo(0, 45);
      c.lineTo(0, -20);
      c.stroke();
      for (let i = 0; i < 4; i++) {
        leaf(-13, -22 + i * 16, 13, -0.6, a);
        leaf(13, -22 + i * 16, 13, 0.6, a);
      }
      leaf(0, -38, 13, 0, a);
      break;
    case 'drop':
      c.fillStyle = a;
      c.beginPath();
      c.moveTo(0, -45);
      c.bezierCurveTo(20, -10, 34, 6, 34, 18);
      c.arc(0, 18, 34, 0, Math.PI);
      c.bezierCurveTo(-34, 6, -20, -10, 0, -45);
      c.fill();
      circle(-12, 20, 8, 'rgba(255,255,255,.75)');
      break;
    case 'star':
    case 'sun': {
      const n = icon === 'star' ? 5 : 14;
      const inner = icon === 'star' ? 20 : 34;
      c.fillStyle = a;
      c.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const q = (i * Math.PI) / n - Math.PI / 2;
        const R = i % 2 ? inner : 46;
        c.lineTo(Math.cos(q) * R, Math.sin(q) * R);
      }
      c.fill();
      if (icon === 'sun') circle(0, 0, 25, b);
      break;
    }
    case 'snow':
      c.strokeStyle = a;
      c.lineWidth = 7;
      for (let i = 0; i < 6; i++) {
        c.save();
        c.rotate((i * Math.PI) / 3);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(0, -42);
        c.moveTo(-11, -36);
        c.lineTo(0, -24);
        c.lineTo(11, -36);
        c.stroke();
        c.restore();
      }
      break;
    case 'bean':
      for (const [px, py, q] of [[-18, -12, 0.5], [17, -6, -0.6], [-4, 22, 1.4]]) {
        c.save();
        c.translate(px, py);
        c.rotate(q);
        c.fillStyle = a;
        c.beginPath();
        c.ellipse(0, 0, 15, 23, 0, 0, 7);
        c.fill();
        c.strokeStyle = b;
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(0, -18);
        c.quadraticCurveTo(7, 0, 0, 18);
        c.stroke();
        c.restore();
      }
      break;
    case 'cow':
      circle(0, 4, 36, '#fff');
      circle(-20, -12, 14, '#2a2523');
      circle(22, 4, 10, '#2a2523');
      c.fillStyle = '#ffb3b8';
      c.beginPath();
      c.ellipse(0, 24, 24, 14, 0, 0, 7);
      c.fill();
      circle(-9, 24, 3.5, '#7d3b40');
      circle(9, 24, 3.5, '#7d3b40');
      circle(-13, -2, 4, '#111');
      circle(13, -2, 4, '#111');
      break;
    case 'bubbles':
      for (const [px, py, pr] of [[-16, 14, 24], [18, 2, 18], [-4, -24, 13], [22, 32, 10], [-32, -14, 8]]) {
        circle(px, py, pr, a);
        circle(px - pr * 0.3, py - pr * 0.35, pr * 0.24, 'rgba(255,255,255,.9)');
      }
      break;
    case 'fish':
      c.fillStyle = a;
      c.beginPath();
      c.ellipse(-6, 0, 34, 19, 0, 0, 7);
      c.fill();
      c.beginPath();
      c.moveTo(22, 0);
      c.lineTo(46, -20);
      c.lineTo(46, 20);
      c.fill();
      circle(-22, -5, 4, '#111');
      break;
    case 'pizza':
      circle(0, 0, 44, '#d9913f');
      circle(0, 0, 37, '#ffd45e');
      for (const [px, py] of [[-14, -16], [14, -12], [0, 14], [-22, 10], [22, 16], [2, -30]]) circle(px, py, 8.5, '#c42a1b');
      break;
    case 'cone':
      c.fillStyle = '#d99a4e';
      c.beginPath();
      c.moveTo(-22, 2);
      c.lineTo(22, 2);
      c.lineTo(0, 48);
      c.fill();
      circle(-13, -6, 19, '#fff');
      circle(13, -6, 19, a);
      circle(0, -26, 19, '#fffaf0');
      break;
    case 'egg':
      for (const px of [-20, 20]) {
        c.fillStyle = '#fff8ea';
        c.beginPath();
        c.ellipse(px, 0, 19, 26, 0, 0, 7);
        c.fill();
      }
      break;
    case 'swirl':
      for (const [px, py, pr] of [[0, 4, 30], [-26, -18, 13], [27, -16, 13]]) {
        circle(px, py, pr, a);
        circle(px, py, pr * 0.42, b);
      }
      break;
  }
  c.restore();
}

/**
 * Label atlas for one product. The bottom 90% is label art; the top strip holds
 * two flat swatches (left: cap colour, right: body colour) for untextured parts.
 */
export function productTexture(p: Product): THREE.CanvasTexture {
  const S = quality.tier === 'low' ? 192 : 256;
  return canvasTex(S, S, (c, W, H) => {
    c.scale(W / 256, H / 256);
    const T = 26;
    const L = 256 - T;
    const natural = p.dept === 'produce' || p.shape === 'baguette' || p.shape === 'cake';
    const r = rng(hash(p.id));
    c.fillStyle = p.c3;
    c.fillRect(0, 0, 128, T);
    c.fillStyle = p.shape === 'loaf' ? p.c2 : p.c1;
    c.fillRect(128, 0, 128, T);
    c.save();
    c.beginPath();
    c.rect(0, T, 256, L);
    c.clip();
    c.fillStyle = p.c1;
    c.fillRect(0, T, 256, L);
    if (natural) {
      for (let i = 0; i < 240; i++) {
        c.fillStyle = p.c2;
        c.globalAlpha = 0.1 + r() * 0.3;
        c.beginPath();
        c.ellipse(r() * 256, T + r() * L, 2 + r() * 9, 2 + r() * 16, 0, 0, 7);
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
      return;
    }
    // background motif
    c.fillStyle = p.c2;
    const v = hash(p.id) % 4;
    c.beginPath();
    if (v === 0) {
      c.moveTo(0, 190);
      c.bezierCurveTo(80, 150, 150, 240, 256, 172);
      c.lineTo(256, 256);
      c.lineTo(0, 256);
    } else if (v === 1) {
      c.arc(128, 262, 120, 0, 7);
    } else if (v === 2) {
      c.moveTo(0, 212);
      c.lineTo(256, 150);
      c.lineTo(256, 256);
      c.lineTo(0, 256);
    } else {
      c.rect(0, 178, 256, 78);
    }
    c.fill();
    if (p.icon === 'sun' || p.icon === 'star' || p.shape === 'pack') {
      c.save();
      c.translate(128, 170);
      c.globalAlpha = 0.16;
      c.fillStyle = '#fff';
      for (let i = 0; i < 12; i++) {
        c.rotate(Math.PI / 6);
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(-22, -240);
        c.lineTo(22, -240);
        c.fill();
      }
      c.restore();
    }
    // brand banner
    const wide = p.shape === 'can' || p.shape === 'jar' || p.shape === 'bottle' || p.shape === 'tub' || p.shape === 'jug';
    const cols = wide ? [64, 192] : [128];
    const half = wide ? 58 : 116;
    for (const cx of cols) {
      const banner = lum(p.c2) === lum(p.c1) ? p.c3 : p.c2;
      c.fillStyle = banner;
      rr(c, cx - half * 0.86, T + 12, half * 1.72, 30, 15);
      c.fill();
      c.fillStyle = ink(banner);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      fit(c, p.brand.toUpperCase(), half * 1.5, 20, 700);
      c.fillText(p.brand.toUpperCase(), cx, T + 28);
      const words = p.name.split(' ');
      const mid = Math.ceil(words.length / 2);
      const lines = words.length > 1 ? [words.slice(0, mid).join(' '), words.slice(mid).join(' ')] : [p.name];
      c.fillStyle = ink(p.c1);
      lines.forEach((ln, i) => {
        fit(c, ln, half * 1.8, wide ? 30 : 44);
        c.fillText(ln, cx, T + (wide ? 58 : 66) + i * (wide ? 24 : 36));
      });
      const iconFill = lum(p.c2) > 0.75 && v !== 2 ? p.c1 : p.c3 === '#ffffff' ? '#ffffff' : p.c3;
      drawIcon(c, p.icon, cx, 194, wide ? 32 : 46, iconFill === p.c2 ? p.c1 : iconFill, p.c2);
      c.fillStyle = 'rgba(0,0,0,.55)';
      c.font = `700 ${wide ? 9 : 12}px ${MONO}`;
      c.fillText(p.size, cx, 246);
    }
    // print sheen
    const g = c.createLinearGradient(0, 0, 256, 0);
    g.addColorStop(0, 'rgba(255,255,255,.12)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(0,0,0,.1)');
    c.fillStyle = g;
    c.fillRect(0, T, 256, L);
    c.restore();
  });
}

/* ---------- surfaces ---------- */

export const floorTex = () =>
  canvasTex(1024, 1024, (c, W) => {
    const r = rng(3);
    const n = 4;
    const s = W / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 226 + r() * 8 - ((i + j) % 2) * 9;
        c.fillStyle = `rgb(${v},${v - 5},${v - 15})`;
        c.fillRect(i * s, j * s, s, s);
      }
    for (let i = 0; i < 5200; i++) {
      c.fillStyle = r() > 0.5 ? `rgba(120,96,66,${r() * 0.16})` : `rgba(255,255,255,${r() * 0.35})`;
      c.fillRect(r() * W, r() * W, 1 + r() * 3, 1 + r() * 3);
    }
    c.strokeStyle = 'rgba(120,108,90,.42)';
    c.lineWidth = 3;
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(i * s, 0);
      c.lineTo(i * s, W);
      c.moveTo(0, i * s);
      c.lineTo(W, i * s);
      c.stroke();
    }
  }, true);

export const woodTex = (base = '#b98149', seed = 5) =>
  canvasTex(512, 512, (c, W) => {
    const r = rng(seed);
    c.fillStyle = base;
    c.fillRect(0, 0, W, W);
    for (let p = 0; p < 4; p++) {
      const y = (p * W) / 4;
      c.fillStyle = `rgba(${r() > 0.5 ? '255,220,170' : '60,30,10'},${0.05 + r() * 0.1})`;
      c.fillRect(0, y, W, W / 4);
      for (let i = 0; i < 26; i++) {
        c.strokeStyle = `rgba(70,38,14,${0.05 + r() * 0.16})`;
        c.lineWidth = 0.6 + r() * 1.6;
        const yy = y + r() * (W / 4);
        c.beginPath();
        c.moveTo(0, yy);
        c.bezierCurveTo(W * 0.3, yy + r() * 10 - 5, W * 0.7, yy + r() * 10 - 5, W, yy);
        c.stroke();
      }
      c.fillStyle = 'rgba(45,22,6,.5)';
      c.fillRect(0, y, W, 2.5);
      c.fillRect(r() * W, y, 2.5, W / 4);
    }
  }, true);

export const asphaltTex = () =>
  canvasTex(1024, 1024, (c, W) => {
    const r = rng(9);
    c.fillStyle = '#5f6266';
    c.fillRect(0, 0, W, W);
    for (let i = 0; i < 26; i++) {
      const x = r() * W;
      const y = r() * W;
      const R = 60 + r() * 160;
      const g = c.createRadialGradient(x, y, 0, x, y, R);
      const d = r() > 0.5 ? '30,30,34' : '140,140,140';
      g.addColorStop(0, `rgba(${d},.16)`);
      g.addColorStop(1, `rgba(${d},0)`);
      c.fillStyle = g;
      c.fillRect(x - R, y - R, R * 2, R * 2);
    }
    for (let i = 0; i < 26000; i++) {
      const v = 60 + r() * 120;
      c.fillStyle = `rgba(${v},${v},${v},.4)`;
      c.fillRect(r() * W, r() * W, 1 + r() * 2, 1 + r() * 2);
    }
    c.strokeStyle = 'rgba(28,28,32,.55)';
    for (let i = 0; i < 6; i++) {
      c.lineWidth = 1 + r() * 2.4;
      let x = r() * W;
      let y = r() * W;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 14; k++) c.lineTo((x += r() * 60 - 24), (y += r() * 60 - 24));
      c.stroke();
    }
  }, true);

export const grassTex = () =>
  canvasTex(512, 512, (c, W) => {
    const r = rng(12);
    c.fillStyle = '#6da544';
    c.fillRect(0, 0, W, W);
    for (let i = 0; i < 9000; i++) {
      c.fillStyle = `hsla(${84 + r() * 28},${40 + r() * 25}%,${28 + r() * 28}%,.5)`;
      c.fillRect(r() * W, r() * W, 1.5, 3 + r() * 6);
    }
  }, true);

export const concreteTex = () =>
  canvasTex(512, 512, (c, W) => {
    const r = rng(15);
    c.fillStyle = '#cfcac0';
    c.fillRect(0, 0, W, W);
    for (let i = 0; i < 9000; i++) {
      const v = 150 + r() * 95;
      c.fillStyle = `rgba(${v},${v - 4},${v - 12},.35)`;
      c.fillRect(r() * W, r() * W, 2, 2);
    }
    c.strokeStyle = 'rgba(110,104,94,.7)';
    c.lineWidth = 4;
    c.strokeRect(0, 0, W, W);
  }, true);

export const brickTex = () =>
  canvasTex(512, 512, (c, W) => {
    const r = rng(17);
    c.fillStyle = '#d9cbb8';
    c.fillRect(0, 0, W, W);
    for (let j = 0; j < 16; j++)
      for (let i = -1; i < 8; i++) {
        c.fillStyle = `hsl(${14 + r() * 8},${38 + r() * 12}%,${44 + r() * 12}%)`;
        c.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28);
      }
  }, true);

export const beltTex = () =>
  canvasTex(256, 256, (c, W) => {
    c.fillStyle = '#26282c';
    c.fillRect(0, 0, W, W);
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? '#2d3035' : '#212327';
      c.fillRect(0, i * 16, W, 16);
    }
    c.fillStyle = '#ffcf3f';
    for (let i = -1; i < 9; i++) {
      c.beginPath();
      c.moveTo(i * 32, 0);
      c.lineTo(i * 32 + 16, 0);
      c.lineTo(i * 32 + 24, 10);
      c.lineTo(i * 32 + 8, 10);
      c.fill();
    }
  }, true);

/** wire basket: alpha cut-out grid */
export const wireTex = () =>
  canvasTex(256, 256, (c, W) => {
    c.clearRect(0, 0, W, W);
    c.strokeStyle = '#dfe5ea';
    c.lineWidth = 11;
    for (let i = 0; i <= 8; i++) {
      c.beginPath();
      c.moveTo((i * W) / 8, 0);
      c.lineTo((i * W) / 8, W);
      c.stroke();
    }
    c.lineWidth = 13;
    for (let i = 0; i <= 4; i++) {
      c.beginPath();
      c.moveTo(0, (i * W) / 4);
      c.lineTo(W, (i * W) / 4);
      c.stroke();
    }
  }, true);

/** shelf price rail, one repeat = 0.8 m */
export const railTex = () =>
  canvasTex(512, 64, (c, W, H) => {
    c.fillStyle = '#f5f1e6';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#d6402b';
    c.fillRect(0, 0, W, 7);
    const prices = ['2.99', '4.49', '1.89', '3.29'];
    prices.forEach((p, i) => {
      c.fillStyle = i === 1 ? '#ffd23f' : '#ffffff';
      rr(c, i * 128 + 18, 13, 92, 44, 5);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,.22)';
      c.lineWidth = 2;
      c.stroke();
      c.fillStyle = '#1b1b1b';
      c.font = `800 27px ${DISPLAY}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(p, i * 128 + 64, 30);
      for (let b = 0; b < 16; b++) c.fillRect(i * 128 + 32 + b * 4, 45, b % 3 ? 1.5 : 2.6, 8);
    });
  }, true);

export function aisleSign(num: string, title: string, lines: string[], color: string) {
  return canvasTex(1024, 512, (c, W, H) => {
    c.fillStyle = '#fffaf0';
    rr(c, 0, 0, W, H, 40);
    c.fill();
    c.fillStyle = color;
    rr(c, 0, 0, 300, H, 40);
    c.fill();
    c.fillRect(200, 0, 100, H);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 52px ${DISPLAY}`;
    c.fillText('AISLE', 150, 92);
    c.font = `800 260px ${DISPLAY}`;
    c.fillText(num, 150, 290);
    c.textAlign = 'left';
    c.fillStyle = color;
    const words = title.split(' & ');
    if (words.length > 1 && title.length > 12) {
      const s = Math.min(fit(c, `${words[0]} &`, 660, 104), fit(c, words[1], 660, 104));
      c.font = `800 ${s}px ${DISPLAY}`;
      c.fillText(`${words[0]} &`, 336, 88);
      c.fillText(words[1], 336, 88 + s);
    } else {
      fit(c, title, 660, 150);
      c.fillText(title, 336, 140);
    }
    c.fillStyle = '#3a342c';
    lines.forEach((l, i) => {
      fit(c, l, 660, 58, 600);
      c.fillText(l, 336, 300 + i * 68);
    });
  });
}

export function bannerSign(text: string, bg: string, fg = '#ffffff', w = 1024, h = 192, sub?: string) {
  return canvasTex(w, h, (c, W, H) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.22)';
    c.fillRect(0, H - 12, W, 12);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    fit(c, text, W * 0.9, H * (sub ? 0.5 : 0.66));
    c.fillText(text, W / 2, H * (sub ? 0.38 : 0.52));
    if (sub) {
      fit(c, sub, W * 0.86, H * 0.24, 600);
      c.fillText(sub, W / 2, H * 0.76);
    }
  });
}
export const deptBanner = (d: Dept, w = 1536) => bannerSign(DEPTS[d.id].name, d.color, '#fff', w, 192);

export const skyTex = () =>
  canvasTex(2048, 1024, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2f7fd6');
    g.addColorStop(0.3, '#6db4ee');
    g.addColorStop(0.49, '#d8eefb');
    g.addColorStop(0.5, '#f6f1df');
    g.addColorStop(1, '#a9c48b');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    const r = rng(21);
    const puff = (x: number, y: number, s: number) => {
      for (let i = 0; i < 16; i++) {
        const px = x + (r() - 0.5) * s * 3.4;
        const py = y - r() * s * 0.6;
        const R = s * (0.35 + r() * 0.5);
        const q = c.createRadialGradient(px, py - R * 0.2, R * 0.1, px, py, R);
        q.addColorStop(0, 'rgba(255,255,255,.85)');
        q.addColorStop(0.6, 'rgba(250,250,255,.45)');
        q.addColorStop(1, 'rgba(235,242,255,0)');
        c.fillStyle = q;
        c.fillRect(px - R, py - R, R * 2, R * 2);
      }
    };
    for (let i = 0; i < 20; i++) puff(r() * W, H * (0.2 + r() * 0.22), 26 + r() * 48);
    // distant tree line and town
    for (let i = 0; i < 90; i++) {
      c.fillStyle = `hsl(${205 + r() * 20},${18 + r() * 14}%,${66 + r() * 10}%)`;
      const w = 14 + r() * 44;
      const h = 8 + r() * 34;
      c.fillRect(r() * W, H * 0.505 - h, w, h);
    }
    for (let i = 0; i < 420; i++) {
      c.fillStyle = `hsl(${100 + r() * 26},${28 + r() * 16}%,${34 + r() * 16}%)`;
      c.beginPath();
      c.ellipse(r() * W, H * 0.508, 9 + r() * 14, 8 + r() * 15, 0, 0, 7);
      c.fill();
    }
  });

export const glowTex = () =>
  canvasTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,.4)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });

export const shadowTex = () =>
  canvasTex(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,.55)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
  });

/** soft vertical gradient for waypoint beams */
export const beamTex = () =>
  canvasTex(4, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,.85)');
    c.fillStyle = g;
    c.fillRect(0, 0, 4, 128);
  });

export const bayTex = (label: string, color: string) =>
  canvasTex(1024, 768, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    c.fillStyle = `${color}55`;
    rr(c, 14, 14, W - 28, H - 28, 60);
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 24;
    c.setLineDash([84, 44]);
    c.stroke();
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    fit(c, label, W * 0.82, 150);
    c.fillText(label, W / 2, H / 2);
  });
