import puppeteer from 'puppeteer-core';
const B = process.env.E2E_URL || 'http://localhost:3000';
const IMG = process.env.AVATAR_PNG || 'tests/e2e/fixtures/avatar-teste.png';
const SHOTS = process.env.SHOTS || 'tests/e2e/capturas';
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const errors = [];
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const TODAY = fmt.format(new Date()); // AAAA-MM-DD em SP
const [Y, M, D] = TODAY.split('-').map(Number);
const T = (hhmm, ss = 0) => { const [h, m] = hhmm.split(':').map(Number); return Date.UTC(Y, M - 1, D, h + 3, m, ss); };
const p = await b.newPage();
await p.setViewport({ width: 1280, height: 800 });
p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await p.evaluateOnNewDocument(() => {
  const RealDate = Date; const m = /t=(\d+)/.exec(location.hash);
  window.__offset = m ? Number(m[1]) - RealDate.now() : 0;
  class FakeDate extends RealDate { constructor(...a) { if (a.length === 0) super(RealDate.now() + window.__offset); else super(...a); } static now() { return RealDate.now() + window.__offset; } }
  window.Date = FakeDate;
});
const waitText = (t, timeout = 8000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, t);
const text = () => p.evaluate(() => document.body.innerText);
const setVal = (sel, v) => p.evaluate((sel, v) => { const el = document.querySelector(sel);
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
const clickText = (t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === t); if (!el) throw new Error('botão: ' + t); el.click(); }, t);

// 1) Cadastro com avatar
await p.goto(B + '/admin/colaboradores/', { waitUntil: 'networkidle0' });
await clickText('Novo colaborador');
await setVal('#cl-full', 'Mariana Costa Ribeiro');
await p.$eval('#cl-full', (el) => el.dispatchEvent(new Event('blur', { bubbles: true })));
await setVal('#cl-day', String(D)); await setVal('#cl-month', String(M));
await setVal('#cl-dept', 'Marketing');
await setVal('#cl-msg', 'Que seu dia seja tão incrível quanto você!');
const input = await p.$('input[type=file][accept*="image/png"]');
await input.uploadFile(IMG);
await p.waitForSelector('canvas[aria-label^="Prévia do avatar"]', { timeout: 5000 });
await setVal('#avatar-zoom', '1.3');
await p.screenshot({ path: SHOTS + '/p5-editor.png' });
ok(true, 'editor de recorte abriu com a imagem enviada');
await clickText('Salvar');
await waitText('Colaborador cadastrado.');
await p.waitForFunction(() => [...document.querySelectorAll('img')].some(i => i.src.startsWith('blob:') && i.complete && i.naturalWidth === 512), { timeout: 5000 })
  .then(() => ok(true, 'avatar salvo como Blob (512×512) e exibido na lista')).catch(() => ok(false, 'avatar na lista'));
const rec = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => { const q = r.result.transaction('avatars').objectStore('avatars').getAll(); q.onsuccess = () => res(q.result.map(a => ({ type: a.mimeType, size: a.sizeBytes, blob: a.blob instanceof Blob, w: a.width }))); }; }));
ok(rec.length === 1 && rec[0].blob && rec[0].w === 512 && rec[0].size < 200000, 'IndexedDB: ' + JSON.stringify(rec[0]));
// Nome de exibição sugerido
ok((await text()).includes('Mariana'), 'nome de exibição sugerido a partir do nome completo');

// 2) Janela de 5 minutos
const at = async (time, sec = 0) => { await p.goto(B + '/painel/#t=' + T(time, sec), { waitUntil: 'networkidle0' }); await p.reload({ waitUntil: 'networkidle0' }); await new Promise(r => setTimeout(r, 1200)); };
const overlay = () => p.evaluate(() => !!document.querySelector('[role=dialog][aria-label^="Feliz aniversário"]'));
await at('09:59', 50); ok(!(await overlay()), '09:59:50 → sem comemoração');
await at('10:00', 5); ok(await overlay(), '10:00:05 → comemoração em tela cheia');
const t1 = await text();
ok(t1.includes('PARABÉNS,') && t1.includes('MARIANA!') && t1.includes('FELIZ ANIVERSÁRIO!') && t1.includes('incrível'), 'nome, PARABÉNS, FELIZ ANIVERSÁRIO e mensagem');
ok(await p.evaluate(() => [...document.querySelectorAll('[role=dialog] img')].some(i => i.src.startsWith('blob:'))), 'avatar 3D (Blob) na comemoração');
ok(await p.evaluate(() => !!document.querySelector('[role=dialog] canvas')), 'confetes em Canvas 2D');
await new Promise(r => setTimeout(r, 1500));
await p.screenshot({ path: SHOTS + '/p5-comemoracao.png' });
await at('10:03'); 
const width = await p.evaluate(() => document.querySelector('[role=dialog] .bg-white\\/70')?.style.width);
ok(await overlay() && parseFloat(width) > 35 && parseFloat(width) < 45, '10:03 → recupera a janela sem reiniciar (restam ' + width + ' da barra ≈ 2 de 5 min)');
await at('10:04', 50); ok(await overlay(), '10:04:50 → ainda aberta');
await at('10:05'); ok(!(await overlay()), '10:05:00 → encerrada (exatamente 5 min)');
// Encerramento ao vivo, sem recarregar
await at('11:04', 57); ok(await overlay(), '11:04:57 → aberta');
await p.waitForFunction(() => !document.querySelector('[role=dialog][aria-label^="Feliz aniversário"]'), { timeout: 6000 })
  .then(() => ok(true, 'fecha sozinha às 11:05:00 sem recarregar')).catch(() => ok(false, 'fechar sozinha às 11:05'));

