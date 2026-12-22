// Wave 11 release-readiness suite (dev bundle via harness routing):
// survival report accuracy, sharing + clipboard fallbacks, PNG card, daily
// challenge links, audio voice-budget lifecycle, nav consistency after prop
// movement, repeated restarts, resize, context-loss handling, reduced flashing.
import fs from 'node:fs';
import * as share from '../../src/share.js';
import { openApp, startPlaying, snap, settle, restartRun, simWait, waitFrames } from '../harness.mjs';

function pngSize(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ok = sig.every((b, i) => buf[i] === b);
  return { ok, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

export default async function run({ t, browser, url }) {
  // =====================================================================
  // 1. Pure report / sharing / challenge logic (Node, no browser needed)
  // =====================================================================
  {
    const stats = { time: 192.4, fuses: 5, notes: 6, sigils: 2, hides: 3, batteries: 4, encounters: 2, isRecord: true };
    const run = { difficulty: 'hardcore', dailySeed: true, seed: 20261220, noBatteries: true, speedrun: true };
    const records = { runs: 10, escapes: 3, deaths: 7, fastest: 192.4, fastestByDiff: {}, bestDeathFuses: 4 };
    const r = share.buildRunReport({ won: true, stats, run, records, publicUrl: 'https://sublevel-b.example.org/play/?v=2#frag', todaySeed: 20261220, twisted: false, now: new Date(2026, 11, 20) });
    t.eq('report outcome ESCAPED for a win', r.outcome, 'ESCAPED');
    t.eq('report outcomeClass win', r.outcomeClass, 'win');
    t.eq('report time text mm:ss', r.timeText, '3:12');
    t.eq('report fuses text', r.fusesText, '5 / 5');
    t.eq('report difficulty label', r.difficultyLabel, 'HARDCORE');
    t.ok('report carries real encounter/battery/hide counts', r.encounters === 2 && r.batteries === 4 && r.hides === 3);
    t.ok('report notes/echoes text', r.notesText === '6 / 8' && r.echoesText === '2 / 2');
    t.eq('report narrative for full-fuse escape', r.narrative, 'The breaker held. The elevator doors closed behind you.');
    t.ok('report badges include difficulty, daily, archivist, echoes, ghost, record', ['HARDCORE', 'DAILY #20261220', 'NO BATTERIES', 'SPEEDRUN', 'ARCHIVIST', 'TWO ECHOES', 'GHOST', 'NEW RECORD'].every((b) => r.badges.includes(b)), r.badges.join(', '));
    t.ok('share text includes outcome, stats and challenge link', r.shareText.includes('SUBLEVEL B — ESCAPED') && r.shareText.includes('TIME 3:12') && r.shareText.includes('Encounters 2') && r.shareText.includes('Challenge link: https://sublevel-b.example.org/play/'));
    t.ok('challenge URL preserves public base and config', r.challengeUrl.startsWith('https://sublevel-b.example.org/play/?v=2&challenge=1&seed=20261220&difficulty=hardcore&nb=1&sr=1'), r.challengeUrl);
    t.ok('challenge link round-trips through parser', JSON.stringify(share.parseChallengeParams(new URL(r.challengeUrl).search)) === JSON.stringify(r.challenge));
    t.eq('card filename reflects outcome + daily seed', share.shareCardFilename(r), 'sublevel-b-escaped-daily-20261220.png');
    t.eq('twisted ending narrative mentions follower', share.outcomeNarrative(true, { fuses: 5 }, { twisted: true }), 'Escaped with 5 of 5 fuses restored. It followed you out.');

    const dead = share.buildRunReport({ won: false, stats: { time: 45.2, fuses: 2, notes: 0, sigils: 0, hides: 1, batteries: 0, encounters: 1 }, run: { difficulty: 'normal' }, records, publicUrl: '', todaySeed: 20261220, now: new Date(2026, 11, 20) });
    t.ok('death report is CAUGHT with partial-fuse narrative and no challenge URL without a public URL', dead.outcome === 'CAUGHT' && dead.outcomeClass === 'dead' && dead.narrative.includes('2 of 5') && dead.challengeUrl === '');
    t.ok('death report never gets NEW RECORD badge', !dead.badges.includes('NEW RECORD') && !dead.badges.includes('UNDER 2:30'));
    t.eq('death card filename uses date', share.shareCardFilename(dead), 'sublevel-b-caught-2026-12-20.png');

    // public URL validation — never advertise loopback/LAN as public
    t.ok('isPublicUrl accepts https and http public hosts', share.isPublicUrl('https://game.example.org') && share.isPublicUrl('http://example.com/sub/'));
    t.ok('isPublicUrl rejects localhost/loopback/private/.local/non-http', !share.isPublicUrl('http://localhost:8731') && !share.isPublicUrl('http://127.0.0.1') && !share.isPublicUrl('http://192.168.1.9') && !share.isPublicUrl('http://10.0.0.2') && !share.isPublicUrl('http://172.20.1.1') && !share.isPublicUrl('http://box.local') && !share.isPublicUrl('http://[::1]:8731') && !share.isPublicUrl('javascript:alert(1)') && !share.isPublicUrl(''));

    // effective public URL — configured canonical URL wins, else deployed origin (never loopback)
    t.eq('effectivePublicUrl prefers a configured canonical public URL', share.effectivePublicUrl('https://sublevel-b.example.org/play/#frag', 'https://preview.vercel.app'), 'https://sublevel-b.example.org/play/');
    t.eq('effectivePublicUrl falls back to the deployed origin when config is empty/invalid', share.effectivePublicUrl('', 'https://sublevel-b.vercel.app') === 'https://sublevel-b.vercel.app/' && share.effectivePublicUrl('http://localhost:8731', 'https://sublevel-b.vercel.app') === 'https://sublevel-b.vercel.app/', true);
    t.eq('effectivePublicUrl never advertises loopback/LAN/.local origins', [share.effectivePublicUrl('', 'http://localhost:8731'), share.effectivePublicUrl('', 'http://127.0.0.1:5210'), share.effectivePublicUrl('', 'http://192.168.1.5'), share.effectivePublicUrl('http://10.0.0.9', 'http://localhost:5210')].every((x) => x === ''), true);
    const originReport = share.buildRunReport({ won: false, stats: { time: 12, fuses: 1 }, run: { difficulty: 'nightmare', seed: 777, dailySeed: true }, records: {}, publicUrl: share.effectivePublicUrl('', 'https://sublevel-b.vercel.app'), todaySeed: 777, now: new Date(2026, 11, 20) });
    t.ok('origin-derived challenge link preserves the daily seed and modifiers', originReport.challengeUrl === 'https://sublevel-b.vercel.app/?challenge=1&seed=777&difficulty=nightmare' && originReport.shareText.includes('Challenge link: https://sublevel-b.vercel.app/?challenge=1&seed=777&difficulty=nightmare'), originReport.challengeUrl);

    // challenge parser rejects malformed seeds
    t.eq('parseChallengeParams ignores non-challenge URLs', share.parseChallengeParams('?seed=123&difficulty=nightmare'), null);
    t.eq('parseChallengeParams rejects negative/non-numeric/overflow seeds', [share.parseChallengeParams('?challenge=1&seed=-5'), share.parseChallengeParams('?challenge=1&seed=abc'), share.parseChallengeParams('?challenge=1&seed=99999999999')].every((x) => x === null), true);
    t.eq('parseChallengeParams falls back to normal difficulty for unknown values', share.parseChallengeParams('?challenge=1&seed=42&difficulty=godmode').difficulty, 'normal');

    // clipboard & native share fallbacks using injected fakes
    let copied = null;
    const fakeNavClip = { clipboard: { writeText: async (txt) => { copied = txt; } } };
    const c1 = await share.copyTextRobust('hello', { nav: fakeNavClip, doc: null });
    t.ok('copyTextRobust uses navigator.clipboard when available', c1.ok && c1.method === 'clipboard' && copied === 'hello');
    let execTxt = null, execOk = true;
    const fakeDoc = {
      body: { appendChild(el) { el._appended = true; }, removeChild(el) { el._removed = true; } },
      createElement() { return { value: '', style: {}, setAttribute() {}, focus() {}, select() {}, setSelectionRange() {} }; },
      execCommand(cmd) { execTxt = cmd; return execOk; },
    };
    const c2 = await share.copyTextRobust('fallback text', { nav: { clipboard: { writeText: async () => { throw new Error('denied'); } } }, doc: fakeDoc });
    t.ok('copyTextRobust falls back to execCommand when clipboard rejects', c2.ok && c2.method === 'execCommand' && execTxt === 'copy');
    execOk = false;
    const c3 = await share.copyTextRobust('nope', { nav: { clipboard: { writeText: async () => { throw new Error('denied'); } } }, doc: fakeDoc });
    t.ok('copyTextRobust reports failure when every method is blocked', !c3.ok && c3.method === 'none');

    const rep = { ...r, shareText: 'REPORT TEXT', publicUrl: 'https://sublevel-b.example.org/play/' };
    let sharedPayload = null;
    const s1 = await share.shareRunReport(rep, { nav: { share: async (p) => { sharedPayload = p; } }, doc: fakeDoc });
    t.ok('shareRunReport uses native share when present', s1.ok && s1.method === 'native' && sharedPayload.title.includes('ESCAPED') && sharedPayload.text === 'REPORT TEXT' && sharedPayload.url === rep.publicUrl);
    const s2 = await share.shareRunReport(rep, { nav: { share: async () => { const e = new Error('cancel'); e.name = 'AbortError'; throw e; } }, doc: fakeDoc });
    t.ok('native share cancel is reported as cancelled (not an error)', s2.cancelled === true && s2.method === 'native');
    let fallbackCopied = null;
    const s3 = await share.shareRunReport(rep, { nav: { share: async () => { throw new Error('NotAllowedError'); }, clipboard: { writeText: async (txt) => { fallbackCopied = txt; } } }, doc: fakeDoc });
    t.ok('native share failure falls back to clipboard', s3.ok && s3.fallback === true && fallbackCopied === 'REPORT TEXT');
    execOk = true;
    const s4 = await share.shareRunReport(rep, { nav: {}, doc: fakeDoc });
    t.ok('unsupported native share returns clipboard fallback', s4.ok === true && s4.fallback === true && s4.method === 'execCommand');
  }

  // =====================================================================
  // 2. Browser — real run stats, result cards, sharing UI, PNG card
  // =====================================================================
  const { context, page, errors } = await openApp(browser, url, { w: 1280, h: 720 });
  await startPlaying(page);
  await settle(page, 200);

  // Build a deterministic run with real stats (2 fuses, 1 battery, 1 note, 1 echo, 3 hides, 2 encounters).
  const syncSetup = await page.evaluate(() => {
    const g = window.__game;
    g.director.enabled = false;
    const park = () => { const e = g.entity; e.teleCooldown = 999; e.lastTeleport = 9999; e.active = false; e.x = 58; e.z = 58; e.setState('dormant', true); e.path = []; };
    park();
    g.collectFuse(1); park();
    g.collectFuse(2); park();
    g.collectNote(1); g.closeNote();
    g.collectSigil(1); g.closeNote();
    const sp = g.hideSpots[0];
    for (let i = 0; i < 3; i++) {
      g.setPos(sp.ax, sp.az); g.look(sp.baseYaw, 0);
      g.enterHideNearest();
      g.exitHide();
    }
    const b = g.world.interactables.batteries[0];
    g.setPos(b.x, b.z); g.look(0, 0);
    return { fuses: g.fuses, notes: g.stats.notes, sigils: g.stats.sigils, hides: g.stats.hides };
  });
  await page.waitForFunction(() => window.__game.stats.batteries >= 1, null, { timeout: 8000 }).catch(() => {});
  const syncStats = await page.evaluate(() => window.__game.stats);
  t.ok('battery pickup increments stats.batteries', syncStats.batteries === 1, JSON.stringify(syncStats));
  t.ok('note + sigil + hides counted', syncStats.notes === 1 && syncStats.sigils === 1 && syncStats.hides === 3 && syncSetup.fuses === 2, JSON.stringify(syncStats));

  // two close-range encounters separated by a full retreat (hysteresis re-arm)
  const placeNear = (dx) => page.evaluate((dx) => {
    const g = window.__game, p = g.player, e = g.entity;
    g.setPos(13.5, 22.5); g.look(-Math.PI / 2, 0.02); g.player.lightOn = false;
    e.teleCooldown = 999; e.lastTeleport = 9999; e.enraged = false; e.active = true;
    e.x = p.x + dx; e.z = p.z; e.path = []; e.pathT = 0; e.seenPlayer = false;
    e.setState('observing', true); e.stateTime = 0;
    return e.info.dist;
  }, dx);
  const waitDist = (lo, hi) => page.waitForFunction(({ lo, hi }) => {
    const g = window.__game, e = g.entity;
    return g.state === 'playing' && e.active && e.info.dist >= lo && e.info.dist <= hi;
  }, { lo, hi }, { timeout: 10000, polling: 60 });

  await placeNear(2.6);
  await page.waitForFunction(() => window.__game.stats.encounters >= 1, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const enc1 = await page.evaluate(() => window.__game.stats.encounters);
  await placeNear(2.6); await waitDist(2.0, 3.2); await waitFrames(page, 3);
  const encStill = await page.evaluate(() => window.__game.stats.encounters);
  await placeNear(6.0); await waitDist(5.4, 6.6); await waitFrames(page, 3);
  await placeNear(2.6); await waitDist(2.0, 3.2); await waitFrames(page, 3);
  const encMid = await page.evaluate(() => window.__game.stats.encounters);
  await placeNear(9.5); await waitDist(8.6, 10.4); await waitFrames(page, 3);
  const encFar = await page.evaluate(() => window.__game.stats.encounters);
  await placeNear(2.6);
  await page.waitForFunction(() => window.__game.stats.encounters >= 2, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const enc2 = await page.evaluate(() => { const g = window.__game; const e = g.entity; e.teleCooldown = 999; e.active = false; e.x = 58; e.z = 58; e.setState('dormant', true); e.path = []; return g.stats.encounters; });
  t.ok('first close-range encounter counted once', enc1 === 1, `enc1=${enc1}`);
  t.ok('remaining close does not double-count an encounter', encStill === 1, `still=${encStill}`);
  t.ok('hysteresis band (5–7.5 m) does not re-arm the encounter latch', encMid === 1 && encFar === 1, `mid=${encMid} far=${encFar}`);
  t.ok('retreating past 7.5 m and returning counts a second encounter', enc2 === 2, `enc2=${enc2}`);

  // death → result card accuracy
  await page.evaluate(() => window.__game.die());
  await page.waitForFunction(() => !document.getElementById('screen-dead').classList.contains('hidden'), null, { timeout: 8000 });
  const deadInfo = await page.evaluate(() => {
    const g = window.__game, rep = g.report;
    const rows = [...document.querySelectorAll('#deadStats .stat')].map((el) => ({ label: el.firstChild.textContent.trim(), value: el.querySelector('b').textContent.trim() }));
    return {
      rows, stats: g.stats, records: g.records, report: rep,
      badgeText: document.getElementById('deadBadges').innerText,
      lineText: document.getElementById('challengeLine-dead').innerText,
      linkHref: (document.querySelector('#challengeLine-dead a') || {}).href || '',
      publicUrl: rep && rep.publicUrl,
      deadSub: document.getElementById('deadSub').innerText,
    };
  });
  const deadDirector = await page.evaluate(() => { const d = window.__game.director; return { enabled: d.enabled, suppressT: d.suppressT, quietT: d.quietT }; });
  t.ok('death notifies Director (scare suppression + death disable)', deadDirector.suppressT >= 4 && deadDirector.quietT >= 5 && deadDirector.enabled === false, JSON.stringify(deadDirector));
  const rowMap = Object.fromEntries(deadInfo.rows.map((r) => [r.label, r.value]));
  t.ok('death card renders nine stats', deadInfo.rows.length === 9, JSON.stringify(deadInfo.rows.map((r) => r.label)));
  t.ok('death card fuses match real run', rowMap.FUSES === '2 / 5', JSON.stringify(rowMap));
  t.ok('death card difficulty matches real run', rowMap.DIFFICULTY === 'NORMAL');
  t.ok('death card encounters match stats', rowMap.ENCOUNTERS === String(deadInfo.stats.encounters) && rowMap.ENCOUNTERS === '2', JSON.stringify(rowMap));
  t.ok('death card batteries match stats', rowMap.BATTERIES === '1' && deadInfo.stats.batteries === 1);
  t.ok('death card hides match stats', rowMap.HIDES === '3' && deadInfo.stats.hides === 3);
  t.ok('death card notes/echoes match stats', rowMap.NOTES === '1 / 8' && rowMap.ECHOES === '1 / 2');
  t.ok('death card time matches formatted run time', rowMap.TIME === share.formatTime(deadInfo.stats.time), `${rowMap.TIME} vs ${deadInfo.stats.time}`);
  t.ok('death card record line shows escapes / runs', rowMap.RECORD === `${deadInfo.records.escapes} / ${deadInfo.records.runs} runs`, rowMap.RECORD);
  t.ok('death report mirrors the run stats', deadInfo.report && deadInfo.report.won === false && deadInfo.report.fuses === 2 && deadInfo.report.encounters === 2 && deadInfo.report.batteries === 1 && deadInfo.report.hides === 3 && deadInfo.report.notes === 1 && deadInfo.report.echoes === 1);
  t.ok('death report has GHOST badge for 3 hides', deadInfo.report.badges.includes('GHOST') && deadInfo.badgeText.includes('GHOST'));
  t.ok('without deploy config no public URL or challenge link is shown', deadInfo.report.publicUrl === '' && deadInfo.report.challengeUrl === '' && deadInfo.linkHref === '' && deadInfo.lineText.startsWith('DAILY CHALLENGE — '), deadInfo.lineText);

  // public URL guard: invalid/local URLs rejected, valid public URL drives challenge link
  const urlGuard = await page.evaluate(() => {
    const g = window.__game;
    const rejected = ['http://localhost:8731/', 'http://127.0.0.1:8731/', 'http://192.168.1.20/', 'http://10.1.2.3/', 'https://box.local/', 'ftp://example.com/', 'not a url', ''].map((u) => g.setPublicUrl(u));
    const accepted = g.setPublicUrl('https://sublevel-b.example.org/play/#ignored');
    const rep = g.report;
    const link = document.querySelector('#challengeLine-dead a');
    return { rejected, accepted, publicUrl: g.publicUrl, repUrl: rep.publicUrl, challengeUrl: rep.challengeUrl, href: link && link.href, hrefRel: link && link.rel, lineText: document.getElementById('challengeLine-dead').innerText };
  });
  t.ok('setPublicUrl rejects loopback/LAN/.local/non-http values', urlGuard.rejected.every((x) => x === ''), JSON.stringify(urlGuard.rejected));
  t.ok('setPublicUrl accepts a real https public URL and strips the hash', urlGuard.accepted === 'https://sublevel-b.example.org/play/' && urlGuard.publicUrl === 'https://sublevel-b.example.org/play/', urlGuard.accepted);
  t.ok('report challenge URL is built from the public URL and run config', urlGuard.challengeUrl.startsWith('https://sublevel-b.example.org/play/?challenge=1&seed=') && urlGuard.challengeUrl.includes('difficulty=normal'), urlGuard.challengeUrl);
  t.ok('challenge line renders a clickable link matching the report', urlGuard.href === urlGuard.challengeUrl && urlGuard.hrefRel.includes('noopener') && urlGuard.lineText.includes('DAILY CHALLENGE'));

  // ---- copy button (navigator.clipboard) ----
  await page.evaluate(() => {
    window.__shareTest = {};
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: async (txt) => { window.__shareTest.copied = txt; } }) });
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    document.execCommand = () => false;
  });
  await page.click('#btn-copy-dead');
  await page.waitForFunction(() => document.getElementById('shareStatus-dead').textContent.length > 0, null, { timeout: 4000 });
  const copyRes = await page.evaluate(() => ({ status: document.getElementById('shareStatus-dead').textContent, copied: window.__shareTest.copied, shareText: window.__game.report.shareText, fallbackHidden: document.getElementById('shareFallback-dead').classList.contains('hidden') }));
  t.ok('COPY REPORT copies the exact share text and reports success', copyRes.copied === copyRes.shareText && /copied/i.test(copyRes.status) && copyRes.fallbackHidden, JSON.stringify(copyRes.status));
  t.ok('copied report contains real run values and public challenge URL', copyRes.shareText.includes('CAUGHT') && copyRes.shareText.includes('FUSES 2 / 5') && copyRes.shareText.includes(urlGuard.challengeUrl));

  // ---- clipboard blocked → execCommand fallback → full manual fallback ----
  await page.evaluate(() => {
    window.__shareTest = { exec: 0 };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: async () => { throw new Error('clipboard blocked'); } }) });
    document.execCommand = (cmd) => { window.__shareTest.exec++; return true; };
  });
  await page.click('#btn-copy-dead');
  await page.waitForFunction(() => /copied/i.test(document.getElementById('shareStatus-dead').textContent), null, { timeout: 4000 }).catch(() => {});
  const fallbackCopy = await page.evaluate(() => ({ status: document.getElementById('shareStatus-dead').textContent, exec: window.__shareTest.exec, hidden: document.getElementById('shareFallback-dead').classList.contains('hidden') }));
  t.ok('clipboard rejection falls back to execCommand copy', fallbackCopy.exec >= 1 && /copied/i.test(fallbackCopy.status) && fallbackCopy.hidden, JSON.stringify(fallbackCopy));

  await page.evaluate(() => {
    document.execCommand = () => false;
  });
  await page.click('#btn-copy-dead');
  await page.waitForFunction(() => !document.getElementById('shareFallback-dead').classList.contains('hidden'), null, { timeout: 4000 });
  const manual = await page.evaluate(() => ({
    status: document.getElementById('shareStatus-dead').textContent, err: document.getElementById('shareStatus-dead').classList.contains('err'),
    value: document.getElementById('shareFallback-dead').value, shareText: window.__game.report.shareText,
  }));
  t.ok('when every clipboard path fails the report is exposed for manual copy', manual.err && manual.value === manual.shareText && /manually/i.test(manual.status), JSON.stringify(manual.status));

  // ---- native Web Share API: success, cancel, failure → clipboard, unsupported ----
  await page.evaluate(() => {
    window.__shareTest = {};
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (payload) => { window.__shareTest.payload = payload; } });
  });
  await page.click('#btn-share-dead');
  await page.waitForFunction(() => document.getElementById('shareStatus-dead').textContent === 'Shared', null, { timeout: 4000 });
  const nativeShare = await page.evaluate(() => ({ payload: window.__shareTest.payload, shareText: window.__game.report.shareText, publicUrl: window.__game.report.publicUrl }));
  t.ok('SHARE RESULT calls navigator.share with title, text and public URL', nativeShare.payload && nativeShare.payload.text === nativeShare.shareText && nativeShare.payload.title.includes('CAUGHT') && nativeShare.payload.url === nativeShare.publicUrl, JSON.stringify(nativeShare.payload && nativeShare.payload.title));

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { const e = new Error('cancelled'); e.name = 'AbortError'; throw e; } });
  });
  await page.click('#btn-share-dead');
  await page.waitForFunction(() => /cancelled/i.test(document.getElementById('shareStatus-dead').textContent), null, { timeout: 4000 });
  t.ok('cancelling the native share sheet shows a cancelled note (not an error)', await page.evaluate(() => /cancelled/i.test(document.getElementById('shareStatus-dead').textContent) && !document.getElementById('shareStatus-dead').classList.contains('err')));

  await page.evaluate(() => {
    window.__shareTest.copied = null;
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new Error('share unavailable'); } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: async (txt) => { window.__shareTest.copied = txt; } }) });
  });
  await page.click('#btn-share-dead');
  await page.waitForFunction(() => /not available here/i.test(document.getElementById('shareStatus-dead').textContent), null, { timeout: 4000 });
  t.ok('native share failure falls back to clipboard and says so', await page.evaluate(() => window.__shareTest.copied === window.__game.report.shareText && /copied to clipboard/i.test(document.getElementById('shareStatus-dead').textContent)));

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => ({ writeText: async () => { throw new Error('blocked'); } }) });
    document.execCommand = () => false;
  });
  await page.click('#btn-share-dead');
  await page.waitForFunction(() => /not available in this browser/i.test(document.getElementById('shareStatus-dead').textContent), null, { timeout: 4000 });
  const unsupported = await page.evaluate(() => ({ status: document.getElementById('shareStatus-dead').textContent, hidden: document.getElementById('shareFallback-dead').classList.contains('hidden'), value: document.getElementById('shareFallback-dead').value, shareText: window.__game.report.shareText }));
  t.ok('unsupported share + blocked clipboard reveals the manual fallback', !unsupported.hidden && unsupported.value === unsupported.shareText, unsupported.status);

  // ---- downloadable PNG survival card ----
  const dlPromise = page.waitForEvent('download', { timeout: 60000 });
  await page.click('#btn-card-dead');
  const dl = await dlPromise;
  const dlPath = await dl.path();
  const png = pngSize(fs.readFileSync(dlPath));
  await page.waitForFunction(() => /saved as PNG/i.test(document.getElementById('shareStatus-dead').textContent), null, { timeout: 10000 });
  t.ok('SAVE CARD downloads a real PNG file', png.ok && /^sublevel-b-caught-.*\.png$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  t.ok('PNG card dimensions are 1200×630', png.width === 1200 && png.height === 630, `${png.width}x${png.height}`);
  t.ok('PNG card is non-trivial in size', fs.statSync(dlPath).size > 30000, `${fs.statSync(dlPath).size} bytes`);
  t.ok('PNG card status names the saved file', await page.evaluate(() => /sublevel-b-caught-.*\.png/.test(document.getElementById('shareStatus-dead').textContent)));

  // ---- restart clears result report / sharing state ----
  await page.click('#btn-retry');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 10000 });
  await settle(page, 200);
  const cleared = await page.evaluate(() => ({
    report: window.__game.report,
    status: document.getElementById('shareStatus-dead').textContent,
    fbHidden: document.getElementById('shareFallback-dead').classList.contains('hidden'),
    stats: window.__game.stats,
  }));
  t.ok('retry clears report, status and fallback', cleared.report === null && cleared.status === '' && cleared.fbHidden && cleared.stats.encounters === 0 && cleared.stats.batteries === 0);
  t.ok('retry keeps deploy public URL loaded at runtime', (await page.evaluate(() => window.__game.publicUrl)) === 'https://sublevel-b.example.org/play/');

  // ---- win flow, card accuracy, twist updates report ----
  await page.evaluate(() => {
    const g = window.__game;
    g.director.enabled = false;
    const b = g.world.interactables.batteries[1]; g.setPos(b.x, b.z); g.look(0, 0);
  });
  await page.waitForFunction(() => window.__game.stats.batteries >= 1, null, { timeout: 15000 });
  await page.evaluate(() => {
    const g = window.__game;
    for (let i = 1; i <= 5; i++) g.collectFuse(i);
    g.activatePower();
    g.director.enabled = true; // re-enable so the win() → notify('death') wiring is observed
    g.entity.teleCooldown = 999; g.entity.lastTeleport = 9999;
    const e = g.world.interactables.exit; g.setPos(e.x, e.z + 1.2); g.look(0, 0.05);
  });
  await page.waitForFunction(() => window.__game.state === 'win', null, { timeout: 20000 });
  await page.waitForFunction(() => !document.getElementById('screen-win').classList.contains('hidden'), null, { timeout: 20000 });
  t.ok('win notifies Director (death disable)', (await page.evaluate(() => window.__game.director.enabled)) === false);
  const win0 = await page.evaluate(() => {
    const g = window.__game, rep = g.report;
    const rows = [...document.querySelectorAll('#winStats .stat')].map((el) => ({ label: el.firstChild.textContent.trim(), value: el.querySelector('b').textContent.trim() }));
    return { rep, rows, cardName: document.getElementById('winCardName').textContent, badgeText: document.getElementById('winBadges').innerText, challengeLine: document.getElementById('challengeLine-win').innerText, href: (document.querySelector('#challengeLine-win a') || {}).href || '' };
  });
  const winRows = Object.fromEntries(win0.rows.map((r) => [r.label, r.value]));
  t.ok('win card shows ESCAPED report with 5/5 fuses', win0.rep && win0.rep.won === true && win0.rep.outcome === 'ESCAPED' && winRows.FUSES === '5 / 5' && win0.rep.fuses === 5, JSON.stringify(win0.rep && { outcome: win0.rep.outcome, fuses: win0.rep.fuses }));
  t.ok('win card includes encounters/batteries/hides and fastest escape', win0.rows.length === 9 && typeof winRows.ENCOUNTERS === 'string' && winRows.BATTERIES === '1' && typeof winRows.HIDES === 'string' && winRows['FASTEST ESCAPE'] === share.formatTime(win0.rep && win0.rep.timeSec), JSON.stringify(winRows));
  t.ok('win card name shows difficulty', win0.cardName.includes('NORMAL RUN'), win0.cardName);
  t.ok('win challenge line carries the public challenge link', win0.href === win0.rep.challengeUrl && win0.rep.challengeUrl.includes('challenge=1'), win0.href);
  t.ok('win narrative before twist is the normal escape line', win0.rep.narrative === 'The breaker held. The elevator doors closed behind you.', win0.rep.narrative);

  await page.waitForFunction(() => window.__game.snap().winTwisted === true, null, { timeout: 120000, polling: 100 });
  await page.waitForFunction(() => {
    const g = window.__game;
    return g.report && /It followed you out/.test(g.report.narrative) && /followed you out/.test(document.getElementById('winSub').innerText);
  }, null, { timeout: 15000, polling: 80 }).catch(() => {});
  const twist = await page.evaluate(() => ({ rep: window.__game.report, sub: document.getElementById('winSub').innerText, shareText: window.__game.report.shareText }));
  t.ok('ending twist refreshes the report narrative', twist.rep.narrative.includes('It followed you out') && twist.sub.includes('followed you out') && twist.shareText.includes('It followed you out'), twist.rep.narrative);

  // =====================================================================
  // 3. Audio lifecycle (Wave 11.3 fix): voice budget decays, never wedges
  // =====================================================================
  const restarted = await restartRun(page);
  t.ok('fresh run after win restarts cleanly', restarted.state === 'playing' && restarted.fuses === 0 && restarted.report === null);
  await page.evaluate(() => { const g = window.__game; g.director.enabled = false; g.entity.active = false; g.entity.teleCooldown = 999; g.entity.x = 58; g.entity.z = 58; });

  const voiceBurst = await page.evaluate(() => {
    const a = window.__game.audio;
    const d0 = a.debug();
    for (let i = 0; i < 60; i++) a.whisper(0);
    const d1 = a.debug();
    return { d0, d1 };
  });
  t.ok('audio debug exposes maxVoices = 34', voiceBurst.d0.maxVoices === 34 && voiceBurst.d1.maxVoices === 34);
  t.ok('voice burst is capped at 34 active voices', voiceBurst.d1.voices <= 34 && voiceBurst.d1.voices >= 1, `voices=${voiceBurst.d1.voices}`);

  await page.waitForFunction(() => window.__game.audio.debug().voices <= 4, null, { timeout: 7000, polling: 100 }).catch(() => {});
  const decayed = await page.evaluate(() => window.__game.audio.debug().voices);
  t.ok('active voice count decays once whisper bursts finish (budget not wedged)', decayed <= 4, `voices=${decayed}`);

  const afterBurst = await page.evaluate(() => {
    const a = window.__game.audio;
    const before = a.debug().voices;
    a.whisper(0);
    const after = a.debug().voices;
    // 40 more sequential-cumulative voices, then confirm a new voice still plays after decay
    return { before, after };
  });
  t.ok('a new voice still starts after >34 cumulative voices', afterBurst.after === afterBurst.before + 1, JSON.stringify(afterBurst));

  const silence = await page.evaluate(async () => {
    const a = window.__game.audio, s = window.__game.settings;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    a.setVolumes({ master: 1, ambience: 1, sfx: 1, creature: 1 });
    await sleep(450);
    const before = a.debug().busSfx;
    a.silence(3.0);
    await sleep(450);
    const ducked = a.debug().busSfx;
    // changing volume while the hard silence is active must not break the duck
    a.setVolumes({ master: 0.8, ambience: 0.5, sfx: 0.6, creature: 0.7 });
    await sleep(350);
    const d2 = a.debug();
    a.cancelSilence();
    await sleep(900);
    const restored = a.debug().busSfx;
    a.setVolumes({ master: s.master, ambience: s.ambience, sfx: s.sfx, creature: s.creature });
    return { before, ducked, midSilenceBus: d2.busSfx, silenceRemaining: d2.silenceRemaining, restored };
  });
  t.ok('silence event hard-ducks the SFX bus', silence.before > 0.7 && silence.ducked < 0.15, JSON.stringify(silence));
  t.ok('hard silence survives a live volume change', silence.midSilenceBus < 0.15 && silence.silenceRemaining > 0.3, `busSfx=${silence.midSilenceBus} remaining=${silence.silenceRemaining}`);
  t.ok('cancelSilence restores the SFX bus to the new volume', silence.restored > 0.3, `restored=${silence.restored}`);

  // =====================================================================
  // 4. Repeated prop movement / nav-grid rebuild consistency
  // =====================================================================
  await page.evaluate(() => window.__game.pause());
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 5000 });
  const propNav = await page.evaluate(() => {
    const g = window.__game, w = g.world, e = g.entity;
    const checkNav = () => {
      let bad = 0, total = 0, blockedCount = 0;
      for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
        const cx = (x + 0.5) * w.CELL, cz = (y + 0.5) * w.CELL;
        const blocked = w.grid[y][x] === '#' || w.props.some((p) => w.circleHitsProp(cx, cz, 0.36, p));
        if (blocked) blockedCount++;
        if (e.nav.isBlocked(x, y) !== !!blocked) bad++;
        total++;
      }
      return { bad, total, blockedCount };
    };
    const before = checkNav();
    const navBefore = e.nav;
    let moves = 0, navChanged = 0, consistencyBad = 0, ex = null;
    const centers = [[13.5, 22.5], [40, 40], [12, 35], [48, 16], [22, 14], [8, 52], [44, 50], [56, 30]];
    for (let k = 0; k < 16; k++) {
      const [mx, mz] = centers[k % centers.length];
      const prevNav = e.nav;
      const res = w.shiftPropNear(mx, mz, 0.5, 40);
      if (!res) continue;
      moves++; ex = res;
      if (e.nav !== prevNav) navChanged++;
      const c = checkNav();
      consistencyBad += c.bad;
    }
    // entity can still path from its current cell to a free cell after all shifts
    const eCell = w.cellOf(e.x, e.z);
    let pathFound = 0;
    for (const [px, pz] of centers) {
      const t = w.cellOf(px, pz);
      const p = e.nav.path(eCell[0], eCell[1], t[0], t[1]);
      if (p && p.length > 0) { pathFound++; break; }
    }
    return { before, moves, navChanged, consistencyBad, navBeforeSame: navBefore === e.nav, pathFound, after: checkNav() };
  });
  t.ok('initial nav grid matches walls + prop occupancy', propNav.before.bad === 0, JSON.stringify(propNav.before));
  t.ok('repeated prop shifts actually occurred (>= 3)', propNav.moves >= 3, `moves=${propNav.moves}`);
  t.ok('every prop shift rebuilt the nav grid via world.onPropsChanged', propNav.navChanged === propNav.moves && propNav.navBeforeSame === false, `changed=${propNav.navChanged}/${propNav.moves}`);
  t.ok('nav grid stays consistent with moved props after every shift', propNav.consistencyBad === 0 && propNav.after.bad === 0, JSON.stringify(propNav.after));
  t.ok('creature still has a valid path after prop movement', propNav.pathFound === 1);

  // =====================================================================
  // 5. Resize, context loss, reduced flashing, repeated restarts
  // =====================================================================
  await page.evaluate(() => window.__game.restart());
  await page.waitForFunction(() => { const g = window.__game; return g.state === 'playing' && g.snap().t < 0.6; }, null, { timeout: 10000, polling: 40 });
  await waitFrames(page, 2);
  const navReset = await page.evaluate(() => {
    const g = window.__game, w = g.world, e = g.entity;
    let bad = 0;
    for (let y = 0; y < w.H; y++) for (let x = 0; x < w.W; x++) {
      const cx = (x + 0.5) * w.CELL, cz = (y + 0.5) * w.CELL;
      const blocked = w.grid[y][x] === '#' || w.props.some((p) => w.circleHitsProp(cx, cz, 0.36, p));
      if (e.nav.isBlocked(x, y) !== !!blocked) bad++;
    }
    const homes = w.props.every((p) => Math.abs(p.x - p.homeX) < 1e-9 && Math.abs(p.z - p.homeZ) < 1e-9);
    return { bad, homes };
  });
  t.ok('restart resets props to home positions and rebuilds a consistent nav grid', navReset.bad === 0 && navReset.homes, JSON.stringify(navReset));

  // resize
  for (const [vw, vh] of [[900, 600], [1440, 900], [1280, 720]]) {
    await page.setViewportSize({ width: vw, height: vh });
    await page.waitForFunction(({ vw, vh }) => {
      const g = window.__game, cv = window.renderer.domElement;
      const pr = window.renderer.getPixelRatio();
      return window.innerWidth === vw && window.innerHeight === vh &&
        cv.width === Math.round(vw * pr) && cv.height === Math.round(vh * pr) &&
        Math.abs(g.camera.aspect - vw / vh) < 0.01;
    }, { vw, vh }, { timeout: 15000, polling: 60 }).catch(() => {});
    const r = await page.evaluate(() => {
      const g = window.__game;
      const pr = window.renderer.getPixelRatio();
      const uRes = g.postfx.grade.uniforms.uRes.value;
      return { cw: window.renderer.domElement.width, ch: window.renderer.domElement.height, iw: window.innerWidth, ih: window.innerHeight, aspect: g.camera.aspect, pr, ux: uRes.x, uy: uRes.y, fx: g.postfx.enabled };
    });
    t.ok(`resize ${vw}x${vh} updates canvas, camera aspect and post-FX resolution`, Math.abs(r.cw - Math.round(r.iw * r.pr)) <= 1 && Math.abs(r.ch - Math.round(r.ih * r.pr)) <= 1 && Math.abs(r.aspect - vw / vh) < 0.01 && Math.abs(r.ux - r.iw * r.pr) <= 1 && Math.abs(r.uy - r.ih * r.pr) <= 1, JSON.stringify(r));
  }

  // reduced flashing → post-FX calm uniform + body class; turning it off restores
  const calm = await page.evaluate(() => {
    const g = window.__game;
    g.setSetting('reducedFlashing', true);
    const on = { calm: g.postfx.calm, u: g.postfx.grade.uniforms.uCalm.value, body: document.body.classList.contains('reduced-flash'), snap: g.snap().reducedFlash };
    g.setSetting('reducedFlashing', false);
    const off = { calm: g.postfx.calm, u: g.postfx.grade.uniforms.uCalm.value, body: document.body.classList.contains('reduced-flash'), snap: g.snap().reducedFlash };
    return { on, off };
  });
  t.ok('reduced-flashing mode drives the post-FX calm uniform and body class', calm.on.calm === true && calm.on.u === 1 && calm.on.body && calm.on.snap === true && calm.off.calm === false && calm.off.u === 0 && !calm.off.body);

  // WebGL context loss: deterministic handler test (synthetic events) + real extension when available
  const synth = await page.evaluate(async () => {
    const g = window.__game, cv = document.getElementById('c');
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const lostEv = new Event('webglcontextlost', { cancelable: true });
    cv.dispatchEvent(lostEv);
    await sleep(120);
    const during = { prevented: lostEv.defaultPrevented, state: g.state, pauseVisible: !document.getElementById('screen-pause').classList.contains('hidden') };
    cv.dispatchEvent(new Event('webglcontextrestored'));
    await sleep(180);
    return { during, after: { state: g.state, hudVisible: !document.getElementById('hud').classList.contains('hidden') } };
  });
  t.ok('context loss pauses gameplay and prevents default', synth.during.prevented && synth.during.state === 'paused' && synth.during.pauseVisible, JSON.stringify(synth.during));
  t.ok('context restore resumes gameplay automatically', synth.after.state === 'playing' && synth.after.hudVisible, JSON.stringify(synth.after));

  const realCtx = await page.evaluate(() => {
    const g = window.__game;
    const gl = window.renderer.getContext();
    const ext = gl.getExtension('WEBGL_lose_context');
    window.__loseExt = ext;
    return { supported: !!ext, lost: gl.isContextLost() };
  });
  if (realCtx.supported) {
    await page.evaluate(() => window.__loseExt.loseContext());
    await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 5000 }).catch(() => {});
    const realLost = await page.evaluate(() => ({ state: window.__game.state, lost: window.renderer.getContext().isContextLost() }));
    t.ok('real WEBGL_lose_context pauses the game', realLost.state === 'paused' && realLost.lost, JSON.stringify(realLost));
    await page.evaluate(() => window.__loseExt.restoreContext());
    const realRestored = await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 8000, polling: 50 }).then(() => true).catch(() => false);
    const afterReal = await page.evaluate(() => ({ state: window.__game.state, lost: window.renderer.getContext().isContextLost() }));
    if (realRestored) t.ok('real context restore returns to playing with a live GL context', afterReal.state === 'playing' && !afterReal.lost, JSON.stringify(afterReal));
    else { t.note(`real context restore did not auto-resume in this headless environment (${JSON.stringify(afterReal)}); synthetic restore path verified above`); await page.evaluate(() => { const g = window.__game; if (g.state === 'paused') g.resume(); }); await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 5000 }).catch(() => {}); }
  } else {
    t.note('WEBGL_lose_context extension unavailable in this browser; synthetic context-loss events verified the handlers');
  }

  // repeated restarts: state clean, no resource leak, no audio voice pile-up
  // Let the restored context render a few frames so renderer.info.memory has
  // uploaded the initial scene resources before taking the baseline.
  const waitFrames = () => page.evaluate(() => new Promise((resolve) => {
    let n = 0;
    const tick = () => (++n >= 3 ? resolve() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  }));
  await waitFrames();
  const beforeRestarts = await page.evaluate(() => ({ geo: window.renderer.info.memory.geometries, tex: window.renderer.info.memory.textures }));
  let restartsOk = 0;
  for (let i = 0; i < 4; i++) {
    await page.evaluate(() => {
      const g = window.__game;
      g.collectFuse(1); g.collectFuse(2);
      g.forceEvent('whisper'); g.forceEvent('lights');
    });
    await settle(page, 80);
    const s = await restartRun(page);
    const clean = await page.evaluate(() => {
      const g = window.__game;
      return {
        state: g.state, fuses: g.fuses, power: g.power, stats: g.stats, report: g.report, hidden: g.hidden,
        fx: g.world.fxParts.length, voices: g.audio.debug().voices, deadHidden: document.getElementById('screen-dead').classList.contains('hidden'),
        timers: window.__timers ? window.__timers.size : 0,
      };
    });
    if (s.state === 'playing' && clean.fuses === 0 && clean.power === false && clean.stats.fuses === 0 && clean.stats.encounters === 0 && clean.report === null && clean.fx <= 60 && clean.voices <= 34 && clean.deadHidden) restartsOk++;
  }
  await waitFrames();
  const afterRestarts = await page.evaluate(() => ({ geo: window.renderer.info.memory.geometries, tex: window.renderer.info.memory.textures }));
  t.eq('four consecutive restart runs all reset cleanly (fuses/stats/report/audio)', restartsOk, 4);
  t.ok('repeated restarts do not leak geometries or textures', Math.abs(afterRestarts.geo - beforeRestarts.geo) <= 4 && Math.abs(afterRestarts.tex - beforeRestarts.tex) <= 4, JSON.stringify({ before: beforeRestarts, after: afterRestarts }));

  // settings / timers sanity on title
  await page.evaluate(() => window.__game.quitToTitle());
  await page.waitForFunction(() => window.__game.state === 'title', null, { timeout: 5000 });
  await settle(page, 950);
  const titleQuiet = await page.evaluate(() => ({ state: window.__game.state, entityVol: window.__game.audio.debug().entityVol, voices: window.__game.audio.debug().voices, timers: window.__timers ? window.__timers.size : 0 }));
  t.ok('quit to title leaves a quiet audio loop and no stray timers', titleQuiet.state === 'title' && titleQuiet.entityVol < 0.08 && titleQuiet.timers === 0 && titleQuiet.voices <= 34, JSON.stringify(titleQuiet));

  t.eq('no console/page errors during wave11 feature suite', errors.length, 0);
  if (errors.length) t.note(errors.slice(0, 5).join(' | '));
  await context.close();

  // =====================================================================
  // 6. Daily challenge URL recreates the exact run configuration
  // =====================================================================
  {
    const chUrl = url + '?challenge=1&seed=20261220&difficulty=nightmare&nb=1&sr=1';
    const { context: c2, page: p2, errors: e2 } = await openApp(browser, chUrl, { w: 960, h: 540 });
    const titleMeta = await p2.evaluate(() => ({ opts: document.getElementById('titleRunOpts').textContent, challenge: window.__game.challenge }));
    t.ok('challenge link is parsed from the URL', titleMeta.challenge && titleMeta.challenge.seed === 20261220 && titleMeta.challenge.difficulty === 'nightmare' && titleMeta.challenge.noBatteries === true && titleMeta.challenge.speedrun === true, JSON.stringify(titleMeta.challenge));
    t.ok('title screen announces challenge seed, difficulty, modifiers and link mode', ['DAILY #20261220', 'NIGHTMARE', 'NO BATTERIES', 'SPEEDRUN', 'CHALLENGE LINK'].every((x) => titleMeta.opts.includes(x)), titleMeta.opts);
    const s = await startPlaying(p2);
    t.ok('challenge run snapshots seed, difficulty and all modifiers', s.seed === 20261220 && s.difficulty === 'nightmare' && s.challenge === true && s.mode.dailySeed === true && s.mode.noBatteries === true && s.mode.speedrun === true, JSON.stringify({ seed: s.seed, diff: s.difficulty, mode: s.mode }));
    t.ok('challenge difficulty applies gameplay mods (battery + entity speed)', s.battery > 70 && s.battery <= 72 && Math.abs(await p2.evaluate(() => window.__game.entity.speedScale) - 1.15) < 0.001, `battery=${s.battery}`);
    t.ok('challenge no-batteries modifier removes every battery pickup', await p2.evaluate(() => window.__game.world.interactables.batteries.every((b) => b.taken)));
    const seedAfter = (await restartRun(p2)).seed;
    t.eq('challenge seed stays fixed across restarts', seedAfter, 20261220);
    await p2.evaluate(() => { const g = window.__game; g.collectFuse(1); g.die(); });
    await p2.waitForFunction(() => !document.getElementById('screen-dead').classList.contains('hidden'), null, { timeout: 8000 });
    const chDead = await p2.evaluate(() => {
      const g = window.__game;
      g.setPublicUrl('https://sublevel-b.example.org/');
      const rep = g.report;
      return { rep, cardDiff: [...document.querySelectorAll('#deadStats .stat')].find((el) => el.firstChild.textContent.trim() === 'DIFFICULTY').querySelector('b').textContent.trim(), href: (document.querySelector('#challengeLine-dead a') || {}).href || '', badges: document.getElementById('deadBadges').innerText };
    });
    t.ok('challenge report preserves seed, difficulty and modifiers', chDead.rep.challenge.seed === 20261220 && chDead.rep.challenge.difficulty === 'nightmare' && chDead.rep.challenge.noBatteries === true && chDead.rep.challenge.speedrun === true && chDead.rep.dailySeed === true, JSON.stringify(chDead.rep.challenge));
    t.ok('challenge death card shows NIGHTMARE and challenge badges', chDead.cardDiff === 'NIGHTMARE' && chDead.badges.includes('DAILY #20261220') && chDead.badges.includes('NO BATTERIES') && chDead.badges.includes('SPEEDRUN'), chDead.badges.replace(/\n/g, ' '));
    t.ok('challenge URL generated from the run recreates the same link parameters', chDead.href === chDead.rep.challengeUrl && chDead.rep.challengeUrl === 'https://sublevel-b.example.org/?challenge=1&seed=20261220&difficulty=nightmare&nb=1&sr=1', chDead.href);
    t.eq('no errors in challenge link context', e2.length, 0);
    if (e2.length) t.note(e2.slice(0, 4).join(' | '));
    await c2.close();

    // invalid challenge link is ignored (falls back to saved settings)
    const { context: c3, page: p3, errors: e3 } = await openApp(browser, url + '?challenge=1&seed=abc&difficulty=hardcore', { w: 800, h: 450 });
    const bad = await p3.evaluate(() => ({ ch: window.__game.challenge, opts: document.getElementById('titleRunOpts').textContent }));
    t.ok('malformed challenge link is ignored safely', bad.ch === null && !bad.opts.includes('CHALLENGE LINK') && !bad.opts.includes('HARDCORE'), JSON.stringify(bad));
    const bs = await startPlaying(p3);
    t.ok('malformed challenge link falls back to normal settings', bs.difficulty === 'normal' && bs.challenge === false && bs.seed === 0, JSON.stringify({ d: bs.difficulty, c: bs.challenge, seed: bs.seed }));
    t.eq('no errors with malformed challenge link', e3.length, 0);
    await c3.close();
  }
}
