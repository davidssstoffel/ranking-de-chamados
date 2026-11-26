import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Fuso fixo do processo de teste diferente do fuso da aplicação, para
    // provar que a lógica usa o fuso configurado e não o do sistema.
    env: { TZ: "Asia/Tokyo" },
  },
});
