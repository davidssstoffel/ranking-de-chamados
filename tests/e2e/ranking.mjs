// E2E do ranking: admin (participantes, +1/−1, total), /ranking, alternância no /painel.
import puppeteer from 'puppeteer-core';
const B = 'http://localhost:4123';
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const page = async () => { const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); return p; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const waitText = (p, t, timeout = 10000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout, polling: 300 }, t);
const setVal = (p, sel, v) => p.evaluate((sel, v) => { const el = document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, sel, v);
const clickText = (p, t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].filter(b => b.innerText.trim().startsWith(t)).pop(); if (!el) throw new Error('botão: ' + t); el.click(); }, t);
const score = (p, name) => p.$eval(`[data-participante="${name}"] [data-placar]`, (e) => e.textContent.trim());

const a = await page();
await a.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
await waitText(a, 'Adicione os participantes');
ok(true, 'admin do ranking abre vazio com instrução');
for (const name of ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa']) {
  await clickText(a, 'Adicionar participante');
  await a.waitForSelector('#rk-name');
  await setVal(a, '#rk-name', name);
  await clickText(a, 'Salvar');
  await waitText(a, 'Participante adicionado');
  await a.waitForFunction(() => !document.querySelector('#rk-name'));
}
ok((await a.$$('[data-participante]')).length === 5, '5 participantes cadastrados');
await clickText(a, 'Adicionar participante');
await setVal(a, '#rk-name', 'ana');
await clickText(a, 'Salvar');
await waitText(a, 'Já existe um participante');
ok(true, 'nome repetido é recusado');
await a.keyboard.press('Escape'); await sleep(300);
const plus = async (name, n) => { for (let i = 0; i < n; i++) { await a.click(`[aria-label="Somar 1 para ${name}"]`); await sleep(120); } };
await plus('Bruno', 3); await plus('Ana', 2); await plus('Carla', 1);
await sleep(500);
ok(await score(a, 'Bruno') === '3' && await score(a, 'Ana') === '2', '+1 soma o placar (Bruno 3, Ana 2)');
await a.click('[aria-label="Tirar 1 de Bruno"]'); await sleep(400);
ok(await score(a, 'Bruno') === '2', '−1 tira do placar');
await a.click('[aria-label="Digitar o total de Ana"]');
await a.waitForSelector('[aria-label="Total de Ana"]');
await setVal(a, '[aria-label="Total de Ana"]', '10');
await clickText(a, 'Salvar'); await sleep(500);
ok(await score(a, 'Ana') === '10', 'total digitado vira o placar (Ana 10)');

const r = await page();
await r.goto(B + '/ranking/', { waitUntil: 'networkidle0' });
await waitText(r, 'Ranking de chamados');
const order = await r.$$eval('ol li', (lis) => lis.map((li) => li.innerText.replace(/\s+/g, ' ').trim()));
ok(/^1º .*Ana.* 10$/.test(order[0]) && /^2º .*Bruno.* 2$/.test(order[1]), 'ranking ordena: 1º Ana 10, 2º Bruno 2 — ' + order.slice(0, 2).join(' | '));
ok(!!(await r.$('[aria-label="Coroa do líder"]')), 'líder ganha a coroa');
await r.screenshot({ path: 'tests/e2e/capturas/rk-real.png' });
// atualização "em tempo real" (outra aba)
await a.bringToFront(); await plus('Carla', 12); await sleep(800); await r.bringToFront();
await r.waitForFunction(() => document.querySelector('ol li') && document.querySelector('ol li').innerText.includes('Carla'), { timeout: 8000, polling: 300 })
  .then(() => ok(true, 'ranking atualiza sozinho quando lança no admin (Carla assume a liderança)'))
  .catch(() => ok(false, 'ranking atualiza sozinho quando lança no admin'));

// O /painel agora é só o ranking
const pn = await page();
await pn.bringToFront();
await pn.goto(B + '/painel/', { waitUntil: 'networkidle0' });
await waitText(pn, 'Carla');
const painelTxt = await pn.evaluate(() => document.body.innerText);
ok(!painelTxt.includes('Agenda de hoje') && !/Compromisso/i.test(painelTxt), 'painel mostra o ranking direto, sem agenda nem calendário');
await pn.screenshot({ path: 'tests/e2e/capturas/rk-painel.png' });
const r404 = await pn.goto(B + '/admin/compromissos/', { waitUntil: 'networkidle0' });
ok(new URL(pn.url()).pathname === '/admin/', 'endereço antigo /admin/compromissos leva ao início do admin');

await a.bringToFront(); await a.setViewport({ width: 1280, height: 1000 }); await a.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' }); await sleep(500); await a.screenshot({ path: 'tests/e2e/capturas/rk-admin.png' });
const s = await page();
await s.goto(B + '/admin/', { waitUntil: 'networkidle0' });
ok(await s.evaluate(() => [...document.querySelectorAll('nav a')].some(a => a.innerText.includes('Ranking'))), 'menu do admin tem Ranking');
ok(!(await s.evaluate(() => [...document.querySelectorAll('nav a')].some(a => /Compromissos|Outlook/.test(a.innerText)))), 'menu do admin sem Compromissos/Outlook');
console.log('errors:', JSON.stringify(errors));
ok(errors.length === 0, 'sem erros no console');
await b.close();
