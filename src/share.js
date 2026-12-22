// Wave 11.5 — Survival report, challenge links and client-side sharing.
// No network, no backend, no analytics: every value comes from the real run
// state, PNG cards are drawn locally on a canvas, and native share/clipboard
// are used only when the browser provides them (with graceful fallbacks).

export const GAME_TITLE = 'SUBLEVEL B';
export const GAME_TAGLINE = 'Nine rooms. Five fuses. One thing down here with you.';
export const SHARE_CARD_W = 1200;
export const SHARE_CARD_H = 630;

const DIFFICULTY_LABELS = { normal: 'NORMAL', nightmare: 'NIGHTMARE', hardcore: 'HARDCORE' };

export function difficultyLabel(id) {
  return DIFFICULTY_LABELS[id] || String(id || 'normal').toUpperCase();
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// A public URL must be an absolute http(s) URL that is not a loopback, LAN,
// link-local or .local address — we never present localhost as a public URL.
export function isPublicUrl(url) {
  if (typeof url !== 'string') return false;
  const s = url.trim();
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    const h = new URL(s).hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!h) return false;
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return false;
    if (h === '::1' || h === '0.0.0.0' || h === '::') return false;
    if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return false;
    return true;
  } catch { return false; }
}

export function normalizePublicUrl(url) {
  if (!isPublicUrl(url)) return '';
  try {
    const u = new URL(url.trim());
    u.hash = '';
    let s = u.toString();
    // keep query strings (some static hosts use ?v=...) but drop a bare trailing slash mismatch is harmless
    return s;
  } catch { return ''; }
}

// Resolve the public base shown in share/challenge output: an explicitly
// configured canonical public URL wins; otherwise use the real deployed
// origin. Loopback/LAN/.local origins are rejected, so local development keeps
// sharing functional without ever presenting localhost as a public URL.
export function effectivePublicUrl(configured, origin) {
  const fromConfig = normalizePublicUrl(configured);
  if (fromConfig) return fromConfig;
  return normalizePublicUrl(origin);
}

export function buildChallengeUrl(publicUrl, cfg = {}) {
  const base = normalizePublicUrl(publicUrl);
  if (!base) return '';
  const u = new URL(base);
  const seed = Number(cfg.seed) >>> 0;
  u.searchParams.set('challenge', '1');
  u.searchParams.set('seed', String(seed));
  u.searchParams.set('difficulty', DIFFICULTY_LABELS[cfg.difficulty] ? cfg.difficulty : 'normal');
  if (cfg.noBatteries) u.searchParams.set('nb', '1'); else u.searchParams.delete('nb');
  if (cfg.speedrun) u.searchParams.set('sr', '1'); else u.searchParams.delete('sr');
  return u.toString();
}

// Parse a challenge link. Returns null when absent or invalid — never throws.
export function parseChallengeParams(search) {
  let p;
  try { p = new URLSearchParams(search || ''); } catch { return null; }
  if (p.get('challenge') !== '1') return null;
  const rawSeed = p.get('seed');
  if (!/^\d+$/.test(rawSeed || '')) return null;
  const seed = Number(rawSeed);
  if (!Number.isSafeInteger(seed) || seed <= 0 || seed > 0xFFFFFFFF) return null;
  const d = p.get('difficulty');
  return {
    seed: seed >>> 0,
    difficulty: DIFFICULTY_LABELS[d] ? d : 'normal',
    noBatteries: p.get('nb') === '1',
    speedrun: p.get('sr') === '1',
  };
}

export function outcomeNarrative(won, stats = {}, { twisted = false } = {}) {
  const f = Math.max(0, Math.min(5, stats.fuses | 0));
  if (won) {
    if (twisted) return `Escaped with ${f} of 5 fuses restored. It followed you out.`;
    return f >= 5
      ? 'The breaker held. The elevator doors closed behind you.'
      : `The elevator doors closed behind you with ${f} of 5 fuses restored.`;
  }
  if (f >= 5) return 'The power came back. It was faster.';
  if (f >= 3) return `So close — ${f} of 5 fuses restored before the dark caught up.`;
  if (f > 0) return `Found ${f} of 5 fuses before the dark caught up.`;
  return 'The dark keeps what it catches.';
}

