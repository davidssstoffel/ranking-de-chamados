// E2E da nuvem: tablet e computador como navegadores separados (contextos isolados).
// Sobe o próprio servidor (porta 4123) duas vezes: sem nuvem e com nuvem (pasta local no lugar do Blob).
// Rode com o build pronto e SEM outro `npm start` aberto: node tests/e2e/nuvem.mjs
import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'node:child_process';
const killAll = () => { for (const pat of ['next start', 'next-server']) { try { execFileSync('pkill', ['-f', pat], { stdio: 'ignore' }); } catch {} } };
import { rmSync } from 'node:fs';

const APP = process.env.APP_DIR || new URL('../..', import.meta.url).pathname;
const B = 'http://localhost:4123';
const DIR = process.env.NUVEM_DIR || new URL('../../.nuvem-dev/e2e', import.meta.url).pathname;
let srv = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function start(env) {
  killAll();
  for (let i = 0; i < 40; i++) { try { await fetch(B + '/api/nuvem/status/'); await sleep(250); } catch { break; } }
  srv = spawn('npx', ['next', 'start', '-p', '4123'], { cwd: APP, env: { ...process.env, ...env }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { const r = await fetch(B + '/api/nuvem/status/'); if (r.ok) return; } catch {} await sleep(500); }
  throw new Error('servidor não subiu');
}
rmSync(DIR, { recursive: true, force: true });

const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const errors = [];
const ok = (c, msg) => { console.log((c ? 'PASS ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
const ctxPage = async (ctx) => { const p = await ctx.newPage(); await p.setViewport({ width: 1280, height: 800 });
  p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/40[0134]/.test(m.text())) errors.push(m.text()); }); return p; };
const waitText = (p, t, timeout = 10000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, t);
const setVal = (p, sel, v) => p.evaluate((sel, v) => {
  const el = document.querySelector(sel);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}, sel, v);
const clickText = (p, t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith(t)); if (!el) throw new Error('botão não encontrado: ' + t); el.click(); }, t);
const newTask = async (p, name) => {
  await p.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
  await waitText(p, 'Adicionar participante'); await clickText(p, 'Adicionar participante');
  await p.waitForSelector('#rk-name');
  await setVal(p, '#rk-name', name); await clickText(p, 'Salvar'); await waitText(p, 'Participante adicionado');
};

const tabletCtx = await b.createBrowserContext();
const pcCtx = await b.createBrowserContext();

// 0) Sem nuvem: tablet já tem dados cadastrados (como hoje)
await start({});
const tablet = await ctxPage(tabletCtx);
await newTask(tablet, 'Tablet Antigo');
await tablet.goto(B + '/admin/', { waitUntil: 'networkidle0' });
await waitText(tablet, 'Dados só neste aparelho');
ok(true, 'sem nuvem configurada: admin funciona como antes, sem senha');

// 1) Liga a nuvem (variáveis de ambiente), como na Vercel
await start({ NUVEM_DEV_DIR: DIR, ADMIN_SENHA: 'senha-do-admin-1', TABLET_CHAVE: 'chave-do-tablet-1' });
await tablet.goto(B + '/painel/', { waitUntil: 'networkidle0' });
await waitText(tablet, 'não está conectado à nuvem');
ok(true, 'painel avisa que o tablet não está conectado');
await tablet.goto(B + '/admin/', { waitUntil: 'networkidle0' });
await waitText(tablet, 'Entrar na administração');
ok(true, 'admin pede senha quando a nuvem está ativa');

// 2) Computador entra no admin (a chave do tablet não libera)
const pc = await ctxPage(pcCtx);
await pc.goto(B + '/admin/', { waitUntil: 'networkidle0' });
await waitText(pc, 'Entrar na administração');
await setVal(pc, '#cloud-senha', 'chave-do-tablet-1');
await clickText(pc, 'Entrar');
await sleep(1500);
await waitText(pc, 'Entrar na administração');
ok(await pc.evaluate(() => document.body.innerText.includes('modo só exibição')), 'chave do tablet não libera a administração');
await setVal(pc, '#cloud-senha', 'errada');
await clickText(pc, 'Entrar');
await waitText(pc, 'Senha incorreta');
ok(true, 'senha errada é recusada');
await setVal(pc, '#cloud-senha', 'senha-do-admin-1');
await clickText(pc, 'Entrar');
await waitText(pc, 'Sincronizado com a nuvem', 15000);
ok(true, 'computador entrou como administração');

