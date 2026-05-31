import * as THREE from 'three';

const PIP_LAYOUTS = {
  1: [[0.5,  0.5]],
  2: [[0.22, 0.22], [0.78, 0.78]],
  3: [[0.20, 0.20], [0.5,  0.5],  [0.80, 0.80]],
  4: [[0.22, 0.22], [0.78, 0.22], [0.22, 0.78], [0.78, 0.78]],
  5: [[0.20, 0.20], [0.80, 0.20], [0.5,  0.5],  [0.20, 0.80], [0.80, 0.80]],
  6: [[0.22, 0.18], [0.22, 0.5],  [0.22, 0.82], [0.78, 0.18], [0.78, 0.5],  [0.78, 0.82]],
};

function wobblyCircle(ctx, cx, cy, r, jitter = 0.06) {
  const steps = 16;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const jr = r * (1 + (Math.random() - 0.5) * 2 * jitter);
    const x = cx + Math.cos(a) * jr;
    const y = cy + Math.sin(a) * jr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function wobblyRect(ctx, x, y, w, h, jitter = 4) {
  const j = () => (Math.random() - 0.5) * jitter * 2;
  ctx.beginPath();
  ctx.moveTo(x + j(), y + j());
  ctx.lineTo(x + w + j(), y + j());
  ctx.lineTo(x + w + j(), y + h + j());
  ctx.lineTo(x + j(), y + h + j());
  ctx.closePath();
}

// Transparent pip-only texture for decals placed on a die body face.
// Plain solid black circles with a soft anti-aliased edge — classic look.
export function makeDieFaceTexture(pips) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');

  const positions = PIP_LAYOUTS[pips] || [];
  const r = size * 0.12;

  for (const [px, py] of positions) {
    const cx = px * size;
    const cy = py * size;

    // Very subtle soft shadow under the pip for tiny depth
    const shadow = ctx.createRadialGradient(cx, cy + r * 0.15, r * 0.6, cx, cy + r * 0.15, r * 1.15);
    shadow.addColorStop(0, 'rgba(0, 0, 0, 0.18)');
    shadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(cx, cy + r * 0.15, r * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Solid black pip
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

// X-position of the bonus line in world units (table width 80, so this is
// 18/40 = 45% from centre, i.e. ~22% from the right edge).
export const BONUS_LINE_X = 18;

// Draw text that looks woven into the felt — paint white with a dark outline
// then sprinkle felt-coloured fibres only over the text shape via source-atop,
// so the text appears made of fabric instead of stuck on top.
function drawWovenText(ctx, text, x, y, font, opacity = 0.92) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Dark outline first for legibility against green
  ctx.strokeStyle = 'rgba(0, 22, 12, 0.6)';
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);

  // White fill
  ctx.fillStyle = `rgba(245, 240, 230, ${opacity})`;
  ctx.fillText(text, x, y);

  // Sprinkle felt fibres only onto already-painted pixels
  ctx.globalCompositeOperation = 'source-atop';

  const metrics = ctx.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent ?? parseInt(font, 10) * 0.8;
  const descent = metrics.actualBoundingBoxDescent ?? parseInt(font, 10) * 0.2;
  const bx = x - metrics.width / 2 - 6;
  const by = y - ascent - 4;
  const bw = metrics.width + 12;
  const bh = ascent + descent + 8;

  // Dark green specks ("woven fibres" between the white pile)
  for (let i = 0; i < 1200; i++) {
    const sx = bx + Math.random() * bw;
    const sy = by + Math.random() * bh;
    ctx.fillStyle = `rgba(40, 90, 55, ${0.22 + Math.random() * 0.2})`;
    ctx.fillRect(sx, sy, 1.1, 1.1);
  }
  // Slightly darker shadow fibres
  for (let i = 0; i < 300; i++) {
    const sx = bx + Math.random() * bw;
    const sy = by + Math.random() * bh;
    ctx.fillStyle = `rgba(20, 50, 30, ${0.3 + Math.random() * 0.2})`;
    ctx.fillRect(sx, sy, 1, 1);
  }
  // Tiny brighter highlights (pile catching light)
  for (let i = 0; i < 250; i++) {
    const sx = bx + Math.random() * bw;
    const sy = by + Math.random() * bh;
    ctx.fillStyle = 'rgba(255, 255, 245, 0.45)';
    ctx.fillRect(sx, sy, 1, 1);
  }
  ctx.restore();
}

export function makeTableTexture(aspect = 80 / 44) {
  const h = 1152;
  const w = Math.round(h * aspect);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // --- Base green felt with vignette ---
  const grad = ctx.createRadialGradient(w / 2, h / 2, h * 0.1, w / 2, h / 2, Math.max(w, h) * 0.65);
  grad.addColorStop(0, '#2f7547');
  grad.addColorStop(0.7, '#1c4c2a');
  grad.addColorStop(1, '#0d2814');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // --- Woven carpet weave: alternating fine horizontal & vertical micro-strokes ---
  // Subtle directional pattern that reads as fabric weave when you look closely.
  ctx.save();
  ctx.globalAlpha = 0.18;
  for (let y = 0; y < h; y += 3) {
    ctx.strokeStyle = y % 6 === 0 ? '#1a4a28' : '#3a8458';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    // Slight wobble so it doesn't look like a striped curtain
    for (let x = 0; x <= w; x += 12) {
      ctx.lineTo(x, y + (Math.random() - 0.5) * 1.2);
    }
    ctx.stroke();
  }
  for (let x = 0; x < w; x += 4) {
    ctx.strokeStyle = x % 8 === 0 ? 'rgba(20,50,30,0.5)' : 'rgba(70,140,90,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    for (let y = 0; y <= h; y += 14) {
      ctx.lineTo(x + (Math.random() - 0.5) * 1.2, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // --- Fine fiber speckles for that carpet pile look ---
  for (let i = 0; i < 50000; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const shade = Math.random() * 50 - 25;
    const c = 60 + shade;
    ctx.fillStyle = `rgba(${c - 30}, ${c + 25}, ${c - 10}, 0.22)`;
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // A few tiny lighter fluff fibers
  for (let i = 0; i < 2500; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    ctx.fillStyle = 'rgba(150, 210, 160, 0.18)';
    ctx.fillRect(x, y, 1, 1);
  }

  // Sketchy darker streaks (wear/imprint look)
  ctx.strokeStyle = 'rgba(8, 30, 16, 0.18)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 120; i++) {
    ctx.beginPath();
    const x = Math.random() * w;
    const y = Math.random() * h;
    const len = 25 + Math.random() * 70;
    const a = Math.random() * Math.PI * 2;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }

  // --- × 2 bonus line: single white woven line + woven white labels ---
  const lineX = w * 0.725;

  // Single white line — broken into many short segments so it looks woven
  // into the felt fibers (slight per-segment opacity + tiny X wobble).
  ctx.save();
  const segH = 6;
  for (let y = 80; y < h - 80; y += segH) {
    const a = 0.55 + Math.random() * 0.35;
    ctx.strokeStyle = `rgba(245, 240, 230, ${a})`;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lineX + (Math.random() - 0.5) * 1.2, y);
    ctx.lineTo(lineX + (Math.random() - 0.5) * 1.2, y + segH);
    ctx.stroke();
  }
  ctx.restore();

  // "× 2" label — drawn in white, then overlaid with felt-fiber speckle so it
  // looks woven into the carpet rather than painted on top.
  drawWovenText(ctx, '× 2', lineX + 110, h / 2, 'bold 120px "Georgia", serif');
  drawWovenText(ctx, 'BONUS', lineX + 110, h / 2 - 95, 'bold 30px "Georgia", serif', 0.7);
  drawWovenText(ctx, 'ZONE',  lineX + 110, h / 2 + 95, 'bold 30px "Georgia", serif', 0.7);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

