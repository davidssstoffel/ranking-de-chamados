// E2E da gamificação: emblemas ao vivo, notificação, perfil (desktop e celular), admin, auditoria.
import puppeteer from 'puppeteer-core';
const B = 'http://localhost:4123';
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const page = async (w = 1280, h = 800) => { const p = await b.newPage(); await p.setViewport({ width: w, height: h }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); return p; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const waitText = (p, t, timeout = 10000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout, polling: 300 }, t);
const setVal = (p, sel, v) => p.evaluate((sel, v) => { const el = document.querySelector(sel); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, sel, v);
const clickText = (p, t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].filter(b => b.innerText.trim().startsWith(t)).pop(); if (!el) throw new Error('botão: ' + t); el.click(); }, t);

const a = await page();
await a.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
for (const n of ['Ana', 'Bruno', 'Carla']) {
  await clickText(a, 'Adicionar participante'); await a.waitForSelector('#rk-name'); await setVal(a, '#rk-name', n); await clickText(a, 'Salvar'); await waitText(a, 'Participante adicionado'); await a.waitForFunction(() => !document.querySelector('#rk-name'), { polling: 200 });
}
// Tela do ranking aberta (para ver a notificação ao vivo)
const r = await page();
await r.goto(B + '/ranking/', { waitUntil: 'networkidle0' });
await waitText(r, 'Ranking de chamados');
// Antes do fim do expediente ninguém tem emblema; depois dele, quem não fechou nada ganha "Fantasma" (correto).
const ind0 = await r.$$eval('[data-indicadores]', (els) => els.map((e) => e.innerText));
ok(!(await r.$('[data-nivel]')) && ind0.every((t) => !/Nv \d/.test(t) && (t.trim() === '' || /Fantasma/.test(t))), 'sem chamados hoje: nenhuma tag de nível ao lado dos nomes' + (ind0.length ? ' (' + ind0.join(', ') + ')' : ''));
// Ana fecha 3 em seguida → Dinossauro + The Flash
await a.bringToFront();
for (let i = 0; i < 3; i++) { await a.click('[aria-label="Somar 1 para Ana"]'); await sleep(150); }
await r.bringToFront();
await r.waitForSelector('[data-conquista-desbloqueada]', { timeout: 10000, polling: 300 }).then(() => ok(true, 'notificação "CONQUISTA DESBLOQUEADA!" aparece ao vivo')).catch(() => ok(false, 'notificação de conquista ao vivo'));
const toast = await r.$eval('[data-conquista-desbloqueada]', (e) => e.innerText).catch(() => '');
ok(/Ana · (Dinossauro da TI|The Flash da TI|Juninho|Fantasma)/.test(toast), 'notificação: ' + toast.replace(/\s+/g, ' ').slice(0, 90));
await sleep(700);
await r.screenshot({ path: '/tmp/shots/gam-toast.png' });
const ind = await r.$$eval('[data-indicadores]', (els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
ok(ind.length > 0 && ind.every((t) => !/Nv \d/.test(t)) && ind.some((t) => /Dinossauro da TI|The Flash da TI/.test(t)), 'ao lado do nome: só o emblema do dia com o nome: ' + ind.join(' | '));
// Perfil
await r.click('[aria-label="Perfil de Ana"]');
await r.waitForSelector('[data-perfil]');
const fechados = await r.$eval('[data-estat="Chamados fechados"]', (e) => e.innerText);
ok(fechados === '3', 'perfil: 3 chamados fechados');
const perfilTxt = await r.$eval('[data-perfil]', (e) => e.innerText);
ok(perfilTxt.includes('The Flash da TI') && perfilTxt.includes('Dinossauro da TI'), 'perfil: emblemas de hoje (Dinossauro e The Flash)');
for (const t of ['Emblemas diários', 'Galeria de medalhas', 'Histórico']) {
  await r.evaluate((t) => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.includes(t)).click(), t); await sleep(250);
}
const hist = await r.$eval('[data-perfil]', (e) => e.innerText);
ok(hist.includes('The Flash da TI'), 'aba Histórico lista as conquistas');
await r.evaluate(() => [...document.querySelectorAll('[role=tab]')].find((x) => x.innerText.includes('Galeria')).click()); await sleep(250);
ok((await r.$$('[data-status="bloqueada"]')).length > 10, 'galeria mostra medalhas bloqueadas (com cadeado)');
await r.click('[data-conquista="fenix"]'); await sleep(250);
ok((await r.$eval('[data-detalhe]', (e) => e.innerText)).includes('Bloqueada'), 'tocar numa medalha mostra nome, critério, raridade e status');
await r.click('[aria-label="Fechar"]'); await sleep(300);
ok(!(await r.$('[data-perfil]')), 'perfil fecha');

// Celular
const m = await page(390, 844);
await m.goto(B + '/ranking/', { waitUntil: 'networkidle0' });
await waitText(m, 'Ana');
await m.click('[aria-label="Perfil de Ana"]');
await m.waitForSelector('[data-perfil]');
const box = await m.$eval('[data-perfil]', (e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, l: r.left }; });
ok(box.w <= 390 && box.l >= 0 && box.h <= 844, 'perfil cabe na tela do celular: ' + JSON.stringify(box));
await m.screenshot({ path: '/tmp/shots/gam-celular.png' });

