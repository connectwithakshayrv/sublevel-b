// Procedural jumpscare face. Drawn fresh each flash (so every flash glitches differently).
import { rng } from './textures.js';

export function drawJumpscareFace(canvas, intensity = 1) {
  const w = canvas.width, h = canvas.height;
  const ctx = canvas.getContext('2d');
  const rand = rng((Math.floor(performance.now()) & 0xffffff) + 7);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.translate(w / 2 + (rand() - 0.5) * w * 0.045, h / 2 + 36 + (rand() - 0.5) * h * 0.04);
  const s = Math.min(w, h) / 1000 * 0.84;
  ctx.scale(s, s);

  // hunched shoulders in the dark
  const body = ctx.createRadialGradient(0, 520, 40, 0, 540, 640);
  body.addColorStop(0, 'rgba(92,94,86,0.85)'); body.addColorStop(0.5, 'rgba(36,38,34,0.65)'); body.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(0, 580, 560, 360, 0, 0, 7); ctx.fill();

  // gaunt elongated skull
  const headGrad = ctx.createRadialGradient(-90, -190, 30, 0, -40, 440);
  headGrad.addColorStop(0, '#cfc9b6'); headGrad.addColorStop(0.32, '#9d998a');
  headGrad.addColorStop(0.66, '#53544b'); headGrad.addColorStop(0.92, '#121312'); headGrad.addColorStop(1, '#000');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.moveTo(0, -420);
  ctx.bezierCurveTo(235, -410, 310, -220, 282, -20);
  ctx.bezierCurveTo(260, 140, 185, 300, 92, 392);
  ctx.bezierCurveTo(42, 442, -42, 442, -92, 392);
  ctx.bezierCurveTo(-185, 300, -260, 140, -282, -20);
  ctx.bezierCurveTo(-310, -220, -235, -410, 0, -420);
  ctx.closePath(); ctx.fill();

  // temple & cheek hollows
  for (const sx of [-1, 1]) {
    let cg = ctx.createRadialGradient(sx * 190, 110, 8, sx * 190, 110, 160);
    cg.addColorStop(0, 'rgba(5,6,6,0.88)'); cg.addColorStop(1, 'rgba(5,6,6,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(sx * 190, 110, 125, 185, sx * 0.3, 0, 7); ctx.fill();
    cg = ctx.createRadialGradient(sx * 205, -170, 6, sx * 205, -170, 110);
    cg.addColorStop(0, 'rgba(5,6,6,0.7)'); cg.addColorStop(1, 'rgba(5,6,6,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.ellipse(sx * 205, -170, 90, 110, 0, 0, 7); ctx.fill();
  }
  // brow ridge shadow
  const bg = ctx.createLinearGradient(0, -255, 0, -55);
  bg.addColorStop(0, 'rgba(0,0,0,0)'); bg.addColorStop(0.55, 'rgba(0,0,0,0.62)'); bg.addColorStop(1, 'rgba(0,0,0,0.1)');
  ctx.fillStyle = bg; ctx.fillRect(-292, -260, 584, 210);
  // forehead creases
  ctx.strokeStyle = 'rgba(15,16,14,0.5)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(-150 + i * 14, -320 + i * 26); ctx.quadraticCurveTo(0, -352 + i * 26, 150 - i * 14, -320 + i * 26); ctx.stroke();
  }

  // hollow sockets
  for (const sx of [-1, 1]) {
    const ex = sx * 118, ey = -128;
    const eg = ctx.createRadialGradient(ex, ey + 6, 6, ex, ey, 112);
    eg.addColorStop(0, '#000'); eg.addColorStop(0.7, '#010101'); eg.addColorStop(1, 'rgba(3,3,3,0)');
    ctx.fillStyle = eg; ctx.beginPath(); ctx.ellipse(ex, ey, 102, 86, sx * -0.24, 0, 7); ctx.fill();
    // sagging lower lid
    ctx.strokeStyle = 'rgba(18,18,16,0.75)'; ctx.lineWidth = 7;
    ctx.beginPath(); ctx.ellipse(ex, ey + 34, 88, 62, sx * -0.2, 0.25, Math.PI - 0.25); ctx.stroke();
    // pinpoint pupils
    const px = ex - sx * 14 + (rand() - 0.5) * 8, py = ey + 8 + (rand() - 0.5) * 8;
    const pg = ctx.createRadialGradient(px, py, 0, px, py, 30);
    pg.addColorStop(0, 'rgba(255,255,255,1)'); pg.addColorStop(0.22, 'rgba(235,242,255,0.92)');
    pg.addColorStop(0.5, 'rgba(150,180,255,0.35)'); pg.addColorStop(1, 'rgba(80,110,255,0)');
    ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px, py, 6, 0, 7); ctx.fill();
  }

  // nose cavity (skull-like)
  ctx.fillStyle = 'rgba(2,2,2,0.92)';
  ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(-34, 86); ctx.quadraticCurveTo(-14, 96, 0, 70); ctx.quadraticCurveTo(14, 96, 34, 86); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-27, 78, 15, 22, 0.3, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(27, 78, 15, 22, -0.3, 0, 7); ctx.fill();

  // gaping mouth with wet dark-red throat
  const mouthY = 252;
  const mg = ctx.createRadialGradient(0, mouthY - 10, 8, 0, mouthY, 190);
  mg.addColorStop(0, '#1c0202'); mg.addColorStop(0.45, '#0a0000'); mg.addColorStop(0.85, '#000'); mg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.ellipse(0, mouthY, 138, 172, 0, 0, 7); ctx.fill();
  // stretched lips
  ctx.strokeStyle = 'rgba(28,8,8,0.9)'; ctx.lineWidth = 12;
  ctx.beginPath(); ctx.ellipse(0, mouthY, 132, 166, 0, 0, 7); ctx.stroke();
  // upper teeth row
  for (let i = -4; i <= 4; i++) {
    const tx = i * 30 + (rand() - 0.5) * 5, baseY = mouthY - 166 + Math.abs(i) * 14;
    const th = 30 + rand() * 30, tilt = (rand() - 0.5) * 10;
    const tg = ctx.createLinearGradient(0, baseY, 0, baseY + th);
    tg.addColorStop(0, '#9c9271'); tg.addColorStop(1, '#d8cfa8');
    ctx.fillStyle = tg;
    ctx.beginPath(); ctx.moveTo(tx - 12 + tilt, baseY); ctx.lineTo(tx + 12 + tilt, baseY); ctx.lineTo(tx + (rand() - 0.5) * 6, baseY + th); ctx.closePath(); ctx.fill();
  }
  // lower teeth row (broken, uneven)
  for (let i = -3; i <= 3; i++) {
    const tx = i * 32 + 8 + (rand() - 0.5) * 8, baseY = mouthY + 172 - Math.abs(i) * 16;
    const th = 22 + rand() * 34;
    ctx.fillStyle = '#b8ae88';
    ctx.beginPath(); ctx.moveTo(tx - 12, baseY); ctx.lineTo(tx + 12, baseY); ctx.lineTo(tx + (rand() - 0.5) * 8, baseY - th); ctx.closePath(); ctx.fill();
  }
  // deep mouth-corner cracks
  ctx.strokeStyle = 'rgba(30,6,6,0.85)'; ctx.lineWidth = 6;
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * 128, mouthY + 20); ctx.quadraticCurveTo(sx * 170, mouthY + 60, sx * 190, mouthY + 130); ctx.stroke();
  }
  // blood running from mouth & eyes
  for (const [bx, by, len, wd] of [[-70, mouthY + 150, 190, 10], [55, mouthY + 155, 150, 8], [-118, -50, 150, 5], [112, -46, 170, 5]]) {
    const grd = ctx.createLinearGradient(0, by, 0, by + len);
    grd.addColorStop(0, 'rgba(96,6,6,0.95)'); grd.addColorStop(1, 'rgba(40,2,2,0)');
    ctx.fillStyle = grd; ctx.fillRect(bx, by, wd, len);
  }

  // veins across the skin (kept to outer face so features stay readable)
  ctx.strokeStyle = 'rgba(28,36,42,0.55)'; ctx.lineWidth = 2.6;
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    let x = side * (215 + rand() * 55), y = -300 + rand() * 560;
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x -= side * (6 + rand() * 16); y += (rand() - 0.35) * 34; ctx.lineTo(x, y); }
    ctx.stroke();
  }

  // stringy hair — mostly framing the face (sides and crown)
  ctx.strokeStyle = 'rgba(1,1,1,0.92)';
  for (let i = 0; i < 46; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (150 + rand() * 150), top = -440 - rand() * 40, len = 240 + rand() * 480;
    ctx.lineWidth = 2 + rand() * 3.5;
    ctx.beginPath(); ctx.moveTo(x, top);
    ctx.quadraticCurveTo(x + side * (rand() * 60), top + len * 0.5, x + side * (rand() * 30 - 10), top + len);
    ctx.stroke();
  }
  for (let i = 0; i < 16; i++) {
    const x = (rand() - 0.5) * 300, top = -450 - rand() * 30, len = 70 + rand() * 110;
    ctx.lineWidth = 2 + rand() * 2.5;
    ctx.beginPath(); ctx.moveTo(x, top); ctx.quadraticCurveTo(x + (rand() - 0.5) * 30, top + len * 0.5, x + (rand() - 0.5) * 44, top + len); ctx.stroke();
  }
  ctx.restore();

  // dark vignette (center kept clear)
  const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.26, w / 2, h / 2, Math.max(w, h) * 0.68);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.62, 'rgba(0,0,0,0.45)'); vg.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);

  // static noise
  ctx.globalAlpha = 0.14 * intensity;
  for (let i = 0; i < 8500; i++) {
    const g = Math.floor(rand() * 255);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(rand() * w, rand() * h, 2, 2);
  }
  ctx.globalAlpha = 1;
  // fine scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
  // glitch tears (copy strips of the finished image and offset them)
  const snap = ctx.getImageData(0, 0, w, h);
  const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; tmp.getContext('2d').putImageData(snap, 0, 0);
  for (let i = 0; i < 6; i++) {
    const gy = rand() * h, gh = 5 + rand() * 22, off = (rand() - 0.5) * 150;
    ctx.drawImage(tmp, 0, gy, w, gh, off, gy, w, gh);
  }
  // chromatic channel shift on a couple of strips
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.25 * intensity;
  for (let i = 0; i < 3; i++) {
    const gy = rand() * h, gh = 8 + rand() * 30, off = (rand() - 0.5) * 90;
    ctx.drawImage(tmp, 0, gy, w, gh, off, gy, w, gh);
  }
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
}