// Mirrors the historical badge logic and adds the run-report detail badges.
export function computeReportBadges({ won, stats = {}, run = {}, records = {}, difficulty, isRecord = false }) {
  const b = [];
  const diff = difficulty || run.difficulty || 'normal';
  if (diff !== 'normal') b.push(difficultyLabel(diff));
  if (run.dailySeed) b.push(`DAILY #${run.seed}`);
  if (run.noBatteries) b.push('NO BATTERIES');
  if (run.speedrun) b.push('SPEEDRUN');
  if (won && stats.time <= 150) b.push('UNDER 2:30');
  if ((stats.notes | 0) >= 6) b.push('ARCHIVIST');
  if ((stats.sigils | 0) >= 2) b.push('TWO ECHOES');
  if ((stats.hides | 0) >= 3) b.push('GHOST');
  if ((stats.encounters | 0) >= 4 && won) b.push('STEADY NERVE');
  if (won && (isRecord || (records.fastest != null && stats.time <= records.fastest + 1e-6))) b.push('NEW RECORD');
  return b;
}

export function localDateStamp(d = new Date()) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function challengeDescription(ch) {
  if (!ch) return '';
  const bits = [`Daily seed #${ch.seed}`, difficultyLabel(ch.difficulty)];
  if (ch.noBatteries) bits.push('No batteries');
  if (ch.speedrun) bits.push('Speedrun');
  return bits.join(' · ');
}

// Assemble every value the UI / PNG / share text needs from one real run.
export function buildRunReport({
  won, stats = {}, run = {}, records = {}, publicUrl = '', todaySeed = 0,
  twisted = false, now = new Date(), elapsed: elapsedOverride,
}) {
  const diff = run.difficulty || 'normal';
  const timeSec = typeof elapsedOverride === 'number' ? elapsedOverride : (Number(stats.time) || 0);
  const encounters = Math.max(0, stats.encounters | 0);
  const batteries = Math.max(0, stats.batteries | 0);
  const hides = Math.max(0, stats.hides | 0);
  const notes = Math.max(0, stats.notes | 0);
  const echoes = Math.max(0, stats.sigils | 0);
  const fuses = Math.max(0, Math.min(5, stats.fuses | 0));
  // Daily challenge: a daily run shares its own seed; any other run shares today's daily seed under the same rules.
  const challengeSeed = run.dailySeed && run.seed ? (run.seed >>> 0) : ((todaySeed >>> 0) || (run.seed >>> 0));
  const challenge = {
    seed: challengeSeed, difficulty: diff,
    noBatteries: !!run.noBatteries, speedrun: !!run.speedrun,
  };
  const base = normalizePublicUrl(publicUrl);
  const challengeUrl = base ? buildChallengeUrl(base, challenge) : '';
  const badges = computeReportBadges({ won, stats: { ...stats, time: timeSec }, run, records, difficulty: diff, isRecord: !!stats.isRecord });
  const report = {
    brand: GAME_TITLE, tagline: GAME_TAGLINE, kicker: 'SURVIVAL REPORT',
    won: !!won, outcome: won ? 'ESCAPED' : 'CAUGHT',
    outcomeClass: won ? 'win' : 'dead',
    narrative: outcomeNarrative(won, { fuses }, { twisted }),
    timeSec, timeText: formatTime(timeSec),
    fuses, fusesText: `${fuses} / 5`,
    difficulty: diff, difficultyLabel: difficultyLabel(diff),
    encounters, batteries, hides, notes, echoes, notesText: `${notes} / 8`, echoesText: `${echoes} / 2`,
    dailySeed: !!run.dailySeed, seed: run.seed >>> 0,
    modifiers: {
      difficulty: diff, dailySeed: !!run.dailySeed, noBatteries: !!run.noBatteries, speedrun: !!run.speedrun,
    },
    badges,
    date: localDateStamp(now),
    publicUrl: base,
    challenge,
    challengeDescription: challengeDescription(challenge),
    challengeUrl,
  };
  report.shareText = buildShareText(report);
  return report;
}

