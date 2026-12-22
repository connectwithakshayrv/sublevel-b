// Attempts a real Safari WebDriver session on macOS to test the production build.
// Records exactly what happens (success or the OS/driver error) — never assumes.
// On the release-candidate machine the session was refused because Safari's
// "Allow remote automation" Developer setting is off; see
// docs/WAVE_11_RELEASE_READINESS.md section 3 for the exact transcript.
// Not part of npm test.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { startServer } from './harness.mjs';

const os = await import('node:os');
const nodePath = await import('node:path');
const OUT = process.argv[2] || nodePath.join(os.tmpdir(), 'sublevel-b-compat', 'safari_probe.json');
const result = { steps: [] };
const log = (s, extra) => { result.steps.push(extra ? { step: s, ...extra } : { step: s }); console.log(s, extra ? JSON.stringify(extra) : ''); };
const PORT = 5255;
const { srv, url } = await startServer(5257);
const driver = spawn('/usr/bin/safaridriver', ['-p', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
let dOut = '', dErr = '';
driver.stdout.on('data', (d) => { dOut += d; });
driver.stderr.on('data', (d) => { dErr += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function req(method, path, body) {
  const r = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: r.status, json, text };
}

try {
  let up = false;
  for (let i = 0; i < 20; i++) {
    await sleep(250);
    try { const s = await req('GET', '/status'); if (s.status === 200) { up = true; log('safaridriver running', { status: s.json && s.json.value }); break; } } catch {}
  }
  if (!up) { log('safaridriver did not start'); result.ok = false; }
  else {
    const sess = await req('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } });
    log('POST /session', { status: sess.status, body: sess.text.slice(0, 600) });
    const sid = sess.json && sess.json.value && sess.json.value.sessionId;
    if (!sid) { result.ok = false; result.sessionError = sess.text.slice(0, 800); }
    else {
      const base = `/session/${sid}`;
      const nav = await req('POST', `${base}/url`, { url });
      log('navigate', { status: nav.status, body: nav.text.slice(0, 300) });
      // wait for title
      let titleReady = false, last = '';
      for (let i = 0; i < 40; i++) {
        await sleep(500);
        const ex = await req('POST', `${base}/execute/sync`, { script: 'const t=document.getElementById("screen-title"); return t ? { hidden: t.classList.contains("hidden"), state: document.readyState, gl: (()=>{const c=document.createElement("canvas");const g=c.getContext("webgl2"); if(!g) return null; const d=g.getExtension("WEBGL_debug_renderer_info"); return g.getParameter(d?d.UNMASKED_RENDERER_WEBGL:g.RENDERER);})() } : null;', args: [] });
        last = ex.text;
        const v = ex.json && ex.json.value;
        if (v && v.hidden === false) { titleReady = true; break; }
      }
      log('title screen wait', { titleReady, last: last.slice(0, 400) });
      result.titleReady = titleReady;
      const info = await req('POST', `${base}/execute/sync`, { script: 'const c=document.createElement("canvas");const g=c.getContext("webgl2");const d=g&&g.getExtension("WEBGL_debug_renderer_info");return { ua: navigator.userAgent, webgl2: !!g, renderer: g?g.getParameter(d?d.UNMASKED_RENDERER_WEBGL:g.RENDERER):null, game: typeof window.__game, share: typeof navigator.share, locks: typeof document.body.requestPointerLock, inner:[innerWidth,innerHeight], dpr: devicePixelRatio };', args: [] });
      log('env', { status: info.status, value: info.json && info.json.value });
      result.env = info.json && info.json.value;
      // screenshot
      const shot = await req('GET', `${base}/screenshot`);
      if (shot.status === 200 && shot.json && shot.json.value) {
        fs.writeFileSync(nodePath.join(os.tmpdir(), 'sublevel-b-compat', 'safari-title.png'), Buffer.from(shot.json.value, 'base64'));
        log('screenshot saved', { bytes: Buffer.from(shot.json.value, 'base64').length });
        result.screenshot = 'safari-title.png';
      } else log('screenshot failed', { status: shot.status, body: shot.text.slice(0, 200) });
      if (titleReady) {
        // click start button and verify HUD + battery drain
        const click = await req('POST', `${base}/execute/sync`, { script: 'document.getElementById("btn-start").click(); return true;', args: [] });
        await sleep(2000);
        const hud = await req('POST', `${base}/execute/sync`, { script: 'return { hudHidden: document.getElementById("hud").classList.contains("hidden"), fuse: document.getElementById("fuseCount").textContent, battery: document.getElementById("batteryFill").style.width, err: window.__errs || null };', args: [] });
        await sleep(2000);
        const hud2 = await req('POST', `${base}/execute/sync`, { script: 'return { battery: document.getElementById("batteryFill").style.width };', args: [] });
        log('start + HUD', { click: click.status, hud: hud.json && hud.json.value, hud2: hud2.json && hud2.json.value });
        result.start = { hud: hud.json && hud.json.value, hud2: hud2.json && hud2.json.value };
        const shot2 = await req('GET', `${base}/screenshot`);
        if (shot2.status === 200 && shot2.json && shot2.json.value) {
          fs.writeFileSync(nodePath.join(os.tmpdir(), 'sublevel-b-compat', 'safari-playing.png'), Buffer.from(shot2.json.value, 'base64'));
          result.screenshot2 = 'safari-playing.png';
        }
      }
      await req('DELETE', base);
      result.ok = titleReady;
    }
  }
} catch (e) {
  log('exception', { error: String(e) });
  result.ok = false;
} finally {
  result.driverStdout = dOut.slice(0, 2000); result.driverStderr = dErr.slice(0, 4000);
  driver.kill('SIGTERM');
  srv.kill();
  fs.writeFileSync(OUT, JSON.stringify(result, null, 2));
  console.log('wrote', OUT);
  process.exit(0);
}