// 3) Fechamento manual
await at('12:01'); ok(await overlay(), '12:01 → aberta');
await clickText('Voltar ao ranking');
await new Promise(r => setTimeout(r, 300));
ok(!(await overlay()), 'botão "Voltar ao ranking" fecha');
await at('12:03'); ok(!(await overlay()), 'não reabre na mesma janela, nem após recarregar (12:03)');
const saved = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('celebration'); q.onsuccess = () => res(q.result); }; }));
ok(saved && /T12$/.test(saved.dismissedWindowKey) && Object.keys(saved).sort().join() === 'dismissedWindowKey,id,updatedAt', 'persistido só o necessário: ' + JSON.stringify(saved));
await at('13:00', 2); ok(await overlay(), 'volta na hora cheia seguinte (13:00)');
// Suspensão: abre às 14:02 e "acorda" às 14:06 sem recarregar
await at('14:02'); ok(await overlay(), '14:02 aberta');
await p.evaluate((target) => { window.__offset = target - (performance.timeOrigin + performance.now()); document.dispatchEvent(new Event('visibilitychange')); }, T('14:06'));
await p.waitForFunction(() => !document.querySelector('[role=dialog][aria-label^="Feliz aniversário"]'), { timeout: 5000 })
  .then(() => ok(true, 'voltou da suspensão às 14:06 → já encerrada')).catch(() => ok(false, 'suspensão'));

// 4) Comemoração coletiva
await p.evaluate(({ today, d }) => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => {
  const tx = r.result.transaction(['collaborators'], 'readwrite');
  tx.objectStore('collaborators').put({ id: 'c2', createdAt: 'x', updatedAt: 'x', fullName: 'Rafael Lima', displayName: 'Rafael', birthdayDay: d.D, birthdayMonth: d.M, department: 'TI', birthdayMessage: 'Muitas felicidades!', active: true });
  tx.objectStore('collaborators').put({ id: 'c3', createdAt: 'x', updatedAt: 'x', fullName: 'Juliana Alves', displayName: 'Juliana', birthdayDay: d.D, birthdayMonth: d.M, department: 'Financeiro', active: true });
  tx.oncomplete = () => res(); }; }), { today: TODAY, d: { D, M } });
await at('15:00', 10);
const t2 = await text();
ok(t2.includes('PARABÉNS,') && t2.includes('JULIANA') && t2.includes('MARIANA') && t2.includes('RAFAEL'), 'comemoração coletiva com os três');
await new Promise(r => setTimeout(r, 1500));
await p.screenshot({ path: SHOTS + '/p5-coletiva.png' });

// 5) Pré-visualização a qualquer hora, sem gravar
const id = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => { const q = r.result.transaction('collaborators').objectStore('collaborators').getAll(); q.onsuccess = () => res(q.result.find(c => c.displayName === 'Mariana').id); }; }));
await p.goto(B + '/painel/?preview=' + id + '#t=' + T('16:30'), { waitUntil: 'networkidle0' }); await p.reload({ waitUntil: 'networkidle0' }); await new Promise(r => setTimeout(r, 1000));
ok(await overlay() && (await text()).includes('Pré-visualização'), 'pré-visualização às 16:30 (fora da janela) mostra a comemoração');
await clickText('Voltar ao ranking');
const saved2 = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => { const q = r.result.transaction('meta').objectStore('meta').get('celebration'); q.onsuccess = () => res(q.result.dismissedWindowKey); }; }));
ok(/T12$/.test(saved2), 'fechar a pré-visualização não grava nada (' + saved2 + ')');
// 6) Reduzir animações → sem confetes
await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => { const tx = r.result.transaction('settings', 'readwrite'); const os = tx.objectStore('settings'); const g = os.get('app'); g.onsuccess = () => { os.put({ ...(g.result || { id: 'app', theme: 'dark', timeZone: 'America/Sao_Paulo' }), reducedMotion: true }); }; tx.oncomplete = () => res(); }; }));
await at('17:01');
ok(await overlay() && !(await p.evaluate(() => !!document.querySelector('[role=dialog] canvas'))), 'com "reduzir animações": comemoração sem confetes');
const dims = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]);
ok(dims[0] === 1280 && dims[1] === 800, 'sem rolagem');
await p.goto(B + '/admin/colaboradores/?aba=aniversarios#t=' + T('10:30'), { waitUntil: 'networkidle0' }); await p.reload({ waitUntil: 'networkidle0' }); await new Promise(r => setTimeout(r, 800));
ok((await text()).includes('Próxima comemoração em tela cheia às 11:00'), 'página Aniversários informa o próximo horário');
await p.screenshot({ path: SHOTS + '/p5-aniversarios.png' });
console.log('errors:', JSON.stringify(errors));
await b.close();