export function buildShareText(report) {
  const lines = [];
  lines.push(`${report.brand} — ${report.outcome}`);
  lines.push(`"${report.narrative}"`);
  lines.push(`TIME ${report.timeText} · FUSES ${report.fusesText} · ${report.difficultyLabel}`);
  const bits = [`Encounters ${report.encounters}`, `Batteries picked up ${report.batteries}`, `Hides ${report.hides}`];
  if (report.notes || report.echoes) bits.push(`Notes ${report.notesText} · Echoes ${report.echoesText}`);
  lines.push(bits.join(' · '));
  if (report.badges && report.badges.length) lines.push('Badges: ' + report.badges.join(' · '));
  if (report.challenge) lines.push(`Daily Challenge — ${report.challengeDescription}`);
  if (report.challengeUrl) lines.push(`Challenge link: ${report.challengeUrl}`);
  if (report.publicUrl) lines.push(`Play: ${report.publicUrl}`);
  return lines.join('\n');
}

// ---------- clipboard / native share (with fallbacks) ----------
export async function copyTextRobust(text, { nav = (typeof navigator !== 'undefined' ? navigator : null), doc = (typeof document !== 'undefined' ? document : null) } = {}) {
  if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    try { await nav.clipboard.writeText(text); return { ok: true, method: 'clipboard' }; } catch { /* fall through */ }
  }
  if (doc && doc.body && typeof doc.execCommand === 'function') {
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.setAttribute('aria-hidden', 'true');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      doc.body.appendChild(ta);
      ta.focus(); ta.select();
      try { ta.setSelectionRange(0, text.length); } catch { /* ignore */ }
      const ok = !!doc.execCommand('copy');
      doc.body.removeChild(ta);
      if (ok) return { ok: true, method: 'execCommand' };
    } catch { /* fall through */ }
  }
  return { ok: false, method: 'none' };
}

export async function shareRunReport(report, { nav = (typeof navigator !== 'undefined' ? navigator : null), doc = (typeof document !== 'undefined' ? document : null) } = {}) {
  const text = report.shareText || buildShareText(report);
  if (nav && typeof nav.share === 'function') {
    try {
      const payload = { title: `${report.brand} — ${report.outcome}`, text };
      if (report.publicUrl) payload.url = report.publicUrl;
      await nav.share(payload);
      return { ok: true, method: 'native' };
    } catch (err) {
      if (err && err.name === 'AbortError') return { ok: false, cancelled: true, method: 'native' };
      // native share failed for another reason — fall back to clipboard
      const c = await copyTextRobust(text, { nav, doc });
      return { ok: c.ok, method: c.method, fallback: true, nativeError: err && err.message ? err.message : String(err) };
    }
  }
  const c = await copyTextRobust(text, { nav, doc });
  return { ok: c.ok, method: c.method, fallback: true, unsupported: true };
}

// ---------- PNG survival card ----------
function spacedText(ctx, text, x, y, spacing = 0, align = 'left') {
  const chars = Array.from(String(text));
  let width = 0;
  const widths = chars.map((ch) => { const w = ctx.measureText(ch).width; width += w + spacing; return w; });
  width -= spacing;
  let cx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  for (let i = 0; i < chars.length; i++) { ctx.fillText(chars[i], cx, y); cx += widths[i] + spacing; }
  return width;
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function chip(ctx, text, x, y, color = '#ffbf58', border = '#8a5a1c', bg = 'rgba(40,24,4,0.65)') {
  ctx.font = '600 15px "Courier New", ui-monospace, monospace';
  const label = String(text).toUpperCase();
  const w = ctx.measureText(label).width + 24;
  ctx.fillStyle = bg; ctx.fillRect(x, y, w, 28);
  ctx.strokeStyle = border; ctx.lineWidth = 1.5; ctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, 26.5);
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 12, y + 15.5);
  ctx.textBaseline = 'alphabetic';
  return w;
}

