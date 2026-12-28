// A long session: many chat switches, then check that timers, page elements and memory have not piled up.
const { chromium } = require('playwright'); const L = require('./lib');
(async () => {
  const b = await chromium.launch();
  const { p, ctx, errs } = await L.openApp(b, { init: page => page.addInitScript(() => { window.__timers = new Set(); const set = window.setInterval, clear = window.clearInterval; window.setInterval = (...a) => { const id = set(...a); __timers.add(id); return id; }; window.clearInterval = id => { __timers.delete(id); clear(id); }; }) });
  const cdp = await ctx.newCDPSession(p);
  const cycle = n => p.evaluate(async n => { for (let i = 0; i < n; i++) { openChat(convoByKey(i % 2 ? 'grp_one' : 'dm_1111_2222')); await new Promise(r => setTimeout(r, 60)); if (i % 10 === 0) { showSettings(); hideAll(); renderSidebar(); } } }, n);
  const measure = async () => { await p.waitForTimeout(1500); await cdp.send('HeapProfiler.collectGarbage'); return { heap: (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576, listeners: (await cdp.send('Memory.getDOMCounters')).jsEventListeners, nodes: (await cdp.send('Memory.getDOMCounters')).nodes, timers: await p.evaluate(() => __timers.size) }; };
  await cycle(20); const start = await measure(); await cycle(200); const end = await measure();
  const show = k => Math.round(start[k]) + ' -> ' + Math.round(end[k]);
  L.ok(end.timers <= start.timers + 1, 'repeating timers do not pile up (' + show('timers') + ')');
  L.ok(end.nodes < start.nodes * 1.3 + 200, 'page elements stay level (' + show('nodes') + ')');
  L.ok(end.listeners < start.listeners * 1.3 + 50, 'event listeners stay level (' + show('listeners') + ')');
  L.ok(end.heap < start.heap + 20, 'memory stays level (' + show('heap') + ' MB)');
  L.ok(!errs.length, 'no script errors over 200 switches', errs[0]);
  await b.close(); L.done();
})().catch(L.crash);
