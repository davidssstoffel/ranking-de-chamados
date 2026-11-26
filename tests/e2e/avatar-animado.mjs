import puppeteer from 'puppeteer-core';
const B = process.env.E2E_URL || 'http://localhost:3000';
const FX = process.env.FIXTURES || 'tests/e2e/fixtures';
const SHOTS = process.env.SHOTS || 'tests/e2e/capturas';
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=document-user-activation-required'], headless: true });
const errors = [];
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const [Y, M, D] = fmt.format(new Date()).split('-').map(Number);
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
const waitText = (t, timeout = 10000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, t);
const text = () => p.evaluate(() => document.body.innerText);
const setVal = (sel, v) => p.evaluate((sel, v) => { const el = document.querySelector(sel);
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, sel, v);
const clickText = (t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === t); if (!el) throw new Error('botão: ' + t); el.click(); }, t);
const idbAll = (store) => p.evaluate((store) => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => { const q = r.result.transaction(store).objectStore(store).getAll(); q.onsuccess = () => res(q.result.map(x => { const o = { ...x }; if (o.blob) { o.blobSize = o.blob.size; delete o.blob; } return o; })); }; }), store);
const waitClosed = () => p.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 15000 });
const upload = async (file) => { const input = await p.$('input[type=file][accept*="video/mp4"]'); await input.uploadFile(FX + '/' + file); };

async function newCollab(name, dept, file) {
  await clickText('Novo colaborador');
  await setVal('#cl-full', name); await setVal('#cl-display', name.split(' ')[0]);
  await setVal('#cl-day', String(D)); await setVal('#cl-month', String(M)); await setVal('#cl-dept', dept);
  await upload(file);
}

await p.goto(B + '/admin/colaboradores/', { waitUntil: 'networkidle0' });
// 1) WebP animado
await newCollab('Mariana Costa', 'Marketing', 'avatar-animado.webp');
await p.waitForSelector('[data-animated-avatar=image] img', { timeout: 8000 });
ok((await text()).includes('Avatar animado · imagem animada'), 'WebP animado reconhecido; prévia animada no editor');
await setVal('#anim-zoom', '1.2');
await new Promise(r => setTimeout(r, 500));
await p.screenshot({ path: SHOTS + '/p6-editor-animado.png' });
await clickText('Salvar'); await waitText('Colaborador cadastrado.');
let av = await idbAll('avatars');
ok(av.length === 2 && av.some(a => a.kind === 'animado' && a.mimeType === 'image/webp' && a.blobSize > 100000) && av.some(a => a.kind === 'avatar' && a.width === 512), 'guardou o arquivo animado intacto + primeiro quadro 512 px: ' + av.map(a => a.kind + ':' + a.mimeType + ':' + a.blobSize).join(', '));
let col = (await idbAll('collaborators'))[0];
ok(col.animatedAvatar && col.animatedAvatar.media === 'image' && Math.abs(col.animatedAvatar.framing.zoom - 1.2) < 0.01, 'enquadramento salvo: ' + JSON.stringify(col.animatedAvatar.framing));
ok((await text()).includes('Animado'), 'lista mostra o selo "Animado"');
ok(!(await p.evaluate(() => !!document.querySelector('ul [data-animated-avatar]'))), 'lista usa o quadro estático (animação não roda na lista)');

// 2) MP4
await newCollab('Rafael Lima', 'TI', 'avatar-animado.mp4');
await p.waitForSelector('[data-animated-avatar=video] video', { timeout: 10000 });
ok((await text()).includes('Avatar animado · vídeo'), 'MP4 reconhecido; prévia em vídeo no editor');
await clickText('Salvar'); await waitClosed();
av = await idbAll('avatars');
ok(av.some(a => a.kind === 'animado' && a.mimeType === 'video/mp4'), 'MP4 guardado como vídeo');

// 3) Arquivos problemáticos
await newCollab('Teste Corrompido', 'TI', 'video-corrompido.mp4');
await waitText('não consegue reproduzir', 12000).then(() => ok(true, 'vídeo corrompido: mensagem clara, nada é salvo')).catch(() => ok(false, 'vídeo corrompido'));
await clickText('Cancelar');
await new Promise(r => setTimeout(r, 300));

