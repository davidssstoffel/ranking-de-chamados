import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkMedia, framingStyle, isAnimatedImage, sizeTooSmall } from "@/lib/image/animated";

// Arquivos de teste gerados com ffmpeg a partir de uma figura fictícia.
const fx = (name: string, type: string) =>
  new File([readFileSync(join(__dirname, "fixtures", name))], name, { type });

describe("detecção de animação pelo cabeçalho", () => {
  it.each([
    ["anim.webp", "image/webp", true],
    ["still.webp", "image/webp", false],
    ["anim.gif", "image/gif", true],
    ["still.gif", "image/gif", false],
    ["anim.apng.png", "image/png", true],
    ["still.png", "image/png", false],
  ])("%s → animado = %s", async (name, type, expected) => {
    expect(await isAnimatedImage(fx(name, type))).toBe(expected);
  });
});

describe("classificação do arquivo enviado", () => {
  it("APNG é identificado como image/apng; PNG comum continua estático", async () => {
    expect(await checkMedia(fx("anim.apng.png", "image/png"))).toMatchObject({ media: "image", animated: true, mimeType: "image/apng" });
    expect(await checkMedia(fx("still.png", "image/png"))).toMatchObject({ animated: false, mimeType: "image/png" });
  });

  it("GIF animado é aceito com recomendação de formato melhor", async () => {
    const r = await checkMedia(fx("anim.gif", "image/gif"));
    expect(r.animated).toBe(true);
    expect(r.warning).toMatch(/WebP animado ou MP4/);
  });

  it("vídeo MP4 é aceito como mídia de vídeo", async () => {
    const r = await checkMedia(new File([new Uint8Array(1000)], "a.mp4", { type: "video/mp4" }));
    expect(r).toMatchObject({ media: "video", animated: true, mimeType: "video/mp4" });
  });

  it("recusa formatos não suportados e arquivos grandes demais", async () => {
    await expect(checkMedia(new File(["x"], "a.mov", { type: "video/quicktime" }))).rejects.toThrow(/Formato não aceito/);
    const big = new File([new Uint8Array(9 * 1024 * 1024)], "a.mp4", { type: "video/mp4" });
    await expect(checkMedia(big)).rejects.toThrow(/máximo 8 MB/);
  });

  it("avisa quando o arquivo é grande", async () => {
    const r = await checkMedia(new File([new Uint8Array(4 * 1024 * 1024)], "a.mp4", { type: "video/mp4" }));
    expect(r.warning).toMatch(/lento/);
  });
});

describe("enquadramento na exibição", () => {
  it("quadrado sem zoom ocupa 100% centralizado", () => {
    expect(framingStyle(512, 512, { zoom: 1, x: 0, y: 0 })).toEqual({ width: "100%", height: "100%", left: "0%", top: "0%" });
  });
  it("vídeo paisagem cobre o quadrado (corta as laterais)", () => {
    const s = framingStyle(1280, 720, { zoom: 1, x: 0, y: 0 });
    expect(parseFloat(s.height)).toBeCloseTo(100);
    expect(parseFloat(s.width)).toBeCloseTo(177.78, 1);
    expect(parseFloat(s.left)).toBeCloseTo(-38.89, 1);
  });
  it("zoom e deslocamento", () => {
    const s = framingStyle(500, 500, { zoom: 2, x: 0.1, y: -0.2 });
    expect(s).toEqual({ width: "200%", height: "200%", left: "-40%", top: "-70%" });
  });
  it("resolução mínima", () => {
    expect(sizeTooSmall(200, 600)).toBe(true);
    expect(sizeTooSmall(512, 512)).toBe(false);
  });
});
