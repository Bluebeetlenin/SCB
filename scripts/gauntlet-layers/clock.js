// Odd clocks and time zones: the edges of the date line, midnight, a leap day, a phone set a day wrong.
const { chromium } = require('playwright'); const L = require('./lib');
const cases = [['UTC+14', 'Pacific/Kiritimati'], ['UTC-11', 'Pacific/Pago_Pago'], ['just before midnight, new year', 'UTC', '2027-12-31T23:59:58'], ['leap day', 'Europe/London', '2028-02-29T12:00:00'], ['phone a day slow', 'UTC', new Date(Date.now() - 86400000).toISOString()], ['phone a year fast', 'UTC', new Date(Date.now() + 31536000000).toISOString()]];
(async () => {
  const b = await chromium.launch();
  for (const [name, timezoneId, at] of cases) {
    const { p, ctx, errs } = await L.openApp(b, { context: { timezoneId }, init: at ? page => page.clock.setFixedTime(new Date(at)) : undefined });
    await L.openChat(p, 'dm_1111_2222'); await p.fill('#msg-input', 'sent at an odd time'); await p.evaluate(() => sendMsg()); await p.waitForTimeout(700);
    const r = await p.evaluate(() => ({ text: document.getElementById('messages-wrap').innerText, all: document.body.innerText }));
    L.ok(!errs.length && /sent at an odd time/.test(r.text) && !/Invalid Date|NaN/.test(r.all), name, errs[0] || (/Invalid Date|NaN/.exec(r.all) || ['message not shown'])[0]);
    await ctx.close();
  }
  await b.close(); L.done();
})().catch(L.crash);
