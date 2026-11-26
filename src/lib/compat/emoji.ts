/**
 * Confere se o aparelho consegue desenhar um emoji (Android 7 não tem os do
 * Unicode 10+). Desenha o emoji e um caractere inexistente no canvas: se os
 * pixels forem iguais, o aparelho mostraria um quadradinho vazio.
 */
const cache = new Map<string, boolean>();
let tofu: string | null = null;

function render(ctx: CanvasRenderingContext2D, ch: string): string {
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillText(ch, 0, 26);
  const d = ctx.getImageData(0, 0, 32, 32).data;
  let h = 0;
  for (let i = 0; i < d.length; i += 7) h = (h * 31 + d[i]!) | 0;
  return String(h);
}

export function emojiSupported(ch: string): boolean {
  if (typeof document === "undefined") return true;
  const hit = cache.get(ch);
  if (hit !== undefined) return hit;
  let ok = true;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.font = "26px sans-serif";
      ctx.textBaseline = "alphabetic";
      if (tofu === null) tofu = render(ctx, "\u{10FFFD}");
      const r = render(ctx, ch);
      ok = r !== tofu && r !== render(ctx, "");
    }
  } catch {
    ok = true;
  }
  cache.set(ch, ok);
  return ok;
}
