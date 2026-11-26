# Testes de ponta a ponta (navegador real)

Rodam o site num Chrome/Chromium de verdade, em 1280 × 800, e conferem o comportamento completo.

- `ranking.mjs`: admin do ranking, lançamentos atualizando a tela sozinhos, o `/painel` mostrando só o ranking e os endereços antigos do admin.
- `ranking-fotos-ultrapassagens.mjs`: fotos PNG sem fundo no pódio, histórico de ultrapassagens e destaques nas linhas.
- `gamificacao.mjs`: aviso de conquista ao vivo, perfil (computador e celular), admin de gamificação, revogar/desfazer com auditoria.
- `aniversarios.mjs`: envia um avatar (figura de teste fictícia em `fixtures/`), confere o Blob 512×512 no IndexedDB e a janela de 5 min (09:59:50 não; 10:00 sim; 10:03 retoma sem reiniciar; 10:05 fecha sozinha). Também confere o fechamento manual persistido, a volta na hora seguinte, a suspensão, a comemoração coletiva, a pré-visualização e o modo sem confetes.
- `avatar-animado.mjs`: envia um WebP animado e um MP4 e confere o arquivo intacto, o primeiro quadro estático e o enquadramento. Na comemoração, confere a animação e o vídeo tocando mudo em loop.
- `tela-responsiva.mjs`: o painel ocupa a janela inteira em 1280×800, 1920×1080, 1366×768, 1024×768 e 2560×1440, acompanha o redimensionamento, e o botão/tecla de tela cheia funciona.
- `tempo-real.mjs`: com um Redis falso (`fake-redis/server.py`), confere que o tablet recebe alterações do ranking em ~15 s.
- `recarga-versao-nova.mjs`: o `/painel` recarrega sozinho (uma vez) quando sai uma versão nova; o `/admin` não.

- `nuvem.mjs`: tablet e computador em navegadores separados. Começa sem nuvem (tablet com dados próprios), liga a nuvem, conecta o tablet com a senha de administração (os dados sobem), passa o tablet para só exibição, entra no computador (a chave do tablet não libera o admin), cria e exclui no computador e confere que o painel do tablet recebe. Também confere que as rotas recusam leitura sem sessão e gravação pelo tablet, e que os dados não aparecem no HTML do servidor. Sobe o próprio servidor com `NUVEM_DEV_DIR` (pasta local no lugar do Vercel Blob); feche qualquer `npm start` antes.

## Como rodar

```bash
npm run build
npm start                      # http://localhost:3000 (deixe aberto)
# em outro terminal:
npm i --no-save puppeteer-core@24
mkdir -p tests/e2e/capturas
CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" node tests/e2e/aniversarios.mjs
CHROME_PATH="C:/Program Files/Google/Chrome/Application/chrome.exe" node tests/e2e/avatar-animado.mjs
```

Cada linha mostra `PASS` ou `FAIL`. As capturas ficam em `tests/e2e/capturas/` (ignoradas pelo Git).
Use uma janela/perfil limpo: os testes gravam no IndexedDB de `localhost:3000`.
