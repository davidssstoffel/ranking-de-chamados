// E2E: fotos PNG sem fundo no pódio + histórico de ultrapassagens (com aviso ao vivo).
import puppeteer from 'puppeteer-core';
const B = 'http://localhost:4123';
const DIR = process.env.RECORTES || '/tmp/e2e/recortes';
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const page = async () => { const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); return p; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const waitText = (p, t, timeout = 10000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout, polling: 300 }, t);
const setVal = (p, sel, v) => p.evaluate((sel, v) => { const el = document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, sel, v);
const clickText = (p, t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].filter(b => b.innerText.trim().startsWith(t)).pop(); if (!el) throw new Error('botão: ' + t); el.click(); }, t);

const a = await page();
await a.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
const people = [['Maria', 'ana'], ['João', 'bruno'], ['Pedro', 'diego'], ['Carla', 'carla'], ['Elisa', 'elisa']];
for (const [name, file] of people) {
  await clickText(a, 'Adicionar participante');
  await a.waitForSelector('#rk-name');
  await setVal(a, '#rk-name', name);
  const input = await a.$('[data-cutout-input]');
  await input.uploadFile(DIR + '/' + file + '.png');
  await a.waitForSelector('[data-cutout-preview]', { timeout: 10000 });
  await clickText(a, 'Salvar');
  await waitText(a, 'Participante adicionado');
  await a.waitForFunction(() => !document.querySelector('#rk-name'), { polling: 200 });
}
ok((await a.$$('[data-participante]')).length === 5, '5 participantes com foto PNG sem fundo');
const plus = async (name, n) => { for (let i = 0; i < n; i++) { await a.click(`[aria-label="Somar 1 para ${name}"]`); await sleep(120); } };
await plus('João', 2);
await plus('Maria', 3);   // Maria ultrapassa João
await plus('Pedro', 1);
await sleep(400);

const r = await page();
await r.goto(B + '/ranking/', { waitUntil: 'networkidle0' });
await waitText(r, 'Ultrapassagens');
ok(!(await r.$('[data-feed]')), 'painel de ultrapassagens começa escondido');
const rows = await r.$$eval('[data-destaque]', (els) => els.map((e) => e.innerText));
ok(rows.some((t) => t.includes('Ultrapassou João e assumiu a liderança!')), 'destaque na frente do nome: ' + rows.join(' | '));
// Na primeira carga depois de um build, o clique pode chegar antes da página ficar pronta: tenta de novo.
for (let i = 0; i < 5 && !(await r.$('[data-feed]')); i++) {
  await r.click('[aria-label="Ver ultrapassagens"]');
  await r.waitForSelector('[data-feed]', { timeout: 3000 }).catch(() => {});
}
await r.waitForSelector('[data-feed]');
const feed = await r.$eval('[data-feed]', (e) => e.innerText);
ok(feed.includes('Maria ultrapassou João e assumiu a liderança!'), 'histórico: Maria ultrapassou João e assumiu a liderança');
ok(feed.includes('João caiu para 2º lugar.'), 'histórico: João caiu para 2º lugar');
ok(feed.includes('João abriu o placar da semana!'), 'histórico: abriu o placar');
// Foto do pódio: sem círculo e sem borda
const podiumImgs = await r.$$eval('img', (imgs) => imgs.filter(i => i.clientHeight > 100).map(i => { const cs = getComputedStyle(i); return { r: cs.borderRadius, b: cs.borderTopWidth, h: i.clientHeight, natural: i.naturalWidth }; }));
ok(podiumImgs.length === 3 && podiumImgs.every(x => x.r === '0px' && x.b === '0px' && x.natural > 0), 'pódio mostra as 3 fotos sem fundo, sem círculo e sem borda: ' + JSON.stringify(podiumImgs));
ok(!!(await r.$('[aria-label="Coroa do líder"]')), 'coroa continua sobre o 1º');
await r.screenshot({ path: 'tests/e2e/capturas/rk2-painel-aberto.png' });
await r.click('[aria-label="Fechar"]'); await sleep(300);
ok(!(await r.$('[data-feed]')), 'botão Fechar esconde as ultrapassagens');
await r.screenshot({ path: 'tests/e2e/capturas/rk2-semana.png' });
const lista = await r.$$eval('[data-avatar-lista="recorte"]', (imgs) => imgs.map((i) => { const cs = getComputedStyle(i); const p = getComputedStyle(i.parentElement); return { fit: cs.objectFit, r: cs.borderRadius, b: cs.borderTopWidth, bg: cs.backgroundColor, pbg: p.backgroundColor, h: i.clientHeight }; }));
ok(lista.length === 5 && lista.every((x) => x.fit === 'contain' && x.r === '0px' && x.b === '0px' && x.bg === 'rgba(0, 0, 0, 0)' && x.pbg === 'rgba(0, 0, 0, 0)' && x.h >= 56), 'lista: foto sem fundo inteira, sem círculo, sem borda e sem cor de fundo: ' + JSON.stringify(lista[0]));
const fim = await r.evaluate(() => { const li = [...document.querySelectorAll('ol li')]; return Math.round(li[li.length - 1].getBoundingClientRect().bottom); });
ok(fim <= 800, '5 linhas cabem em 1280×800 com o pódio maior (fim ' + fim + 'px)');