// 3) Tablet conecta SEM digitar: toca no aviso do rodapé, mostra código; computador aprova
await tablet.goto(B + '/painel/', { waitUntil: 'networkidle0' });
await waitText(tablet, 'toque aqui para conectar');
await tablet.click('a[data-aviso-painel]');
await tablet.waitForSelector('[data-codigo]', { timeout: 10000 });
const codigo = await tablet.$eval('[data-codigo]', (e) => e.getAttribute('data-codigo'));
ok(/^\d{6}$/.test(codigo), 'tablet mostra código de 6 números: ' + codigo);
const bad = await fetch(B + '/api/nuvem/parear/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'aprovar', codigo, papel: 'admin' }) });
ok(bad.status === 403, 'aprovar sem ser administração é recusado: ' + bad.status);
await pc.goto(B + '/admin/', { waitUntil: 'domcontentloaded' });
await waitText(pc, 'Conectar um tablet');
await clickText(pc, 'Conectar um tablet');
await pc.waitForSelector('#pair-code');
await setVal(pc, '#pair-code', codigo.slice(0, 3) + ' ' + codigo.slice(3));
await clickText(pc, 'Aprovar');
await waitText(pc, 'Aprovado!');
await waitText(tablet, 'Pronto!', 20000).catch(async (e) => { console.log('TAB', (await tablet.evaluate(() => document.body.innerText)).slice(0, 700)); throw e; });
ok(await tablet.evaluate(() => document.body.innerText.includes('1 cadastro(s) sincronizado')), 'tablet conectado sem digitar e enviou seus dados');
const reuse = await tablet.evaluate(async () => (await fetch('/api/nuvem/parear/', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'verificar', bilhete: 'falso.123' }) })).status);
ok(reuse === 400, 'bilhete falso é recusado: ' + reuse);
await clickText(tablet, 'Deixar este aparelho só como exibição');
await waitText(tablet, 'Conectado como exibição');
ok(true, 'tablet passou para só exibição');

await pc.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
await waitText(pc, 'Tablet Antigo', 20000);
ok(true, 'computador recebeu os dados que estavam no tablet');

// 4) Computador cria; tablet recebe sem tocar em nada (recarregar = mesma coisa que o ciclo de 2 min)
await newTask(pc, 'Bruno do PC');
await sleep(4500); // envio ~3 s após salvar
const cloud = await pc.evaluate(async () => (await fetch('/api/nuvem/estado/', { credentials: 'same-origin' })).json());
ok(cloud.rankingParticipants.some((t) => t.name === 'Bruno do PC'), 'alteração enviada sozinha para a nuvem');
await tablet.goto(B + '/painel/', { waitUntil: 'networkidle0' });
await waitText(tablet, 'Bruno do PC', 15000);
ok(true, 'tablet mostra no painel (ranking) o participante criado no computador');
ok(!(await tablet.evaluate(() => document.body.innerText.includes('não está conectado'))), 'painel sem aviso de nuvem');

// 5) Apagar no computador some do tablet
await pc.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
await waitText(pc, 'Tablet Antigo');
await pc.click('button[aria-label="Excluir Tablet Antigo"]');
await sleep(300);
await pc.evaluate(() => { const bs = [...document.querySelectorAll('[role=dialog] button')].filter((b) => b.innerText.trim() === 'Excluir'); bs[bs.length - 1].click(); });
await waitText(pc, 'Participante removido', 5000).catch(() => {});
await sleep(4500);
await tablet.reload({ waitUntil: 'networkidle0' });
await tablet.waitForFunction(() => !document.body.innerText.includes('Tablet Antigo'), { timeout: 15000 }).then(() => ok(true, 'exclusão chegou ao tablet')).catch(() => ok(false, 'exclusão chegou ao tablet'));

// 6) Segurança das rotas
const r1 = await tablet.evaluate(async () => (await fetch('/api/nuvem/estado/', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{"ifMatch":null,"state":{}}' })).status);
ok(r1 === 403, 'tablet (exibição) não consegue gravar na nuvem: ' + r1);
const r2 = await fetch(B + '/api/nuvem/estado/');
ok(r2.status === 401, 'sem sessão não lê os dados: ' + r2.status);
const r3 = await fetch(B + '/api/nuvem/avatar/?id=x&parte=0');
ok(r3.status === 401, 'sem sessão não lê imagens: ' + r3.status);
const html = await (await fetch(B + '/painel/')).text();
ok(!html.includes('Bruno do PC'), 'dados não aparecem no HTML do servidor');
const tabletAdmin = await ctxPage(tabletCtx);
await tabletAdmin.goto(B + '/admin/', { waitUntil: 'networkidle0' });
await waitText(tabletAdmin, 'Entrar na administração');
ok(true, 'admin no tablet de exibição pede senha');

// 7) Sem internet: painel continua com os dados locais
await tablet.setOfflineMode(true);
await tablet.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
await sleep(1500);
await tablet.setOfflineMode(false);

console.log('errors:', JSON.stringify(errors));
ok(errors.length === 0, 'sem erros no console');
await b.close();
killAll();
