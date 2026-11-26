/**
 * Script de inicialização em ES5 puro, injetado inline no <head>.
 *
 * Ele roda ANTES do bundle do Next.js. Se o bundle não conseguir executar
 * (WebView antigo demais, erro de sintaxe, falha de rede), após o tempo limite
 * mostra uma mensagem legível com a versão do WebView e o que fazer, em vez
 * de deixar uma tela preta na parede.
 *
 * A aplicação sinaliza que iniciou com `window.__swcReady()` (ver AppReady).
 * Também aplica o tema salvo antes da primeira pintura (evita "flash").
 *
 * IMPORTANTE: mantenha este código em ES5 (var, function, sem arrow/let/const).
 */
export const BOOT_SCRIPT = `(function(){
  var d = document, w = window, html = d.documentElement;
  try {
    var t = w.localStorage && w.localStorage.getItem('swc-theme');
    if (t === 'light' || t === 'dark') html.setAttribute('data-theme', t);
    if (w.localStorage && w.localStorage.getItem('swc-reduced-motion') === '1') html.setAttribute('data-reduced-motion', 'true');
  } catch (e) {}
  var ready = false, errors = [];
  w.__swcReady = function(){ ready = true; html.setAttribute('data-app-ready', 'true'); };
  w.addEventListener('error', function(ev){ if (errors.length < 5) errors.push(String(ev && ev.message)); }, true);
  setTimeout(function(){
    if (ready) return;
    var m = /Chrom(?:e|ium)\\/(\\d+)/.exec(navigator.userAgent);
    var v = m ? m[1] : 'desconhecida';
    var box = d.createElement('div');
    box.setAttribute('style', 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:99999;background:#0b1120;color:#e2e8f0;font:20px/1.5 Roboto,Arial,sans-serif;padding:48px;overflow:auto');
    box.innerHTML = '<h1 style="font-size:32px;margin:0 0 16px">O painel não conseguiu iniciar</h1>'
      + '<p>Versão do WebView/Chromium detectada: <b>' + v + '</b> (mínimo 66, recomendado 119).</p>'
      + '<p>Atualize o <b>Android System WebView</b> pela Play Store, verifique o Wi-Fi e recarregue a página.</p>'
      + '<p style="opacity:.7;font-size:16px">' + (errors.join(' | ').replace(/</g, '&lt;') || 'Sem erros registrados.') + '</p>'
      + '<button onclick="location.reload()" style="font-size:20px;padding:12px 24px;margin-top:16px;border-radius:12px;border:0;background:#38bdf8;color:#0b1120">Recarregar</button>';
    if (d.body) d.body.appendChild(box);
  }, 20000);
})();`;