// Admin de gamificação
await a.bringToFront();
await a.goto(B + '/admin/gamificacao/', { waitUntil: 'networkidle0' });
await waitText(a, 'Expediente e dias úteis');
ok((await a.$$('[data-catalogo]')).length >= 40, 'catálogo com todas as conquistas: ' + (await a.$$('[data-catalogo]')).length);
// criar conquista nova
await clickText(a, 'Nova conquista'); await a.waitForSelector('#df-n');
await setVal(a, '#df-n', 'Madrugador'); await setVal(a, '#df-d', 'Fechou 2 chamados no dia (teste).'); await setVal(a, '#df-p-min', '2');
await clickText(a, 'Salvar'); await waitText(a, 'Conquista salva');
ok(await a.evaluate(() => document.body.innerText.includes('Madrugador')), 'conquista criada pelo admin aparece no catálogo');
// revogar e desfazer
await a.waitForSelector('[data-historico-conquistas]');
await a.evaluate(() => { const li = [...document.querySelectorAll('[data-historico-conquistas] li')].find(l => l.innerText.includes('The Flash')); li.querySelector('button').click(); });
await a.waitForSelector('#rv-r'); await setVal(a, '#rv-r', 'teste de correção'); await clickText(a, 'Revogar');
await waitText(a, 'revogada');
await sleep(500);
ok(!(await a.$eval('[data-historico-conquistas]', (e) => e.innerText)).includes('The Flash'), 'revogar tira a conquista');
ok((await a.$eval('[data-auditoria]', (e) => e.innerText)).includes('teste de correção'), 'auditoria registra o motivo');
await clickText(a, 'Desfazer'); await sleep(700);
ok((await a.$eval('[data-historico-conquistas]', (e) => e.innerText)).includes('The Flash'), 'desfazer devolve a conquista');
// ausência
await clickText(a, 'Registrar ausência'); await a.waitForSelector('#ab-from');
await setVal(a, '#ab-from', '2026-12-01'); await setVal(a, '#ab-to', '2026-12-05');
await clickText(a, 'Salvar'); await waitText(a, 'Ausência salva');
ok(await a.evaluate(() => document.body.innerText.includes('01/12/2026 a 05/12/2026')), 'ausência registrada');
// reprocessar
await a.select('#g-week', await a.$eval('#g-week option:nth-child(2)', (o) => o.value));
await clickText(a, 'Reprocessar'); await waitText(a, 'conquistas.');
ok(true, 'reprocessar semana registra o resultado');
// placar não mudou
await a.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
ok(await a.$eval('[data-participante="Ana"] [data-placar]', (e) => e.textContent.trim()) === '3', 'pontuação do ranking intacta (Ana 3)');
await a.setViewport({ width: 1280, height: 2400 });
await a.goto(B + '/admin/gamificacao/', { waitUntil: 'networkidle0' }); await sleep(400);
await a.screenshot({ path: '/tmp/shots/gam-admin.png' });
console.log('errors:', JSON.stringify(errors));
ok(errors.length === 0, 'sem erros no console');
await b.close();
