// E2E: tempo real (Redis) — o tablet recebe a mudança do ranking em segundos, sem recarregar.
import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';
const APP = process.env.APP_DIR || new URL('../..', import.meta.url).pathname;
const B = 'http://localhost:4123';
const DIR = '/tmp/nuvem-rt';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const killAll = () => { for (const pat of ['next start', 'next-server']) { try { execFileSync('pkill', ['-f', pat], { stdio: 'ignore' }); } catch {} } };
killAll(); await sleep(800);
rmSync(DIR, { recursive: true, force: true });
const redis = spawn('python3', [new URL('./fake-redis/server.py', import.meta.url).pathname, '6390'], { stdio: 'ignore' });
const srv = spawn('npx', ['next', 'start', '-p', '4123'], { cwd: APP, stdio: 'ignore', env: { ...process.env, NUVEM_DEV_DIR: DIR, ADMIN_SENHA: 'senha-do-admin-1', TABLET_CHAVE: 'chave-do-tablet-1', KV_REST_API_URL: 'http://127.0.0.1:6390', KV_REST_API_TOKEN: 'token-teste' } });
for (let i = 0; i < 60; i++) { try { const r = await fetch(B + '/api/nuvem/status/'); if (r.ok) break; } catch {} await sleep(500); }
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const errors = [];
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const mk = async (ctx) => { const p = await ctx.newPage(); await p.setViewport({ width: 1280, height: 800 }); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/40[134]/.test(m.text())) errors.push(m.text()); }); return p; };
const waitText = (p, t, timeout = 10000) => p.waitForFunction((t) => document.body.innerText.includes(t), { timeout, polling: 300 }, t).catch(async (e) => { console.log('BODY', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 700)); throw e; });
const setVal = (p, sel, v) => p.evaluate((sel, v) => { const el = document.querySelector(sel); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); }, sel, v);
const clickText = (p, t) => p.evaluate((t) => { const el = [...document.querySelectorAll('button')].filter(b => b.innerText.trim().startsWith(t)).pop(); if (!el) throw new Error('botão: ' + t); el.click(); }, t);

const st = await (await fetch(B + '/api/nuvem/status/')).json();
ok(st.realtime === true, 'servidor informa tempo real ativo');

const pcCtx = await b.createBrowserContext(); const tabCtx = await b.createBrowserContext();
const pc = await mk(pcCtx);
await pc.goto(B + '/admin/ranking/', { waitUntil: 'networkidle0' });
await waitText(pc, 'Entrar na administração');
await setVal(pc, '#cloud-senha', 'senha-do-admin-1'); await clickText(pc, 'Entrar');
await waitText(pc, 'Adicionar participante', 15000);
for (const n of ['Maria', 'João']) {
  await clickText(pc, 'Adicionar participante'); await pc.waitForSelector('#rk-name'); await setVal(pc, '#rk-name', n); await clickText(pc, 'Salvar'); await waitText(pc, 'Participante adicionado'); await pc.waitForFunction(() => !document.querySelector('#rk-name'), { polling: 200 });
}
await pc.click('[aria-label="Somar 1 para Maria"]'); await sleep(2500);

const tab = await mk(tabCtx);
await tab.goto(B + '/conectar/', { waitUntil: 'networkidle0' });
await waitText(tab, 'Ou entre com a senha');
await tab.evaluate(() => document.querySelector('details').open = true);
await tab.waitForSelector('#cloud-senha');
await setVal(tab, '#cloud-senha', 'chave-do-tablet-1'); await clickText(tab, 'Conectar');
await waitText(tab, 'Conectado como exibição', 15000);
await tab.goto(B + '/ranking/', { waitUntil: 'networkidle0' });
await waitText(tab, 'Maria', 15000);
ok(true, 'tablet (exibição) mostra o ranking vindo da nuvem');
await sleep(2000);

// Mudança no computador → tablet sem recarregar
await pc.bringToFront();
const t0 = Date.now();
for (let i = 0; i < 3; i++) { await pc.click('[aria-label="Somar 1 para João"]'); await sleep(150); }
await tab.bringToFront();
await tab.waitForFunction(() => { const li = document.querySelector('ol li'); return li && li.innerText.includes('João') && li.innerText.includes('3'); }, { timeout: 45000, polling: 500 })
  .then(() => ok(true, 'tablet recebeu sozinho em ' + Math.round((Date.now() - t0) / 1000) + ' s (sem recarregar)'))
  .catch(() => ok(false, 'tablet recebeu a mudança em até 45 s'));
const secs = Math.round((Date.now() - t0) / 1000);
ok(secs <= 25, 'chegou rápido (≤ 25 s): ' + secs + ' s');
// Rejeitado aparece como destaque
await pc.bringToFront(); await pc.click('[aria-label="Chamado rejeitado de João"]'); const t1 = Date.now(); await tab.bringToFront();
await tab.waitForFunction(() => document.body.innerText.includes('Teve 1 chamado rejeitado'), { timeout: 45000, polling: 500 })
  .then(() => ok(true, 'destaque "teve 1 chamado rejeitado" chegou no tablet em ' + Math.round((Date.now() - t1) / 1000) + ' s'))
  .catch(() => ok(false, 'destaque de rejeitado chegou no tablet'));
await tab.screenshot({ path: 'tests/e2e/capturas/rt-tablet.png' });
// Limpar dados de teste no admin propaga
await pc.bringToFront(); await clickText(pc, 'Zerar o placar desta semana'); await sleep(300); await pc.evaluate(() => { const bs = [...document.querySelectorAll('[role=dialog] button')].filter(b => b.innerText.trim() === 'Apagar'); bs[bs.length - 1].click(); });
await waitText(pc, 'Placar da semana zerado'); const t2 = Date.now(); await tab.bringToFront();
await tab.waitForFunction(() => [...document.querySelectorAll('ol li')].every(li => /\s0\s*$/.test(li.innerText.trim())), { timeout: 45000, polling: 500 })
  .then(() => ok(true, 'zerar a semana no admin zera o tablet em ' + Math.round((Date.now() - t2) / 1000) + ' s'))
  .catch(() => ok(false, 'zerar a semana propaga para o tablet'));
const cmds = await (await fetch('http://127.0.0.1:6390/')).json();
console.log('comandos Redis usados no teste:', cmds.commands);
console.log('errors:', JSON.stringify(errors));
ok(errors.length === 0, 'sem erros no console');
await b.close(); killAll(); redis.kill();