// Ultrapassagem ao vivo: Pedro fecha 5 e assume a liderança
await a.bringToFront(); await plus('Pedro', 5); await sleep(600); await r.bringToFront();
await r.waitForSelector('[data-aviso-ultrapassagem]', { timeout: 10000, polling: 300 }).then(() => ok(true, 'aviso em destaque aparece na hora da ultrapassagem')).catch(() => ok(false, 'aviso em destaque aparece na hora da ultrapassagem'));
const aviso = await r.$eval('[data-aviso-ultrapassagem]', (e) => e.innerText).catch(() => '');
ok(aviso.includes('Pedro ultrapassou Maria e assumiu a liderança!'), 'aviso: ' + aviso);
await sleep(700);
await r.screenshot({ path: 'tests/e2e/capturas/rk2-aviso.png' });
await a.bringToFront(); await plus('João', 2); await sleep(600); await r.bringToFront(); await sleep(800);
await r.click('[aria-label="Ver ultrapassagens"]'); await r.waitForSelector('[data-feed]');
const feed2 = await r.$eval('[data-feed]', (e) => e.innerText);
await r.click('[aria-label="Fechar"]');
ok(/João fechou 2 chamados e subiu uma posição/.test(feed2), 'histórico: "João fechou 2 chamados e subiu uma posição"');
// Admin também mostra o histórico
await a.bringToFront(); await sleep(400);
const hist = await a.$eval('[data-historico]', (e) => e.innerText);
ok(hist.includes('Pedro ultrapassou Maria'), 'histórico aparece no /admin');

// Sexta 18:00 (mesma semana): parabéns com a foto sem fundo
const s = await page();
await s.goto(B + '/ranking/?agora=2026-11-27T18:00', { waitUntil: 'networkidle0' });
await waitText(s, 'Parabéns, Pedro!');
const big = await s.$$eval('img', (imgs) => imgs.map(i => ({ h: i.clientHeight, r: getComputedStyle(i).borderRadius })).filter(x => x.h > 200));
ok(big.length === 1 && big[0].r === '0px', 'parabéns de sexta com a foto sem fundo grande e coroa');
ok(!!(await s.$('[aria-label="Coroa do vencedor"]')), 'coroa no vencedor');
await sleep(900);
await s.screenshot({ path: 'tests/e2e/capturas/rk2-sexta.png' });
console.log('errors:', JSON.stringify(errors));
ok(errors.length === 0, 'sem erros no console');
await b.close();