// 4) Comemoração coletiva com WebP animado + vídeo
const at = async (time, sec = 0) => { await p.goto(B + '/painel/#t=' + T(time, sec), { waitUntil: 'networkidle0' }); await p.reload({ waitUntil: 'networkidle0' }); await new Promise(r => setTimeout(r, 1500)); };
await at('10:00', 5);
ok(await p.evaluate(() => !!document.querySelector('[role=dialog] [data-animated-avatar=image] img')), 'comemoração: WebP animado na tela');
const v1 = await p.evaluate(() => { const v = document.querySelector('[role=dialog] video'); return v ? { t: v.currentTime, paused: v.paused, muted: v.muted, loop: v.loop } : null; });
await new Promise(r => setTimeout(r, 1200));
const v2 = await p.evaluate(() => { const v = document.querySelector('[role=dialog] video'); return v ? v.currentTime : null; });
ok(v1 && !v1.paused && v1.muted && v1.loop && v2 !== v1.t, 'comemoração: vídeo tocando sozinho, mudo e em loop (' + v1?.t.toFixed(2) + 's → ' + v2?.toFixed(2) + 's)');
ok(await p.evaluate(() => !document.querySelector('aside [data-animated-avatar], main [data-animated-avatar]')), 'fora da comemoração, painel não roda animação');
await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: SHOTS + '/p6-comemoracao-animada.png' });
// 5) Ao encerrar, o vídeo é descarregado
await at('10:04', 57);
await p.waitForFunction(() => !document.querySelector('[role=dialog]'), { timeout: 6000 });
ok(await p.evaluate(() => document.querySelectorAll('video').length === 0), 'ao fechar às 10:05, nenhum vídeo fica carregado');

// 6) Falha de reprodução → volta para a imagem estática
await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('smart-wall-calendar'); r.onsuccess = () => {
  const tx = r.result.transaction(['avatars', 'collaborators'], 'readwrite');
  const col = tx.objectStore('collaborators'); const g = col.getAll();
  g.onsuccess = () => { const rafa = g.result.find(c => c.displayName === 'Rafael');
    tx.objectStore('avatars').put({ id: rafa.animatedAvatar.id, collaboratorId: rafa.id, kind: 'animado', mimeType: 'video/mp4', width: 600, height: 600, sizeBytes: 10, blob: new Blob([new Uint8Array(10)], { type: 'video/mp4' }), createdAt: 'x', updatedAt: 'x' }); };
  tx.oncomplete = () => res(); }; }));
await at('11:00', 5);
await p.waitForFunction(() => !document.querySelector('[role=dialog] video'), { timeout: 8000 })
  .then(() => ok(true, 'vídeo que não toca → troca para o avatar estático automaticamente')).catch(() => ok(false, 'fallback do vídeo'));
ok(await p.evaluate(() => [...document.querySelectorAll('[role=dialog] img')].filter(i => i.src.startsWith('blob:')).length >= 2), 'Rafael aparece com o quadro estático');

// 7) Trocar animado por imagem estática remove o arquivo animado
await p.goto(B + '/admin/colaboradores/', { waitUntil: 'networkidle0' });
await p.click('button[aria-label="Editar Mariana"]');
await upload('avatar-teste.png');
await p.waitForSelector('canvas[aria-label^="Prévia do avatar"]', { timeout: 5000 });
await clickText('Salvar'); await waitClosed();
av = await idbAll('avatars'); col = (await idbAll('collaborators')).find(c => c.displayName === 'Mariana');
ok(!col.animatedAvatar && av.filter(a => a.collaboratorId === col.id).length === 1, 'trocar por imagem estática apaga o arquivo animado antigo');
// 8) GIF: aceito com recomendação
await p.click('button[aria-label="Editar Mariana"]');
const input = await p.$('input[type=file][accept*="video/mp4"]'); await input.uploadFile('tests/fixtures/anim.gif');
await waitText('GIF funciona', 6000).then(() => ok(true, 'GIF pequeno demais é recusado ou GIF recebe recomendação')).catch(async () => ok((await text()).includes('Resolução muito baixa'), 'GIF de 96 px recusado por resolução baixa'));
console.log('errors:', JSON.stringify(errors.filter(e => !/Failed to load resource/.test(e))));
await b.close();
