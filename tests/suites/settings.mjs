// Wave 10 settings, accessibility, graphics toggles, difficulty and challenge
// modes. Exercises the real DOM controls and verifies the live systems react.
import { openApp, startPlaying, snap, settle, restartRun } from '../harness.mjs';

export default async function run({ t, browser, url }) {
  const { context, page, errors } = await openApp(browser, url);

  // ---- open panel from title ----
  await page.click('#btn-settings-title');
  await settle(page, 150);
  t.ok('settings panel opens from title', await page.evaluate(() => window.__game.settingsPanel.isOpen));
  t.ok('settings screen visible', await page.evaluate(() => !document.getElementById('screen-settings').classList.contains('hidden')));
  const controls = await page.evaluate(() => ['set-master', 'set-ambience', 'set-sfx', 'set-creature', 'set-sensitivity', 'set-postfx', 'set-reduced', 'set-subtitles', 'set-quality', 'set-shadows', 'set-difficulty', 'set-daily', 'set-nobatteries', 'set-speedrun', 'btn-settings-close'].filter(id => !document.getElementById(id)));
  t.ok('all required settings controls exist', controls.length === 0, controls.join(','));

  // ---- audio sliders ----
  await page.locator('#set-master').fill('40');
  await page.locator('#set-ambience').fill('50');
  await page.locator('#set-sfx').fill('30');
  await page.locator('#set-creature').fill('65');
  await page.locator('#set-sensitivity').fill('150');
  const afterSliders = await page.evaluate(() => ({
    s: { ...window.__game.settings }, vals: ['val-master', 'val-ambience', 'val-sfx', 'val-creature', 'val-sensitivity'].map(id => document.getElementById(id).textContent),
    stored: JSON.parse(localStorage.getItem('sublevelb.settings.v2')),
  }));
  t.ok('master slider updates setting and label', afterSliders.s.master === 0.4 && afterSliders.vals[0] === '40%', JSON.stringify(afterSliders.vals));
  t.ok('ambience/sfx/creature sliders update settings', afterSliders.s.ambience === 0.5 && afterSliders.s.sfx === 0.3 && afterSliders.s.creature === 0.65);
  t.ok('sensitivity slider updates setting and label', afterSliders.s.sensitivity === 1.5 && afterSliders.vals[4] === '150%');
  t.ok('settings persisted to localStorage key', afterSliders.stored && afterSliders.stored.master === 0.4 && afterSliders.stored.sensitivity === 1.5);

  // ---- accessibility checkboxes ----
  await page.locator('#set-reduced').check();
  await page.locator('#set-postfx').uncheck();
  const ax = await page.evaluate(() => ({
    reduced: !!window.__game.settings.reducedFlashing, calm: window.__game.postfx.calm,
    bodyClass: document.body.classList.contains('reduced-flash'),
    h1Anim: getComputedStyle(document.querySelector('h1')).animationName,
    deadAnim: getComputedStyle(document.querySelector('#screen-dead h2')).animationName,
    postfx: window.__game.postfx.enabled,
  }));
  t.ok('reduced flashing applies body class and postfx calm uniform', ax.reduced && ax.calm && ax.bodyClass);
  t.ok('reduced flashing disables title/death pulse animations', ax.h1Anim === 'none' && ax.deadAnim === 'none', `${ax.h1Anim}/${ax.deadAnim}`);
  t.ok('postfx toggle disables composer pass', ax.postfx === false);
  t.ok('postfx pass order is RenderPass → grade → OutputPass', JSON.stringify(await page.evaluate(() => window.__game.postfx.passOrder())) === JSON.stringify(['RenderPass', 'ShaderPass', 'OutputPass']));

  // ---- close and start ----
  await page.click('#btn-settings-close');
  t.ok('close button closes settings panel', !(await page.evaluate(() => window.__game.settingsPanel.isOpen)));
  await startPlaying(page);
  await settle(page, 250);
  const audio0 = await page.evaluate(() => window.__game.audio.debug());
  t.ok('audio engine initialised after start click', audio0.ready === true);
  t.approx('master bus follows master setting', audio0.master, 0.4, 0.08);
  t.approx('ambience bus follows setting', audio0.busAmb, 0.5, 0.08);
  t.approx('sfx bus follows setting', audio0.busSfx, 0.3, 0.08);
  t.approx('creature bus follows setting', audio0.busEnt, 0.65, 0.08);

  // postfx off → composer disabled, re-enable
  await page.evaluate(() => window.__game.setSetting('postfx', true));
  t.ok('post-processing can be re-enabled live', (await snap(page)).postfx.enabled === true);
  await page.evaluate(() => window.__game.setSetting('postfx', false));
  t.ok('post-processing disabled again', (await snap(page)).postfx.enabled === false);
  await page.evaluate(() => window.__game.setSetting('postfx', true));

  // live subtitle check (subtitles default on)
  await page.evaluate(() => window.__game.forceEvent('whisper'));
  // Wait for the director tick rather than a fixed delay: a software-GL frame
  // hitch (e.g. after re-enabling the post-FX composer) can exceed 350 ms.
  await page.waitForFunction(() => window.__game.director.lastEvent === 'whisper', null, { timeout: 5000, polling: 50 }).catch(() => {});
  const subOn = await page.evaluate(() => ({ last: window.__game.director.lastEvent, txt: document.getElementById('subtitle').textContent, cls: document.getElementById('subtitle').className }));
  t.eq('forced whisper event executes', subOn.last, 'whisper');
  t.ok('subtitle appears for audio cue when enabled', subOn.cls.includes('show') && /Whispering/.test(subOn.txt), JSON.stringify(subOn));
  await page.evaluate(() => window.__game.setSetting('subtitles', false));
  const subOffNow = await page.evaluate(() => document.getElementById('subtitle').className);
  t.ok('disabling subtitles hides current caption', !subOffNow.includes('show'));
  await page.evaluate(() => window.__game.forceEvent('lights'));
  await page.waitForFunction(() => window.__game.director.lastEvent === 'lights', null, { timeout: 5000, polling: 50 }).catch(() => {});
  const subOff = await page.evaluate(() => ({ last: window.__game.director.lastEvent, cls: document.getElementById('subtitle').className }));
  t.eq('second forced event executes', subOff.last, 'lights');
  t.ok('no subtitle appears while subtitles disabled', !subOff.cls.includes('show'));

  // ---- graphics toggles (real pause → settings path, pointer lock released) ----
  await page.evaluate(() => window.__game.pause());
  await page.waitForFunction(() => window.__game.state === 'paused', null, { timeout: 5000 });
  t.ok('pause screen shows settings entry point', await page.evaluate(() => !document.getElementById('screen-pause').classList.contains('hidden') && !!document.getElementById('btn-settings-pause')));
  await page.click('#btn-settings-pause');
  await settle(page, 150);
  t.ok('settings open over the pause screen', await page.evaluate(() => window.__game.settingsPanel.isOpen && !document.getElementById('screen-settings').classList.contains('hidden')));
  await page.locator('#set-quality').selectOption('low');
  const qLow = await page.evaluate(() => ({ ratio: renderer.getPixelRatio(), size: renderer.domElement.width }));
  t.ok('low render quality lowers pixel ratio to 0.75', Math.abs(qLow.ratio - 0.75) < 0.01, `ratio=${qLow.ratio}`);
  await page.locator('#set-quality').selectOption('medium');
  const qMed = await page.evaluate(() => renderer.getPixelRatio());
  t.ok('medium quality restores 1.0 pixel ratio', Math.abs(qMed - 1) < 0.01, `ratio=${qMed}`);
  await page.locator('#set-shadows').selectOption('off');
  const shOff = await page.evaluate(() => ({ en: renderer.shadowMap.enabled, cast: window.__game.flashlight.castShadow }));
  t.ok('shadow quality off disables shadow map and flashlight shadows', shOff.en === false && shOff.cast === false);
  await page.locator('#set-shadows').selectOption('low');
  const shLow = await page.evaluate(() => ({ en: renderer.shadowMap.enabled, size: window.__game.flashlight.shadow.mapSize.x, cast: window.__game.flashlight.castShadow }));
  t.ok('shadow quality low enables 512 shadow map', shLow.en && shLow.cast && shLow.size === 512, JSON.stringify(shLow));
  await page.locator('#set-shadows').selectOption('high');
  const shHigh = await page.evaluate(() => window.__game.flashlight.shadow.mapSize.x);
  t.eq('shadow quality high sets 1024 shadow map', shHigh, 1024);

  // ---- difficulty + challenge options (snapshotted on next run) ----
  await page.locator('#set-difficulty').selectOption('nightmare');
  await page.locator('#set-daily').check();
  await page.locator('#set-nobatteries').check();
  await page.locator('#set-speedrun').check();
  await page.click('#btn-settings-close');
  await settle(page, 150);
  t.ok('closing settings returns to the pause screen', await page.evaluate(() => !window.__game.settingsPanel.isOpen && window.__game.state === 'paused' && !document.getElementById('screen-pause').classList.contains('hidden')));
  await page.evaluate(() => window.__game.resume());
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 5000 });
  await settle(page, 200);
  const nr = await restartRun(page);
  t.eq('restart snapshots difficulty', nr.difficulty, 'nightmare');
  t.ok('daily seed mode snapshots with a numeric seed', nr.mode.dailySeed && nr.seed > 20000000, `seed=${nr.seed}`);
  t.ok('no-batteries mode removes all pickups', nr.mode.noBatteries && await page.evaluate(() => window.__game.world.interactables.batteries.every(b => b.taken)));
  t.ok('nightmare starts with lower battery (72%)', nr.battery > 70 && nr.battery <= 72, `battery=${nr.battery}`);
  const spd = await page.evaluate(() => window.__game.entity.speedScale);
  t.approx('nightmare applies entity speed scale', spd, 1.15, 0.001);
  const seed1 = nr.seed;
  const seed2 = (await restartRun(page)).seed;
  t.eq('daily seed is deterministic for the same day', seed2, seed1);

  // reduced flashing death path: no camera shake
  await page.evaluate(() => window.__game.die());
  const dieNow = await page.evaluate(() => ({ shake: document.getElementById('c').classList.contains('shake'), face: document.getElementById('face').classList.contains('active') }));
  t.ok('reduced-flash death does not shake the canvas', dieNow.shake === false);
  t.ok('reduced-flash death still shows the face', dieNow.face === true);
  await page.waitForFunction(() => window.__game.state === 'dead', null, { timeout: 8000 });
  await page.click('#btn-retry');
  await page.waitForFunction(() => window.__game.state === 'playing', null, { timeout: 10000 });
  await settle(page, 250);

  // result badges for challenge run
  await page.evaluate(() => window.__game.win());
  await page.waitForFunction(() => !document.getElementById('screen-win').classList.contains('hidden'), null, { timeout: 8000 });
  const badges = await page.locator('#winBadges').innerText();
  t.ok('win badges show nightmare + daily + no batteries + speedrun', ['NIGHTMARE', 'DAILY #', 'NO BATTERIES', 'SPEEDRUN'].every(x => badges.includes(x)), badges.replace(/\n/g, ' '));

  // ---- persistence across reload ----
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.state === 'title', null, { timeout: 25000 });
  const persisted = await page.evaluate(() => ({ ...window.__game.settings }));
  t.ok('settings survive a reload', persisted.master === 0.4 && persisted.sensitivity === 1.5 && persisted.difficulty === 'nightmare' && persisted.speedrun === true && persisted.reducedFlashing === true);
  await page.evaluate(() => window.__game.settingsPanel.open());
  const synced = await page.evaluate(() => ({ master: document.getElementById('set-master').value, diff: document.getElementById('set-difficulty').value, reduced: document.getElementById('set-reduced').checked, speed: document.getElementById('set-speedrun').checked }));
  t.ok('panel syncs persisted values on open', synced.master === '40' && synced.diff === 'nightmare' && synced.reduced === true && synced.speed === true, JSON.stringify(synced));
  await page.evaluate(() => window.__game.settingsPanel.close());

  // ---- keyboard operation inside the open panel ----
  await page.click('#btn-settings-title');
  await settle(page, 150);
  await page.locator('#set-master').focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await settle(page, 100);
  const kbSlider = await page.evaluate(() => ({
    value: document.getElementById('set-master').value,
    label: document.getElementById('val-master').textContent,
    setting: window.__game.settings.master,
    active: document.activeElement.id,
  }));
  t.ok('arrow keys adjust the focused range slider while settings is open',
    kbSlider.value === '5' && kbSlider.label === '5%' && Math.abs(kbSlider.setting - 0.05) < 1e-6 && kbSlider.active === 'set-master',
    JSON.stringify(kbSlider));
  await page.locator('#set-subtitles').focus();
  const subBeforeKey = await page.evaluate(() => ({ checked: document.getElementById('set-subtitles').checked, setting: window.__game.settings.subtitles }));
  await page.keyboard.press('Space');
  await settle(page, 100);
  const subAfterKey = await page.evaluate(() => ({ checked: document.getElementById('set-subtitles').checked, setting: window.__game.settings.subtitles }));
  t.ok('Space toggles the focused checkbox while settings is open',
    subAfterKey.checked === !subBeforeKey.checked && subAfterKey.setting === !subBeforeKey.setting,
    JSON.stringify({ before: subBeforeKey, after: subAfterKey }));
  await page.locator('#set-master').focus();
  await page.keyboard.press('Tab');
  await settle(page, 100);
  const tabTarget = await page.evaluate(() => document.activeElement.id);
  t.eq('Tab moves focus between settings controls', tabTarget, 'set-ambience');

  t.eq('no console/page errors during settings suite', errors.length, 0);
  if (errors.length) t.note(errors.join(' | '));
  await context.close();
}
