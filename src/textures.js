import * as THREE from 'three';

// Deterministic PRNG so the facility looks the same every run.
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function noiseLayer(ctx, w, h, rand, count, minA, maxA, light = false, minR = 1, maxR = 26) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w, y = rand() * h;
    const r = minR + rand() * (maxR - minR);
    const a = minA + rand() * (maxA - minA);
    const g = light ? 200 + Math.floor(rand() * 55) : Math.floor(rand() * 70);
    ctx.fillStyle = `rgba(${g},${g + (light ? 4 : 8)},${g + (light ? 0 : 6)},${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * (0.5 + rand()), r * (0.5 + rand()), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

function cracks(ctx, w, h, rand, n, alpha = 0.55) {
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = rand() * w, y = rand() * h;
    let ang = rand() * Math.PI * 2;
    ctx.strokeStyle = `rgba(8,9,10,${alpha})`;
    ctx.lineWidth = 0.6 + rand() * 1.8;
    ctx.beginPath(); ctx.moveTo(x, y);
    const segs = 4 + Math.floor(rand() * 10);
    for (let s = 0; s < segs; s++) {
      ang += (rand() - 0.5) * 1.4;
      const len = 6 + rand() * 26;
      x += Math.cos(ang) * len; y += Math.sin(ang) * len;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
}

function grime(ctx, w, h, rand, n = 18) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w, top = rand() * h * 0.35;
    const len = 30 + rand() * h * 0.65;
    const wd = 2 + rand() * 14;
    const grd = ctx.createLinearGradient(0, top, 0, top + len);
    grd.addColorStop(0, `rgba(12,14,10,${0.18 + rand() * 0.3})`);
    grd.addColorStop(1, 'rgba(12,14,10,0)');
    ctx.fillStyle = grd;
    ctx.fillRect(x, top, wd, len);
  }
}

function canvasTex(canvas, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeWallTextures() {
  const rand = rng(1337);
  const size = 512;
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  // sickly green-grey concrete base
  const base = ctx.createLinearGradient(0, 0, size, size);
  base.addColorStop(0, '#5d6258'); base.addColorStop(0.5, '#4c5149'); base.addColorStop(1, '#3f443d');
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  noiseLayer(ctx, size, size, rand, 900, 0.02, 0.09, false, 2, 30);
  noiseLayer(ctx, size, size, rand, 420, 0.02, 0.07, true, 1, 14);
  // panel seams
  ctx.strokeStyle = 'rgba(10,12,10,0.65)'; ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  ctx.beginPath(); ctx.moveTo(0, size / 2); ctx.lineTo(size, size / 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(160,165,150,0.12)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(0, size / 2 + 3); ctx.lineTo(size, size / 2 + 3); ctx.stroke();
  // bolts
  for (const [bx, by] of [[16, 16], [size - 16, 16], [16, size - 16], [size - 16, size - 16], [16, size / 2 + 16], [size - 16, size / 2 + 16]]) {
    ctx.fillStyle = 'rgba(15,17,15,0.8)'; ctx.beginPath(); ctx.arc(bx, by, 4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(140,140,120,0.25)'; ctx.beginPath(); ctx.arc(bx - 1, by - 1, 2, 0, 7); ctx.fill();
  }
  grime(ctx, size, size, rand, 22);
  cracks(ctx, size, size, rand, 7, 0.5);
  // damp blotches
  for (let i = 0; i < 10; i++) {
    const x = rand() * size, y = size - rand() * size * 0.5;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, 40 + rand() * 70);
    grd.addColorStop(0, 'rgba(20,26,18,0.25)'); grd.addColorStop(1, 'rgba(20,26,18,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, size, size);
  }
  const map = canvasTex(c, 1, true);
  return { map };
}

export function makeFloorTextures() {
  const rand = rng(4242);
  const size = 512;
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  ctx.fillStyle = '#2b2e2c'; ctx.fillRect(0, 0, size, size);
  noiseLayer(ctx, size, size, rand, 1000, 0.03, 0.1, false, 1, 18);
  noiseLayer(ctx, size, size, rand, 300, 0.015, 0.05, true, 1, 8);
  // 2x2 floor tiles
  ctx.strokeStyle = 'rgba(6,8,8,0.85)'; ctx.lineWidth = 4;
  for (let i = 0; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(0, i * size / 2); ctx.lineTo(size, i * size / 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i * size / 2, 0); ctx.lineTo(i * size / 2, size); ctx.stroke();
  }
  // stains and drag marks
  for (let i = 0; i < 14; i++) {
    const x = rand() * size, y = rand() * size, r = 12 + rand() * 60;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(6,5,5,${0.25 + rand() * 0.3})`); grd.addColorStop(1, 'rgba(6,5,5,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, size, size);
  }
  // dark red drag smear
  for (let i = 0; i < 3; i++) {
    const x = rand() * size, y = rand() * size;
    ctx.strokeStyle = `rgba(58,8,8,${0.18 + rand() * 0.15})`; ctx.lineWidth = 8 + rand() * 16; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60 + rand() * 80, y + (rand() - 0.5) * 70); ctx.stroke();
  }
  cracks(ctx, size, size, rand, 5, 0.4);
  return { map: canvasTex(c, 1, true) };
}

