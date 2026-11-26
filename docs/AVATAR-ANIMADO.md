# Avatar animado 3D

A tela de aniversário aceita um **avatar animado**, por exemplo o personagem 3D cartoon acenando, sorrindo ou dançando.

## Como funciona (e por que não é 3D em tempo real)

O SM-T560 não tem memória nem GPU para renderizar um modelo 3D ao vivo, e a especificação proíbe WebGL e Three.js. Por isso o avatar é uma **animação já renderizada**: o 3D é gerado fora do sistema e o tablet só reproduz o resultado. A aparência é a mesma e o custo é muito menor.

- A animação **só roda na tela de comemoração**. Nas listas e no ranking aparece o **primeiro quadro**, gerado automaticamente.
- O arquivo é guardado **como foi enviado**, sem recompressão, **somente no tablet** (IndexedDB). Nunca vai para o GitHub.
- Se a animação não puder tocar (formato não suportado, autoplay bloqueado, arquivo corrompido), o painel mostra o avatar estático automaticamente.
- Na comemoração coletiva, no máximo 3 avatares animam ao mesmo tempo (até 2 vídeos). Os demais aparecem estáticos, porque o Android tem poucos decodificadores de vídeo.

## Formatos aceitos

| Formato | Recomendação | Observações |
|---|---|---|
| **MP4 (H.264)** | ⭐ Melhor opção | Menor arquivo e decodificação por hardware no tablet. Exige autoplay liberado no Fully Kiosk (ver abaixo). Sem transparência. |
| **WebP animado** | ⭐ Ótima opção | Toca sempre, sem depender de configuração de autoplay. Suporta transparência. |
| GIF | Funciona | Arquivos grandes e só 256 cores. Use só se não tiver outra opção. |
| APNG (PNG animado) | Funciona | Arquivos grandes. |
| WebM (VP9) | Funciona | Depende do WebView. Prefira MP4. |

Medidas com a mesma animação de 3 s: **MP4 com 61 KB** (512 px), **WebP com 282 KB** (512 px) e **GIF com 989 KB** (mesmo reduzido a 320 px).

## Especificação recomendada do arquivo

- **Quadrado, 512 × 512 px**, com o rosto centralizado. Dá para ajustar o enquadramento depois, no /admin.
- **3 a 6 segundos em loop**, com o último quadro emendando no primeiro.
- **20 a 24 quadros por segundo.**
- **Até 3 MB.** O limite é 8 MB, mas arquivos grandes pesam no tablet.
- Sem áudio (o vídeo sempre toca mudo).
- Resolução mínima aceita: 256 px.

## Como converter (ffmpeg)

O [ffmpeg](https://ffmpeg.org/) é gratuito e roda no Windows, macOS e Linux. Os dois comandos abaixo foram testados no projeto.

**Qualquer vídeo → MP4 leve, compatível com o Android 7** (perfil Baseline, quadrado de 512 px, 6 s, sem áudio):

```bash
ffmpeg -i entrada.mp4 -t 6 -vf "fps=24,scale=512:512:force_original_aspect_ratio=increase,crop=512:512,format=yuv420p" -c:v libx264 -profile:v baseline -level 3.0 -crf 26 -movflags +faststart -an avatar.mp4
```

**Qualquer vídeo → WebP animado** (toca sem depender do autoplay):

```bash
ffmpeg -i entrada.mp4 -vf "fps=20,scale=512:512:force_original_aspect_ratio=increase,crop=512:512" -c:v libwebp_anim -q:v 70 -loop 0 -an avatar.webp
```

Para um WebP menor, reduza `-q:v` (ex.: 55) ou `fps` (ex.: 15).

## Fully Kiosk: liberar autoplay de vídeo (só para MP4/WebM)

O WebView do Android, por padrão, só toca vídeo depois de um toque na tela. No Fully Kiosk:

**Settings → Web Content Settings → Autoplay Videos → ligado.** Os nomes podem variar um pouco entre versões.

Sem isso, um avatar em MP4 aparece **estático**: o sistema percebe que o vídeo não tocou e usa o primeiro quadro. **WebP animado não precisa dessa configuração.**

## Passo a passo no /admin

1. **Colaboradores → editar** (ou **Novo colaborador**).
2. Em **Avatar**, toque em **Enviar imagem ou animação** e escolha o arquivo `.mp4` ou `.webp`.
3. A prévia já aparece animada. Ajuste o **zoom** e **arraste** para centralizar o rosto no círculo.
4. **Salvar.** O colaborador ganha o selo "Animado" na lista.
5. Toque no 🎉 para **pré-visualizar** a comemoração com a animação.

## Limitações

- Para mudar o enquadramento de um avatar animado já salvo, envie o arquivo de novo.
- Os avatares animados entram no backup (Fase 6), o que aumenta o tamanho do arquivo de backup.