// Draw the shareable survival report PNG (1200×630) on a fresh canvas.
export function renderShareCard(report, { doc = (typeof document !== 'undefined' ? document : null), scale = 1 } = {}) {
  if (!doc) throw new Error('renderShareCard requires a document');
  const W = SHARE_CARD_W, H = SHARE_CARD_H;
  const canvas = doc.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const win = report.outcomeClass === 'win';
  const accent = win ? '#9fd18a' : '#c23a2c';
  const accentDim = win ? '#4f7a45' : '#7a1f18';

  // background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0b0a09'); bg.addColorStop(0.55, '#120d0b'); bg.addColorStop(1, '#0a0706');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(win ? 930 : 950, 250, 20, win ? 930 : 950, 250, 560);
  glow.addColorStop(0, win ? 'rgba(120,170,110,0.20)' : 'rgba(170,30,22,0.30)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
  // grain
  let seed = 0x9e3779b9;
  const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x85ebca6b) + 0x27d4eb2f) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 2600; i++) {
    const gx = rnd() * W, gy = rnd() * H, a = 0.02 + rnd() * 0.05;
    ctx.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`;
    ctx.fillRect(gx, gy, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  // frame
  ctx.strokeStyle = '#3a3228'; ctx.lineWidth = 2; ctx.strokeRect(20.5, 20.5, W - 41, H - 41);
  ctx.strokeStyle = accentDim; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(20, 20); ctx.lineTo(200, 20); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W - 20, H - 20); ctx.lineTo(W - 200, H - 20); ctx.stroke();

  // header
  ctx.textAlign = 'left'; ctx.fillStyle = '#e8dfca';
  ctx.font = '700 46px "Courier New", ui-monospace, monospace';
  spacedText(ctx, 'SUBLEVEL B', 64, 96, 8);
  ctx.fillStyle = '#8c8576'; ctx.font = '600 17px "Courier New", ui-monospace, monospace';
  spacedText(ctx, 'SURVIVAL REPORT', 66, 126, 5);
  ctx.textAlign = 'right'; ctx.fillStyle = '#7c766a';
  ctx.font = '600 17px "Courier New", ui-monospace, monospace';
  ctx.fillText(report.date || '', W - 64, 86);
  ctx.fillStyle = report.dailySeed ? '#ffbf58' : '#7c766a';
  ctx.fillText(report.dailySeed ? `DAILY SEED #${report.seed}` : 'STANDARD RUN', W - 64, 112);

  // outcome
  ctx.textAlign = 'left';
  ctx.font = '900 112px Impact, "Arial Black", "Helvetica Neue", sans-serif';
  ctx.fillStyle = accent;
  ctx.shadowColor = win ? 'rgba(130,190,120,0.45)' : 'rgba(190,30,20,0.6)'; ctx.shadowBlur = 28;
  spacedText(ctx, report.outcome, 62, 268, 4);
  ctx.shadowBlur = 0; ctx.shadowColor = 'transparent';

  // narrative
  ctx.fillStyle = '#c9c2b1'; ctx.font = 'italic 600 26px Georgia, "Times New Roman", serif';
  const nl = wrapLines(ctx, report.narrative, W - 128);
  nl.slice(0, 2).forEach((line, i) => ctx.fillText(line, 66, 318 + i * 34));

  // stats grid — 4 columns × 2 rows
  const stats = [
    ['TIME', report.timeText],
    ['FUSES', report.fusesText],
    ['DIFFICULTY', report.difficultyLabel],
    ['ENCOUNTERS', String(report.encounters)],
    ['BATTERIES PICKED UP', String(report.batteries)],
    ['HIDES', String(report.hides)],
    ['NOTES', report.notesText],
    ['ECHOES', report.echoesText],
  ];
  const gx0 = 64, gy0 = 392, colW = 268, rowH = 62;
  for (let i = 0; i < stats.length; i++) {
    const col = i % 4, row = Math.floor(i / 4);
    const x = gx0 + col * colW, y = gy0 + row * rowH;
    ctx.fillStyle = '#7f7a6d'; ctx.font = '600 13px "Courier New", ui-monospace, monospace';
    spacedText(ctx, stats[i][0], x, y, 1.5);
    ctx.fillStyle = '#e4dcc8'; ctx.font = '700 27px "Courier New", ui-monospace, monospace';
    ctx.fillText(stats[i][1], x, y + 31);
    ctx.strokeStyle = 'rgba(90,80,64,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y + 44); ctx.lineTo(x + colW - 34, y + 44); ctx.stroke();
  }

  // badges row
  let bx = 64; const by = 528;
  const badges = (report.badges || []).slice(0, 5);
  for (const b of badges) {
    const w = chip(ctx, b, bx, by, win ? '#b9e2a4' : '#ffbf58', win ? '#3f6b37' : '#8a5a1c', win ? 'rgba(14,34,12,0.65)' : 'rgba(40,24,4,0.65)');
    bx += w + 8;
  }

  // footer: challenge description + URL (only when a real public URL is configured)
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8a8375'; ctx.font = '600 15px "Courier New", ui-monospace, monospace';
  const footerY = H - 44;
  ctx.fillText(report.challengeDescription ? `DAILY CHALLENGE — ${report.challengeDescription}` : '', 64, footerY);
  ctx.textAlign = 'right'; ctx.fillStyle = report.publicUrl ? accent : '#8a8375';
  ctx.fillText(report.challengeUrl || report.publicUrl || GAME_TAGLINE, W - 64, footerY);

  return canvas;
}

