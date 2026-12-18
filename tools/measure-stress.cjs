// Stresstest-Messung im Browser (Prompt 25), braucht Playwright mit Chromium.
// Aufruf: node tools/measure-stress.cjs <name> [Sekunden]  → /tmp/kobold-messung-<name>.json
// Misst die Stresstest-Szene in drei Fällen (Desktop; Mittelklasse = CPU 4× langsamer;
// altes Handy = CPU 6× langsamer + Grafik «Sparsam»). Zeichenzeit inkl. Rasterung
// (PERF.syncDraw). Ohne GPU gerechnet: die Werte sind strenger als auf echten Handys.
const { chromium } = require('playwright');
const path = require('path'); const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.woff2': 'font/woff2', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const label = process.argv[2] || 'run';
const SECONDS = Number(process.argv[3] || 10);
const CASES = [
  { name: 'Desktop 1280×720 @2x, hoch, CPU 1×', vp: { width: 1280, height: 720 }, dpr: 2, quality: 'hoch', cpu: 1 },
  { name: 'Handy 844×390 @3x, hoch, CPU 4× (Mittelklasse 2021)', vp: { width: 844, height: 390 }, dpr: 3, quality: 'hoch', cpu: 4, touch: true },
  { name: 'Handy 667×375 @2x, sparsam, CPU 6× (iPhone 8 / alt)', vp: { width: 667, height: 375 }, dpr: 2, quality: 'sparsam', cpu: 6, touch: true },
];
(async () => {
  const b = await chromium.launch();
  const results = [];
  for (const c of CASES) {
    const ctx = await b.newContext({ viewport: c.vp, deviceScaleFactor: c.dpr, hasTouch: !!c.touch });
    await ctx.route('http://kobold.test/**', (route) => {
      let u = new URL(route.request().url()).pathname; if (u.endsWith('/')) u += 'index.html';
      const f = path.join(ROOT, decodeURIComponent(u));
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
      route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } });
    });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const t0 = Date.now();
    await p.goto('http://kobold.test/');
    await p.waitForFunction(() => window.koboldRaid && window.koboldRaid.scenes.current);
    const bootMs = Date.now() - t0;
    await p.evaluate(async (q) => {
      localStorage.setItem('koboldraid.settings', JSON.stringify({ shake: true, numbers: false, quality: q, leftHanded: false }));
      const s = await import('/src/ui/settings.js'); s.SETTINGS.quality = q;
      window.dispatchEvent(new Event('resize'));
      const k = window.koboldRaid.scenes; k.overlay = null; k.go('stress');
    }, c.quality);
    await p.waitForTimeout(800);
    const cdp = await ctx.newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: c.cpu });
    await p.evaluate(() => window.koboldRaid.scenes.current.start());
    await p.waitForTimeout(3000); // Truppen absetzen lassen
    await p.evaluate(() => { window.koboldRaid.perf.syncDraw = true; window.koboldRaid.perf.beginRun(); });
    await p.waitForTimeout(SECONDS * 1000);
    const r = await p.evaluate(() => {
      const s = window.koboldRaid.scenes.current;
      return { ...window.koboldRaid.perf.endRun(), troopsNow: s.battle.troops.length, canvasW: document.getElementById('game').width };
    });
    await p.screenshot({ path: `/tmp/kobold-messung-${label}-${results.length}.png` });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    results.push({ case: c.name, bootMs, ...r, errors: errs.slice(0, 3) });
    console.log(c.name, JSON.stringify(results.at(-1)));
    await ctx.close();
  }
  fs.writeFileSync(`/tmp/kobold-messung-${label}.json`, JSON.stringify(results, null, 1));
  await b.close();
})();
