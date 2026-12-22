// Test runner: executes every suite against the built bundle and prints exact
// pass/fail counts. Usage: node tests/run.mjs [suite ...]
import { Checker, startServer, launchBrowser, closeOpenContexts } from './harness.mjs';

const ALL = [
  ['director-unit', './suites/director_unit.mjs'],
  ['core', './suites/core.mjs'],
  ['settings-accessibility', './suites/settings.mjs'],
  ['hide-lore', './suites/hide_lore.mjs'],
  ['director-entity-audio', './suites/director_ai.mjs'],
  ['performance', './suites/perf.mjs'],
  ['wave11-release', './suites/wave11.mjs'],
  ['production', './suites/production.mjs'],
];
const wanted = process.argv.slice(2);
const suites = wanted.length ? ALL.filter(([n]) => wanted.includes(n)) : ALL;

const t = new Checker();
const PORT = Number(process.env.TEST_PORT || 5210);
const { srv, url } = await startServer(PORT);
const browser = await launchBrowser();
const t0 = Date.now();
try {
  for (const [name, file] of suites) {
    t.begin(name);
    const s0 = Date.now();
    console.log(`▶ ${name}`);
    const mod = await import(file);
    try {
      await mod.default({ t, browser, url, port: PORT });
    } catch (e) {
      t.ok(`${name} suite completed without throwing`, false, (e && e.stack ? e.stack.split('\n').slice(0, 4).join(' ') : String(e)));
    }
    await closeOpenContexts();
    const b = t.bySuite[name];
    console.log(`  ${name}: ${b.passed} passed, ${b.failed} failed (${((Date.now() - s0) / 1000).toFixed(1)}s)`);
  }
} finally {
  await closeOpenContexts();
  await browser.close().catch(() => {});
  srv.kill();
}
console.log('\n================ TEST SUMMARY ================');
for (const [name] of suites) {
  const b = t.bySuite[name];
  console.log(`  ${name.padEnd(24)} ${String(b.passed).padStart(3)} passed  ${String(b.failed).padStart(2)} failed`);
}
console.log(`  TOTAL ${t.passed} passed, ${t.failed} failed in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
if (t.failures.length) { console.log('\nFAILURES:'); for (const f of t.failures) console.log('  - ' + f); }
console.log(JSON.stringify({ passed: t.passed, failed: t.failed, suites: t.bySuite }));
process.exit(t.failed ? 1 : 0);
