// E2E: o painel ocupa a janela inteira em vários tamanhos, acompanha o redimensionamento e o botão de tela cheia funciona.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: true });
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const errs = [];
const p = await b.newPage(); p.on('pageerror', e => errs.push(e.message));
// Fecha a comemoração da demo se estiver na hora cheia
const prep = async () => { await p.evaluate(() => { const x = [...document.querySelectorAll('button')].find(b => b.innerText.includes('Voltar ao ranking')); if (x) x.click(); }); await sleep(500); };
for (const [w, h] of [[1280, 800], [1920, 1080], [1366, 768], [1024, 768], [2560, 1440]]) {
  await p.setViewport({ width: w, height: h });
  await p.goto('http://localhost:4123/painel/?demo=1', { waitUntil: 'networkidle0' }); await sleep(1200); await prep();
  const m = await p.evaluate(() => {
    const st = document.querySelector('[data-escala]').getBoundingClientRect();
    const rows = [...document.querySelectorAll('ol li')].map(li => li.getBoundingClientRect());
    const last = rows[rows.length - 1];
    return { sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, stw: Math.round(st.width), sth: Math.round(st.height), lastBottom: last ? Math.round(last.bottom) : 0, scale: document.querySelector('[data-escala]').dataset.escala };
  });
  ok(m.sw === w && m.sh === h && m.stw === w && m.sth === h && m.lastBottom <= h, `${w}x${h}: ocupa a janela inteira, sem rolagem, última linha visível (escala ${m.scale}, fim da lista ${m.lastBottom}px)`);
  await p.screenshot({ path: `/tmp/shots/resp-${w}x${h}.png` });
}
// resize ao vivo
await p.setViewport({ width: 1600, height: 900 }); await sleep(600);
ok((await p.$eval('[data-escala]', e => e.dataset.escala)) === (900 / 800).toFixed(3), 'acompanha o redimensionamento da janela na hora');
// botão de tela cheia
ok(await p.$eval('[data-tela-cheia]', e => getComputedStyle(e).opacity === '0'), 'botão de tela cheia começa escondido');
await p.mouse.move(400, 400); await p.mouse.move(420, 410); await sleep(400);
ok(await p.$eval('[data-tela-cheia]', e => Number(getComputedStyle(e).opacity) > 0.5), 'mexer o mouse mostra o botão "Tela cheia"');
await p.click('[data-tela-cheia]'); await sleep(800);
const fs = await p.evaluate(() => !!(document.fullscreenElement || document.webkitFullscreenElement));
ok(fs, 'clicar entra em tela cheia');
if (fs) { ok((await p.$eval('[data-tela-cheia]', e => e.innerText)).includes('Sair'), 'botão vira "Sair da tela cheia"'); await p.keyboard.press('f'); await sleep(600); ok(!(await p.evaluate(() => !!document.fullscreenElement)), 'tecla F sai da tela cheia'); }
// comemoração escala junto
await p.setViewport({ width: 1920, height: 1080 });
await p.goto('http://localhost:4123/painel/?demo=1&preview=hoje', { waitUntil: 'networkidle0' }); await sleep(1500);
const ov = await p.evaluate(() => { const r = document.querySelector('[role=dialog][aria-label^="Feliz"]').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
ok(ov[0] === 1920 && ov[1] === 1080, 'comemoração de aniversário ocupa a janela inteira: ' + ov);
await p.screenshot({ path: 'tests/e2e/capturas/resp-aniversario-1920.png' });
console.log('errors', JSON.stringify(errs));
await b.close();
