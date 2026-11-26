import { describe, expect, it } from "vitest";
import { createToken, missingConfig, roleForPassword, verifyToken, type CloudConfig } from "@/server/session";

const cfg: CloudConfig = { adminPassword: "senha-admin-123", displayKey: "chave-tablet-456", hasStorage: true, devDir: "" };

describe("sessão da nuvem", () => {
  it("senhas dão o papel certo", () => {
    expect(roleForPassword("senha-admin-123", cfg)).toBe("admin");
    expect(roleForPassword("chave-tablet-456", cfg)).toBe("exibicao");
    expect(roleForPassword("errada", cfg)).toBeNull();
    expect(roleForPassword("", { ...cfg, displayKey: "" })).toBeNull();
  });

  it("token assinado: válido, adulterado, expirado, senha trocada", () => {
    const t = createToken("exibicao", 1000, cfg);
    expect(verifyToken(t, 2000, cfg)).toBe("exibicao");
    const [data, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ r: "admin", e: 9e15 })).toString("base64url");
    expect(verifyToken(forged + "." + sig, 2000, cfg)).toBeNull();
    expect(verifyToken(data + ".x" + sig!.slice(1), 2000, cfg)).toBeNull();
    expect(verifyToken(t, 1000 + 401 * 86400 * 1000, cfg)).toBeNull();
    expect(verifyToken(t, 2000, { ...cfg, adminPassword: "outra-senha-789" })).toBeNull();
  });

  it("aponta o que falta configurar", () => {
    expect(missingConfig(cfg)).toEqual([]);
    expect(missingConfig({ ...cfg, hasStorage: false, adminPassword: "curta" })).toHaveLength(2);
  });
});

import { strongEtag } from "@/server/cloudStore";
describe("ETag", () => {
  it("ETag fraco da Vercel vira forte para a gravação condicional", () => {
    expect(strongEtag('W/"397630083a10c1daa45355d5f9605431"')).toBe('"397630083a10c1daa45355d5f9605431"');
    expect(strongEtag('"abc"')).toBe('"abc"');
  });
});