export function shareCardFilename(report) {
  const tag = report.dailySeed ? `daily-${report.seed}` : (report.date || 'run');
  return `sublevel-b-${report.won ? 'escaped' : 'caught'}-${tag}.png`.replace(/[^a-z0-9.-]+/gi, '-').toLowerCase();
}

export function downloadCanvasPng(canvas, filename, { doc = (typeof document !== 'undefined' ? document : null) } = {}) {
  return new Promise((resolve) => {
    if (!doc || !canvas) { resolve({ ok: false, error: 'no-canvas' }); return; }
    const trigger = (href, revoke) => {
      try {
        const a = doc.createElement('a');
        a.href = href; a.download = filename; a.rel = 'noopener'; a.style.display = 'none';
        doc.body.appendChild(a); a.click(); doc.body.removeChild(a);
        if (revoke) setTimeout(() => { try { URL.revokeObjectURL(href); } catch { /* ignore */ } }, 4000);
        resolve({ ok: true, method: revoke ? 'blob' : 'dataurl' });
      } catch (err) { resolve({ ok: false, error: String(err && err.message || err) }); }
    };
    if (typeof canvas.toBlob === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        canvas.toBlob((blob) => {
          if (blob) { try { trigger(URL.createObjectURL(blob), true); } catch { try { trigger(canvas.toDataURL('image/png'), false); } catch (e) { resolve({ ok: false, error: String(e) }); } } }
          else { try { trigger(canvas.toDataURL('image/png'), false); } catch (e) { resolve({ ok: false, error: String(e) }); } }
        }, 'image/png');
      } catch (err) { resolve({ ok: false, error: String(err && err.message || err) }); }
    } else {
      try { trigger(canvas.toDataURL('image/png'), false); } catch (err) { resolve({ ok: false, error: String(err && err.message || err) }); }
    }
  });
}