export function makeCeilingTextures() {
  const rand = rng(777);
  const size = 256;
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  ctx.fillStyle = '#17191b'; ctx.fillRect(0, 0, size, size);
  noiseLayer(ctx, size, size, rand, 350, 0.03, 0.09, false, 1, 12);
  ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);
  return { map: canvasTex(c, 1, true) };
}

export function makeMetalTexture() {
  const rand = rng(909);
  const size = 256;
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const base = ctx.createLinearGradient(0, 0, 0, size);
  base.addColorStop(0, '#3a403f'); base.addColorStop(0.5, '#2a3030'); base.addColorStop(1, '#1e2423');
  ctx.fillStyle = base; ctx.fillRect(0, 0, size, size);
  // brushed streaks
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = `rgba(${rand() > 0.5 ? '150,160,155' : '6,8,8'},${0.03 + rand() * 0.07})`;
    ctx.fillRect(0, rand() * size, size, 1 + rand() * 2);
  }
  // rust patches
  for (let i = 0; i < 28; i++) {
    const x = rand() * size, y = rand() * size, r = 4 + rand() * 26;
    const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${90 + rand() * 40},${38 + rand() * 20},14,${0.25 + rand() * 0.3})`);
    grd.addColorStop(1, 'rgba(60,25,10,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, size, size);
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, size - 4, size - 4);
  return canvasTex(c, 1, true);
}

// Wall-writing decal: transparent canvas with painted, dripping text.
export function makeBloodText(lines, { color = '#6e0b0b', drip = true, seed = 1, font = 900 } = {}) {
  const w = 1024, h = 512;
  const c = makeCanvas(w, h), ctx = c.getContext('2d');
  const rand = rng(seed * 97 + 13);
  ctx.clearRect(0, 0, w, h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const n = lines.length;
  const fs = Math.min(170, Math.floor(360 / Math.max(1, n)) + (n === 1 ? 60 : 0));
  lines.forEach((line, i) => {
    const y = h / 2 + (i - (n - 1) / 2) * (fs * 1.08);
    ctx.font = `${font} ${fs}px "Courier New", monospace`;
    // rough hand-painted strokes: draw several offset passes
    for (let p = 0; p < 5; p++) {
      ctx.fillStyle = color;
      ctx.globalAlpha = p === 0 ? 0.92 : 0.35;
      ctx.fillText(line, w / 2 + (rand() - 0.5) * 7, y + (rand() - 0.5) * 6, w * 0.92);
    }
  });
  ctx.globalAlpha = 1;
  // splatter + drips
  for (let i = 0; i < 26; i++) {
    const x = 60 + rand() * (w - 120), y = 80 + rand() * (h - 160);
    ctx.fillStyle = color; ctx.globalAlpha = 0.35 + rand() * 0.4;
    ctx.beginPath(); ctx.ellipse(x, y, 1 + rand() * 4, 1 + rand() * 7, 0, 0, 7); ctx.fill();
  }
  if (drip) {
    for (let i = 0; i < 22; i++) {
      const x = 70 + rand() * (w - 140), y0 = 140 + rand() * (h - 280), len = 25 + rand() * 150;
      const grd = ctx.createLinearGradient(0, y0, 0, y0 + len);
      grd.addColorStop(0, color); grd.addColorStop(1, 'rgba(60,5,5,0)');
      ctx.fillStyle = grd; ctx.globalAlpha = 0.75;
      ctx.fillRect(x, y0, 2 + rand() * 4, len);
    }
  }
  ctx.globalAlpha = 1;
  // erode noise holes so it looks soaked into concrete
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.25 + rand() * 0.5})`;
    ctx.beginPath(); ctx.arc(rand() * w, rand() * h, 0.5 + rand() * 2.2, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Procedural jumpscare face rendered to a 2D canvas in the DOM.
export function drawJumpscareFace(canvas, intensity = 1) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d');
  const rand = rng(Math.floor(performance.now()) | 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2 + (rand() - 0.5) * w * 0.05, h / 2 + (rand() - 0.5) * h * 0.05);
  const s = Math.min(w, h) / 1000;
  ctx.scale(s, s);

  // neck / shoulders rising from darkness
  const body = ctx.createRadialGradient(0, 520, 60, 0, 520, 620);
  body.addColorStop(0, 'rgba(118,118,108,0.9)'); body.addColorStop(0.55, 'rgba(45,46,42,0.6)'); body.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 560, 520, 380, 0, 0, 7); ctx.fill();

  // head shape (gaunt, elongated)
  const headGrad = ctx.createRadialGradient(-70, -190, 40, 0, -60, 430);
  headGrad.addColorStop(0, '#d8d4c4'); headGrad.addColorStop(0.35, '#a9a596'); headGrad.addColorStop(0.72, '#55564d'); headGrad.addColorStop(1, '#0a0b0a');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.moveTo(0, -430);
  ctx.bezierCurveTo(240, -420, 320, -220, 290, -30);
  ctx.bezierCurveTo(268, 130, 190, 300, 90, 390);
  ctx.bezierCurveTo(40, 435, -40, 435, -90, 390);
  ctx.bezierCurveTo(-190, 300, -268, 130, -290, -30);
  ctx.bezierCurveTo(-320, -220, -240, -420, 0, -430);
  ctx.closePath(); ctx.fill();

  // hollow cheeks
  for (const sx of [-1, 1]) {
    const cg = ctx.createRadialGradient(sx * 175, 120, 10, sx * 175, 120, 150);
    cg.addColorStop(0, 'rgba(8,9,8,0.85)'); cg.addColorStop(1, 'rgba(8,9,8,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(sx * 175, 120, 120, 170, sx * 0.25, 0, 7); ctx.fill();
  }
  // brow shadow
  const bg = ctx.createLinearGradient(0, -240, 0, -60);
  bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(0.6, 'rgba(0,0,0,0.55)'); bg.addColorStop(1, 'rgba(0,0,0,0.15)');
  ctx.fillStyle = bg; ctx.fillRect(-280, -250, 560, 200);

  // eye sockets - deep black voids
  for (const sx of [-1, 1]) {
    const ex = sx * 122, ey = -125;
    const eg = ctx.createRadialGradient(ex, ey, 8, ex, ey, 115);
    eg.addColorStop(0, '#000'); eg.addColorStop(0.72, '#020202'); eg.addColorStop(1, 'rgba(4,4,4,0)');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.ellipse(ex, ey, 108, 88, sx * -0.22, 0, 7); ctx.fill();
    // tiny burning pinpoint pupil
    const px = ex - sx * 16 + (rand() - 0.5) * 6, py = ey + 6 + (rand() - 0.5) * 6;
    const pg = ctx.createRadialGradient(px, py, 0, px, py, 24);
    pg.addColorStop(0, 'rgba(255,255,255,1)'); pg.addColorStop(0.25, 'rgba(230,240,255,0.8)'); pg.addColorStop(1, 'rgba(120,150,255,0)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 24, 0, 7); ctx.fill();
  }

  // nose: two slits
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.beginPath(); ctx.ellipse(-26, 55, 20, 34, 0.25, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(26, 55, 20, 34, -0.25, 0, 7); ctx.fill();

  // gaping mouth
  const mg = ctx.createRadialGradient(0, 225, 10, 0, 235, 150);
  mg.addColorStop(0, '#000'); mg.addColorStop(0.6, '#050202'); mg.addColorStop(1, 'rgba(12,4,4,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.ellipse(0, 235, 118, 155, 0, 0, 7); ctx.fill();
  // teeth
  ctx.fillStyle = '#b9b28c';
  for (let i = -3; i <= 3; i++) {
    const tx = i * 28 + (rand() - 0.5) * 6;
    const th = 26 + rand() * 26;
    ctx.beginPath(); ctx.moveTo(tx - 11, 100 + Math.abs(i) * 6); ctx.lineTo(tx + 11, 100 + Math.abs(i) * 6); ctx.lineTo(tx + (rand() - 0.5) * 5, 100 + th); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx - 10, 358 - Math.abs(i) * 6); ctx.lineTo(tx + 10, 358 - Math.abs(i) * 6); ctx.lineTo(tx + (rand() - 0.5) * 5, 358 - th); ctx.closePath(); ctx.fill();
  }
  // wet blood around mouth
  ctx.strokeStyle = 'rgba(70,4,4,0.8)'; ctx.lineWidth = 10; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(60, 380); ctx.lineTo(72, 500); ctx.stroke();

  // veins across the skin
  ctx.strokeStyle = 'rgba(35,45,50,0.5)'; ctx.lineWidth = 2.2;
  for (let i = 0; i < 16; i++) {
    let x = (rand() - 0.5) * 460, y = -380 + rand() * 700;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rand() - 0.5) * 50; y += 14 + rand() * 26; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  // stringy hair
  ctx.strokeStyle = 'rgba(2,2,2,0.9)'; ctx.lineWidth = 3;
  for (let i = 0; i < 90; i++) {
    const x = (rand() - 0.5) * 560, top = -430 - rand() * 60, len = 160 + rand() * 420;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + (rand() - 0.5) * 90, top + len * 0.5, x + (rand() - 0.5) * 140, top + len); ctx.stroke();
  }
  ctx.restore();

  // crushed blacks + harsh contrast
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.18, w / 2, h / 2, Math.max(w, h) * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.65, 'rgba(0,0,0,0.55)'); vg.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);

  // static / scanlines / glitch tears
  ctx.globalAlpha = 0.16 * intensity;
  for (let i = 0; i < 9000; i++) {
    const g = Math.floor(rand() * 255);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
  ctx.globalAlpha = 0.35;
  for (let y = 0; y < h; y += 4) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, y, w, 1.5); }
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 7; i++) {
    const gy = rand() * h, gh = 6 + rand() * 26, off = (rand() - 0.5) * 140;
    ctx.drawImage(canvas, 0, gy, w, gh, off, gy, w, gh);
  }
  ctx.globalAlpha = 1;
}
