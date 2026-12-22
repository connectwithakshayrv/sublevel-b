// Waves 04, 05, 08: locker hiding, breath holding, creature hide search,
// narrative notes, hidden echoes (sigils), doors and local persistence of lore.
import { openApp, startPlaying, snap, simWait, settle, restartRun, waitPrompt } from '../harness.mjs';

export default async function run({ t, browser, url }) {
  const { context, page, errors } = await openApp(browser, url);
  await startPlaying(page);
  await settle(page, 200);

  // ---------- world inventory ----------
  const inv = await page.evaluate(() => ({
    lockers: window.__game.hideSpots.length,
    doors: window.__game.world.doors.length,
    closed46: window.__game.world.doorAtCell(4, 6)?.open,
    doorCells: window.__game.world.doors.map(d => `${d.cx},${d.cy}`),
    notes: window.__game.world.interactables.notes.length,
    sigils: window.__game.world.interactables.sigils.length,
  }));
  t.eq('13 locker hiding spots exist', inv.lockers, 13);
  t.eq('11 doors exist in vertical connectors', inv.doors, 11);
  t.eq('door at (4,6) starts closed', inv.closed46, false);

  // ---------- hide in locker ----------
  await page.evaluate(() => { const g = window.__game; const s = g.hideSpots[0]; g.setPos(s.ax, s.az); g.look(s.baseYaw, 0); });
  await waitPrompt(page, 'HIDE IN LOCKER');
  t.ok('locker prompt appears at locker front', (await page.locator('#prompt').innerText()).includes('HIDE IN LOCKER'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === true, null, { timeout: 10000, polling: 60 }).catch(() => {});
  await page.waitForFunction(() => Math.abs(window.__game.camera.position.y - 1.42) < 0.05, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const hid = await snap(page);
  const hidDom = await page.evaluate(() => ({
    overlay: document.getElementById('hideOverlay').classList.contains('active'),
    breathUi: document.getElementById('breathWrap').classList.contains('show'),
    hint: document.getElementById('hideHint').classList.contains('show'),
    camY: window.__game.camera.position.y,
    hideTarget: !!window.__game.entity.hideTarget,
  }));
  t.ok('E enters the locker', hid.hidden === true);
  t.ok('hiding forces the flashlight off', hid.lightOn === false);
  t.ok('locker-slat overlay active and HUD hints shown', hidDom.overlay && hidDom.breathUi && hidDom.hint);
  t.ok('camera lowers to locker eye height', Math.abs(hidDom.camY - 1.42) < 0.05, `camY=${hidDom.camY}`);
  t.ok('hiding increments run hide counter', (await page.evaluate(() => window.__game.stats.hides)) === 1);
  t.ok('unseen entry does not alert the creature', hidDom.hideTarget === false);

  // breath hold / recover
  await page.keyboard.down('ControlLeft');
  let s = await simWait(page, 1.1);
  t.ok('holding CTRL drains breath', s.breath < 0.9 && s.holdingBreath === true, `breath=${s.breath.toFixed(2)}`);
  const lowBreath = s.breath;
  await page.keyboard.up('ControlLeft');
  s = await simWait(page, 1.0);
  t.ok('releasing CTRL recovers breath', s.breath > lowBreath + 0.08 && s.holdingBreath === false, `${lowBreath.toFixed(2)} -> ${s.breath.toFixed(2)}`);

  // exit locker
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === false, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const out = await snap(page);
  t.ok('E leaves the locker', out.hidden === false);
  t.ok('flashlight returns after leaving', out.lightOn === true);
  t.ok('hide overlay and breath bar hidden after exit', await page.evaluate(() => !document.getElementById('hideOverlay').classList.contains('active') && !document.getElementById('breathWrap').classList.contains('show')));

  // ---------- hide search: hold breath → survive ----------
  await restartRun(page);
  await page.evaluate(() => { const g = window.__game; g.collectFuse(1); });
  await settle(page, 200);
  await page.evaluate(() => { const g = window.__game; const sp = g.hideSpots[2]; g.setPos(sp.ax, sp.az); g.look(sp.baseYaw, 0); });
  await waitPrompt(page, 'HIDE IN LOCKER');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().hidden === true, null, { timeout: 10000, polling: 60 }).catch(() => {});
  t.ok('second hide entry works with active creature', (await snap(page)).hidden === true);
  const staged = await page.evaluate(() => {
    const g = window.__game, sp = g.hideSpots[2], e = g.entity;
    e.teleCooldown = 99;
    const ok = e.teleportNear(g.player.x, g.player.z, null, 1.5, 3.2, false);
    e.noticeHide(sp, true);
    return { ok, target: !!e.hideTarget, state: e.state };
  });
  t.ok('creature is notified of the locker it saw the player enter', staged.ok && staged.target, JSON.stringify(staged));

  await page.waitForFunction(() => {
    const g = window.__game; const e = g.entity;
    return g.state !== 'playing' || e.state === 'searching';
  }, null, { timeout: 120000, polling: 80 });
  const search = await snap(page);
  t.ok('creature reaches the locker and begins its hide search', search.entity.state === 'searching' && search.entity.hideTarget === true, JSON.stringify(search.entity));
  // hold breath for the whole 4.2 s rattle
  await page.keyboard.down('ControlLeft');
  await page.waitForFunction(() => {
    const g = window.__game; const e = g.entity;
    return g.state !== 'playing' || e.state !== 'searching';
  }, null, { timeout: 120000, polling: 80 });
  const survived = await snap(page);
  await page.keyboard.up('ControlLeft');
  t.ok('holding breath through the search keeps the player alive', survived.state === 'playing' && survived.entity.state === 'retreating', `state=${survived.state} entity=${survived.entity.state}`);
  t.ok('creature gives up and leaves the locker', survived.entity.hideTarget === false && survived.hidden === true);
  t.ok('breath not fully drained by one 4.2 s search', survived.breath > 0.05, `breath=${survived.breath.toFixed(2)}`);
  t.ok('snapshot remains finite after search', Number.isFinite(survived.entity.x) && Number.isFinite(survived.entity.z));

  // ---------- hide search: gasp → found ----------
  // Drain breath first (as a panicking player might), then let it find the locker.
  await page.keyboard.down('ControlLeft');
  await page.waitForFunction(() => window.__game.state !== 'playing' || window.__game.snap().breath < 0.45, null, { timeout: 25000, polling: 80 });
  const drained = await snap(page);
  t.ok('breath can be pre-drained before a search', drained.breath < 0.65, `breath=${drained.breath.toFixed(2)}`);
  await page.evaluate(() => {
    const g = window.__game, sp = g.hideSpots[2], e = g.entity;
    e.teleCooldown = 99;
    e.teleportNear(g.player.x, g.player.z, null, 1.3, 2.6, false);
    e.noticeHide(sp, true);
    if (e.state === 'retreating') e.setState('investigating', true);
  });
  await page.waitForFunction(() => {
    const g = window.__game; const e = g.entity;
    return g.state !== 'playing' || e.state === 'attacking' || e.state === 'dead';
  }, null, { timeout: 120000, polling: 80 });
  // keep holding breath until the gasp triggers the attack
  await page.waitForFunction(() => window.__game.state === 'dead' || window.__game.entity.hideFound, null, { timeout: 60000, polling: 80 });
  await page.keyboard.up('ControlLeft');
  const foundSnap = await snap(page);
  t.ok('gasping reveals the player to the searching creature', foundSnap.entity.hideFound === true, JSON.stringify(foundSnap.entity));
  await page.waitForFunction(() => window.__game.state === 'dead', null, { timeout: 30000, polling: 80 });
  t.eq('creature attack after a gasp kills the player', (await snap(page)).state, 'dead');
  await page.waitForFunction(() => !document.getElementById('screen-dead').classList.contains('hidden'), null, { timeout: 20000 });
  await page.click('#btn-title-dead');
  await page.waitForFunction(() => window.__game.state === 'title', null, { timeout: 8000 });

  // ---------- narrative notes ----------
  await startPlaying(page);
  await settle(page, 250);
  await page.evaluate(() => { const g = window.__game; const n = g.notePos(1); g.setPos(n.x, n.z + 0.8); g.look(0, -0.55); });
  await page.waitForFunction(() => /READ NOTE/.test(document.getElementById('prompt').textContent || ''), null, { timeout: 15000, polling: 60 }).catch(() => {});
  t.ok('note prompt appears near note 1', (await page.locator('#prompt').innerText()).includes('READ NOTE'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().reading === true, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const read1 = await snap(page);
  const noteDom = await page.evaluate(() => ({
    panel: !document.getElementById('notePanel').classList.contains('hidden'),
    title: document.getElementById('noteTitle').textContent,
    len: document.getElementById('noteBody').textContent.length,
  }));
  t.ok('E opens the note reader', read1.reading === true && noteDom.panel);
  t.ok('note shows real title and body text', noteDom.title.includes('PATIENT 41') && noteDom.len > 80, `${noteDom.title} / ${noteDom.len}`);
  t.eq('reading increments run note count', read1.notes, 1);
  const loreStored = await page.evaluate(() => JSON.parse(localStorage.getItem('sublevelb.lore.v1') || '{}'));
  t.ok('read note archived in lore localStorage', Array.isArray(loreStored.notes) && loreStored.notes.includes(1));
  const tA = (await snap(page)).t;
  await page.waitForTimeout(700);
  const tB = (await snap(page)).t;
  t.ok('simulation pauses while reading a note', tA === tB);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().reading === false, null, { timeout: 10000, polling: 60 }).catch(() => {});
  t.ok('E closes the note reader', (await snap(page)).reading === false);
  t.ok('read note cannot be collected twice', await page.evaluate(() => !window.__game.world.interactables.notes[0].grp.visible));

  // ---------- hidden echoes (sigils) ----------
  await page.evaluate(() => { const g = window.__game; const sp = g.sigilPos(1); g.setPos(sp.x, sp.z + 0.7); g.look(0, -0.6); });
  await waitPrompt(page, 'SOMETHING IS CARVED');
  await page.keyboard.press('KeyF'); // light off
  await waitPrompt(page, 'SOMETHING IS CARVED');
  t.ok('sigil prompt is hidden while flashlight is off', (await page.locator('#prompt').innerText()).includes('SOMETHING IS CARVED'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => /Shine your light/.test(document.getElementById('message').textContent || ''), null, { timeout: 10000, polling: 60 }).catch(() => {});
  t.ok('sigil cannot be recovered without light', (await snap(page)).sigils === 0 && (await page.locator('#message').innerText()).includes('Shine your light'));
  await page.keyboard.press('KeyF'); // light on
  await waitPrompt(page, 'RECOVER ECHO');
  t.ok('sigil prompt appears when lit', (await page.locator('#prompt').innerText()).includes('RECOVER ECHO'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().reading === true, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const sig = await snap(page);
  t.ok('light recovers the echo', sig.reading === true && sig.sigils === 1);
  t.ok('echo panel shows its name and lore', (await page.locator('#noteTitle').innerText()).includes('ECHO') && (await page.locator('#noteBody').innerText()).length > 60);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.snap().reading === false, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const lore2 = await page.evaluate(() => JSON.parse(localStorage.getItem('sublevelb.lore.v1') || '{}'));
  t.ok('echo archived in lore localStorage', Array.isArray(lore2.sigils) && lore2.sigils.includes(1));

  // ---------- persistence across reload ----------
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 25000 });
  const meta = await page.locator('#titleRecords').innerText();
  t.ok('title archive survives reload', meta.includes('ARCHIVE 1/8 NOTES') && meta.includes('1/2 ECHOES'), meta);
  await startPlaying(page);
  await settle(page, 250);
  const fresh = await page.evaluate(() => ({
    taken: window.__game.world.interactables.notes.filter(n => n.taken).length,
    notesState: window.__game.stats.notes, lore: window.__game.lore.notes.length,
  }));
  t.ok('new run resets collectibles but keeps lore archive', fresh.taken === 0 && fresh.notesState === 0 && fresh.lore === 1, JSON.stringify(fresh));

  // ---------- doors ----------
  const doorInfo = await page.evaluate(() => {
    const g = window.__game, d = g.world.doorAtCell(4, 6);
    const before = d.open;
    const blocked = g.world.tryMove(d.x, d.z - 1.1, 0, 2.2, 0.42);
    g.setPos(d.x, d.z - 0.9); g.look(Math.PI, 0);
    return { before, blockedZ: blocked.z, dz: d.z };
  });
  t.ok('closed door blocks the player collider', doorInfo.blockedZ < doorInfo.dz, `z=${doorInfo.blockedZ} door.z=${doorInfo.dz}`);
  await waitPrompt(page, 'OPEN DOOR');
  t.ok('door prompt shows OPEN DOOR', (await page.locator('#prompt').innerText()).includes('OPEN DOOR'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.world.doorAtCell(4, 6).open === true, null, { timeout: 10000, polling: 60 }).catch(() => {});
  const opened = await page.evaluate(() => window.__game.world.doorAtCell(4, 6).open);
  t.ok('E opens the door', opened === true);
  await waitPrompt(page, 'CLOSE DOOR');
  t.ok('open door prompt shows CLOSE DOOR', (await page.locator('#prompt').innerText()).includes('CLOSE DOOR'));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => /Stand clear/.test(document.getElementById('message').textContent || ''), null, { timeout: 10000, polling: 60 }).catch(() => {});
  t.ok('standing in the doorway blocks closing', (await page.evaluate(() => window.__game.world.doorAtCell(4, 6).open)) === true && (await page.locator('#message').innerText()).includes('Stand clear'));
  const pass = await page.evaluate(() => {
    const g = window.__game, d = g.world.doorAtCell(4, 6);
    const res = g.world.tryMove(d.x, d.z - 1.1, 0, 2.2, 0.42);
    g.setPos(d.x, d.z - 1.7); g.look(Math.PI, 0);
    return res.z;
  });
  t.ok('open door lets the player pass', pass > doorInfo.dz + 0.3, `z=${pass}`);
  await waitPrompt(page, 'CLOSE DOOR');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => window.__game.world.doorAtCell(4, 6).open === false, null, { timeout: 10000, polling: 60 }).catch(() => {});
  t.ok('door can be closed when standing clear', (await page.evaluate(() => window.__game.world.doorAtCell(4, 6).open)) === false);

  t.eq('no console/page errors during hiding & lore suite', errors.length, 0);
  if (errors.length) t.note(errors.join(' | '));
  await context.close();
}
